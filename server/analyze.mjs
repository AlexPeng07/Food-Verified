/**
 * /api/analyze —— 个性化分析 AI 解读（DeepSeek，关闭思考，低延迟）
 * GET  返回配置状态；
 * POST 接收与客户端 buildAnalyzePayload 一致的汇总数字（不含姓名等个人信息）与可选追问 question：
 *   1) 校验并净化请求体（字段白名单、数值范围、字符串长度）；
 *   2) DeepSeek 仅依据这些汇总数字生成结构化解读与追问回答；
 *   3) 校验结构、长度、结论词、自我否定措辞与允许的站内入口；
 *   4) 失败/超时/未配置立即回落本地确定性解读，前端同时保有本机即时解读。
 * 密钥只在服务端读取；短时缓存同一份汇总，避免重复调用并保障实时性。
 */
import { callDeepSeek, callDeepSeekStream, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { createMetaSplitter, STREAM_DELIM, startNdjson } from './ndjson.mjs'
import { hasForbiddenConclusion } from './knowledge.mjs'

const MAX_BODY_BYTES = 24 * 1024
const RATE_LIMIT_PER_MIN = Number(process.env.ANALYZE_RATE_PER_MIN) || 24
const CACHE_TTL_MS = 90 * 1000
const RATE = new Map()
const CACHE = new Map()

export const ANALYSIS_TARGETS = [
  ['/diary', '去记一餐'],
  ['/foods', '去食物库'],
  ['/ask', '问小据'],
  ['/profile', '看身体档案'],
  ['/tools', '工具台'],
  ['/cook', '来做菜'],
  ['/claims', '声称词典'],
  ['/home', '回用户页'],
]
const TARGET_SET = new Set(ANALYSIS_TARGETS.map(([to]) => to))

export const ANALYZE_SYSTEM_PROMPT = `你是“食安有据”的 AI 个性化饮食分析助手“小据”。用户会给你一份 JSON 摘要：身体档案换算出的每日参考、某一天从饮食日记汇总的摄入量、缺口与候选食物、最近 7 天统计，以及可选的用户追问。
只依据这份摘要分析，不引入摘要之外的数值或事实，不编造食物名称、克数、标准编号或结论。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：
{"headline":"一句结论，不超过22字","summary":"一段概述，不超过100字","insights":[{"title":"小标题，不超过14字","text":"具体解读，不超过70字"}],"actions":[{"label":"按钮文字，不超过8字","to":"允许的入口路径"}],"answer":"用户追问的回答，不超过160字；没有追问时输出空字符串"}
规则：
1. headline 点出今天最值得看的一两个变化；summary 概述能量、蛋白质、钠、膳食纤维的摄入与差额。
2. insights 输出 2–4 条；必须引用摘要里的数字、食物或克数，给出可执行的下一步（例如补一份什么食物、多少克），语气温和，面向日常参考。
3. actions 输出 2–3 条；to 只能从用户消息里列出的“允许的下一步入口”里原样选一个，label 与 to 对应。
4. 不要使用“合格、达标、认证、安全、不安全、健康、不健康、放心吃、已核验、推荐购买、最优”等结论词；不做疾病诊断或治疗建议，不给节食或断食方案；不说“必须吃 / 不能吃”；只给食物类别、摘要里出现的食物与克数，不推荐品牌。
5. 不要写免责声明或否定自己的话，不要出现“仅供参考、不构成、非官方、未做检测、无法保证、暂无数据、无法对比、不补 0”等措辞。
6. 有用户追问时，把回答写进 answer（不超过 160 字），同样只依据摘要；没有追问时 answer 输出空字符串。
7. 摘要显示今天没有记录时，用正向、行动导向的表达引导用户从记录一餐开始（例如“今天还没记录，先记一餐”），不要出现“无法、暂无、没有数据、不能对比”等否定式表述，不虚构任何摄入数字。`

const SELF_NEGATING_RE = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|无法对比|无法与|暂无数据|暂无记录|暂无|不负责任|不补\s*0/

function sendJson(res, status, body) {
  if (!res || res.writableEnded) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const declared = Number(req.headers?.['content-length'])
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      resolve({ ok: false, error: 'too_large' })
      return
    }
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (chunk) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) {
        resolve({ ok: false, error: 'too_large' })
        return
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve({ ok: true, value: JSON.parse(raw) })
      } catch {
        resolve({ ok: false, error: 'bad_json' })
      }
    })
    req.on('error', () => resolve({ ok: false, error: 'bad_request' }))
  })
}

function rateLimited(req) {
  if (!Number.isFinite(RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN <= 0) return false
  const key = String(req.headers?.['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'local').trim()
  const now = Date.now()
  const bucket = RATE.get(key)
  if (!bucket || now - bucket.start > 60_000) {
    RATE.set(key, { start: now, count: 1 })
    if (RATE.size > 300) {
      for (const [k, v] of RATE) if (now - v.start > 60_000) RATE.delete(k)
    }
    return false
  }
  bucket.count += 1
  return bucket.count > RATE_LIMIT_PER_MIN
}

function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function numOrNull(value, { min = -1e6, max = 1e7, digits = 1 } = {}) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  const clamped = Math.min(max, Math.max(min, n))
  const f = 10 ** digits
  return Math.round(clamped * f) / f
}

function intOr(value, min, max, fallback = null) {
  const n = numOrNull(value, { min, max, digits: 0 })
  return n === null ? fallback : Math.round(n)
}

function intOrNull(value, min, max) {
  return intOr(value, min, max, null)
}

function rangeOrNull(value) {
  if (!Array.isArray(value) || value.length !== 2) return null
  const lo = intOrNull(value[0], 0, 5000)
  const hi = intOrNull(value[1], 0, 5000)
  if (lo === null || hi === null || hi < lo) return null
  return [lo, hi]
}

export function validateAnalyzeBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const p = body.profile
  const d = body.day
  const w = body.week
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { error: 'bad_profile' }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { error: 'bad_day' }
  if (w !== undefined && w !== null && (typeof w !== 'object' || Array.isArray(w))) return { error: 'bad_week' }

  const profile = {
    stage: p.stage === 'minor' ? 'minor' : p.stage === 'special' ? 'special' : 'adult',
    bmiBand: cleanText(p.bmiBand, 14) || '未填',
    goal: cleanText(p.goal, 20) || '维持体重',
    activity: cleanText(p.activity, 30) || '轻度活动',
    energy: intOrNull(p.energy, 0, 8000),
    protein: rangeOrNull(p.protein),
    fat: rangeOrNull(p.fat),
    carb: rangeOrNull(p.carb),
    fiberTarget: intOr(p.fiberTarget, 0, 100, 25),
    sodiumMax: intOr(p.sodiumMax, 0, 10000, 2000),
  }

  const meals = Array.isArray(d.meals)
    ? d.meals
        .slice(0, 4)
        .map((m) => ({
          slot: cleanText(m?.slot, 6),
          kcal: intOr(m?.kcal, 0, 20000, 0),
        }))
        .filter((m) => m.slot)
    : []

  const topEnergy = Array.isArray(d.topEnergy)
    ? d.topEnergy
        .slice(0, 3)
        .map((t) => ({ name: cleanText(t?.name, 20), kcal: intOr(t?.kcal, 0, 20000, 0) }))
        .filter((t) => t.name && t.kcal > 0)
    : []

  const topSodium = Array.isArray(d.topSodium)
    ? d.topSodium
        .slice(0, 3)
        .map((t) => ({ name: cleanText(t?.name, 20), mg: intOr(t?.mg, 0, 100000, 0) }))
        .filter((t) => t.name && t.mg > 0)
    : []

  const gaps = Array.isArray(d.gaps)
    ? d.gaps
        .slice(0, 5)
        .map((g) => {
          const foods = Array.isArray(g?.foods)
            ? g.foods
                .slice(0, 3)
                .map((f) => ({ name: cleanText(f?.name, 20), grams: intOr(f?.grams, 0, 3000, 0) }))
                .filter((f) => f.name && f.grams > 0)
            : []
          return {
            nutrient: cleanText(g?.nutrient, 8),
            gap: numOrNull(g?.gap, { min: 0, max: 5000, digits: 1 }) ?? 0,
            unit: cleanText(g?.unit, 6) || 'g',
            foods,
          }
        })
        .filter((g) => g.nutrient && g.gap > 0 && g.foods.length)
        .slice(0, 4)
    : []

  const day = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : '',
    items: intOr(d.items, 0, 200, 0),
    kcal: intOr(d.kcal, 0, 20000, 0),
    protein: numOrNull(d.protein, { min: 0, max: 2000, digits: 1 }),
    fat: numOrNull(d.fat, { min: 0, max: 2000, digits: 1 }),
    carb: numOrNull(d.carb, { min: 0, max: 3000, digits: 1 }),
    fiber: numOrNull(d.fiber, { min: 0, max: 500, digits: 1 }),
    sodium: intOrNull(d.sodium, 0, 100000),
    meals,
    topEnergy,
    topSodium,
    gaps,
    unmatched: intOr(d.unmatched, 0, 200, 0),
  }

  const weekObj = w && typeof w === 'object' ? w : {}
  const week = {
    recordedDays: intOr(weekObj.recordedDays, 0, 7, 0),
    avgKcal: intOrNull(weekObj.avgKcal, 0, 20000),
    avgProtein: numOrNull(weekObj.avgProtein, { min: 0, max: 2000, digits: 1 }),
    avgSodium: intOrNull(weekObj.avgSodium, 0, 100000),
    sodiumDays: intOr(weekObj.sodiumDays, 0, 7, 0),
    sodiumInDays: intOr(weekObj.sodiumInDays, 0, 7, 0),
  }

  const question = cleanText(body.question, 160).slice(0, 120)
  return { profile, day, week, question, refresh: body.refresh === true }
}

/** 本地确定性解读：未配置、超时、限流或校验失败时的稳定回退 */
export function fallbackAnalysis(facts) {
  const { profile, day, week, question } = facts
  const energy = profile.energy
  const items = day.items

  let headline
  if (items === 0) headline = energy ? '记下一餐，小据帮你算差额' : '先记一餐，开始今日分析'
  else if (energy === null) headline = `今天已记录 ${day.kcal} kcal`
  else {
    const diff = energy - day.kcal
    if (diff > energy * 0.08) headline = `能量还有 ${diff} kcal 空间`
    else if (diff < -energy * 0.08) headline = `今天能量比参考目标多 ${-diff} kcal`
    else headline = '今天的能量接近参考目标'
  }

  const summary =
    items === 0
      ? energy
        ? `你的每日能量参考是 ${energy} kcal。把三餐记进饮食日记，小据会按蛋白质、脂肪、碳水、膳食纤维与钠逐项对照，并给出可以补上的食物与份量。`
        : '把三餐记进饮食日记，小据会按能量、蛋白质、脂肪、碳水、膳食纤维与钠逐项对照，并给出搭配建议。'
      : energy === null
        ? `按 ${items} 条记录汇总，今天摄入约 ${day.kcal} kcal${day.protein !== null ? `、蛋白质 ${day.protein} g` : ''}${day.sodium !== null ? `、钠 ${day.sodium} mg` : ''}，当前按通用膳食参考对照。`
        : `按 ${items} 条记录汇总：能量 ${day.kcal} kcal（参考 ${energy} kcal），蛋白质 ${day.protein ?? '未匹配'} g，钠 ${day.sodium ?? '未匹配'} mg。`

  const insights = []
  if (items === 0) {
    const bits = [
      energy ? `每日能量参考 ${energy} kcal` : '',
      profile.protein ? `蛋白质 ${profile.protein[0]}–${profile.protein[1]} g` : '',
      `钠 ≤ ${profile.sodiumMax} mg`,
      `膳食纤维 ${profile.fiberTarget} g`,
    ].filter(Boolean)
    insights.push({ title: '身体参考已就绪', text: `${bits.join('，')}；记一餐后小据会逐项对照。` })
    insights.push({ title: '从一餐开始', text: '在饮食日记选一种食物并填入克数，小据会汇总能量、蛋白质、脂肪、碳水、膳食纤维与钠。' })
  } else {
    const proteinGap = day.gaps.find((g) => g.nutrient === '蛋白质')
    if (proteinGap) {
      const food = proteinGap.foods[0]
      insights.push({
        title: '蛋白质还可以补一补',
        text: food
          ? `距参考区间下限还差约 ${proteinGap.gap} g，下一餐可参考 ${food.grams} g ${food.name} 或同类食物。`
          : `距参考区间下限还差约 ${proteinGap.gap} g，可以在缺口清单里挑一份同类食物。`,
      })
    } else if (day.protein !== null) {
      insights.push({ title: '蛋白质已有记录', text: `今天蛋白质约 ${day.protein} g，可与身体档案里的参考区间对照。` })
    }
    if (day.sodium !== null) {
      const over = day.sodium - profile.sodiumMax
      const top = day.topSodium[0]
      insights.push(
        over > 0
          ? {
              title: '钠的参考对照',
              text: `今天钠 ${day.sodium} mg，比参考上限多 ${over} mg${top ? `，主要来自 ${top.name}（约 ${top.mg} mg）` : ''}。`,
            }
          : { title: '钠还有参考空间', text: `钠 ${day.sodium} mg，距参考上限还有 ${profile.sodiumMax - day.sodium} mg。` },
      )
    }
    const fiberGap = day.gaps.find((g) => g.nutrient === '膳食纤维')
    if (fiberGap) {
      const food = fiberGap.foods[0]
      insights.push({
        title: '膳食纤维还差一点',
        text: food
          ? `距参考值 ${profile.fiberTarget} g 还差约 ${fiberGap.gap} g，可以先参考 ${food.grams} g ${food.name}。`
          : `距参考值 ${profile.fiberTarget} g 还差约 ${fiberGap.gap} g，可以搭配全谷、杂豆与蔬果。`,
      })
    }
    if (day.topEnergy[0]) {
      insights.push({
        title: '今日能量来源',
        text: `今天能量主要来自 ${day.topEnergy[0].name}（约 ${day.topEnergy[0].kcal} kcal）。`,
      })
    }
    if (week.recordedDays >= 2 && week.avgKcal !== null) {
      insights.push({
        title: '本周小记',
        text: `最近 7 天有 ${week.recordedDays} 天记录，平均每天约 ${week.avgKcal} kcal。`,
      })
    }
  }

  const actions = [
    { label: items === 0 ? '去记一餐' : '更新记录', to: '/diary' },
    { label: '去食物库', to: '/foods' },
    energy === null ? { label: '看身体档案', to: '/profile' } : { label: '问小据', to: '/ask' },
  ]

  const result = { headline, summary, insights: insights.slice(0, 4), actions }
  if (question) {
    result.answer =
      items === 0
        ? '今天还没有饮食记录。先在饮食日记记下一餐，小据就能按你的参考目标算出差额和搭配。'
        : '先看上面的解读和缺口清单；记入新的一餐后，小据会按最新记录重新生成分析。'
  }
  return result
}

export function buildAnalyzeMessages(facts) {
  const targets = ANALYSIS_TARGETS.map(([to, label]) => `- ${to}（${label}）`).join('\n')
  const brief = {
    profile: {
      stage: facts.profile.stage,
      bmiBand: facts.profile.bmiBand,
      goal: facts.profile.goal,
      activity: facts.profile.activity,
      energyTarget: facts.profile.energy,
      proteinRange: facts.profile.protein,
      fatRange: facts.profile.fat,
      carbRange: facts.profile.carb,
      fiberTarget: facts.profile.fiberTarget,
      sodiumMax: facts.profile.sodiumMax,
    },
    day: facts.day,
    week: facts.week,
  }
  const lines = [
    `以下是本机汇总好的数据（JSON）：\n${JSON.stringify(brief)}`,
    '',
    `允许的下一步入口：\n${targets}`,
    '',
    facts.question
      ? `用户追问：${facts.question}\n请把回答写进 answer 字段（不超过 160 字），同时保持 headline、summary、insights、actions。`
      : '本次没有用户追问，answer 输出空字符串。',
    '请只依据上面的汇总数字分析，只输出一个 JSON 对象。',
  ]
  return [
    { role: 'system', content: ANALYZE_SYSTEM_PROMPT },
    { role: 'user', content: lines.join('\n') },
  ]
}

/** 流式模式的提示词：先流式输出自然语言解读正文，再以 @@META@@ 分隔输出结构化 JSON */
export function buildAnalyzeStreamMessages(facts) {
  const base = buildAnalyzeMessages(facts)
  const system = ANALYZE_SYSTEM_PROMPT.replace(
    '只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：',
    `先输出一段给用户看的解读正文（不超过 220 字，第一句概括，再分 2–4 点写要点，引用摘要中的具体数字，不要使用代码块），另起一行输出 ${STREAM_DELIM}，紧接着输出下面这个 JSON 对象（不要输出其他解释）：`,
  )
  const user = base[1].content.replace('请只依据上面的汇总数字分析，只输出一个 JSON 对象。', `请只依据上面的汇总数字分析：先输出解读正文，再输出 ${STREAM_DELIM} 与结构化 JSON。`)
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

function emitAnalysisNdjson(res, payload, streamText) {
  const out = startNdjson(res)
  if (streamText) out.send({ type: 'delta', text: streamText })
  out.send({ type: 'done', payload })
  out.end()
}

function badText(text) {
  return hasForbiddenConclusion(text) || SELF_NEGATING_RE.test(text)
}

function fieldText(value, min, max) {
  const s = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length < min || s.length > max) return null
  return s
}

export function validateAnalyzeOutput(raw, fallback, question = '') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const headline = fieldText(raw.headline, 4, 32)
  const summary = fieldText(raw.summary, 8, 160)
  if (!headline || !summary) return fallback
  if (badText(headline) || badText(summary)) return fallback

  const rawInsights = Array.isArray(raw.insights) ? raw.insights.slice(0, 4) : []
  if (!rawInsights.length) return fallback
  const insights = []
  for (const it of rawInsights) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return fallback
    const title = fieldText(it.title, 2, 16)
    const text = fieldText(it.text, 6, 90)
    if (!title || !text) return fallback
    if (badText(title) || badText(text)) return fallback
    insights.push({ title, text })
  }

  const actions = []
  if (Array.isArray(raw.actions)) {
    for (const a of raw.actions.slice(0, 4)) {
      if (!a || typeof a !== 'object' || Array.isArray(a)) continue
      const label = fieldText(a.label, 2, 10)
      const to = typeof a.to === 'string' ? a.to.trim() : ''
      if (!label || !TARGET_SET.has(to) || badText(label)) continue
      if (!actions.some((x) => x.to === to)) actions.push({ label, to })
    }
  }
  const finalActions = actions.length ? actions.slice(0, 3) : fallback.actions

  let answer
  if (question) {
    const a = fieldText(raw.answer, 4, 220)
    if (!a || badText(a)) return fallback
    answer = a
  }

  return {
    headline,
    summary,
    insights,
    actions: finalActions,
    ...(question ? { answer } : {}),
  }
}

function hashKey(str) {
  let h = 5381
  for (let i = 0; i < str.length; i += 1) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return String(h >>> 0)
}

function getCache(key) {
  const hit = CACHE.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    CACHE.delete(key)
    return null
  }
  return hit.analysis
}

function setCache(key, analysis) {
  CACHE.set(key, { at: Date.now(), analysis })
  if (CACHE.size > 200) {
    const now = Date.now()
    for (const [k, v] of CACHE) if (now - v.at > CACHE_TTL_MS) CACHE.delete(k)
  }
}

export async function handleAnalyze(req, res, env = process.env) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD') {
    const status = deepseekStatus(env)
    sendJson(res, 200, { configured: status.askConfigured, provider: status.provider, model: status.model })
    return
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
    return
  }
  if (rateLimited(req)) {
    req.resume?.()
    sendJson(res, 429, { ok: false, error: 'rate_limited' })
    return
  }
  const parsedBody = await readJsonBody(req)
  if (!parsedBody.ok) {
    sendJson(res, parsedBody.error === 'too_large' ? 413 : 400, { ok: false, error: parsedBody.error })
    return
  }
  const validated = validateAnalyzeBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }
  const fallback = fallbackAnalysis(validated)
  const status = deepseekStatus(env)
  const wantStream = parsedBody.value && typeof parsedBody.value === 'object' && parsedBody.value.stream === true
  const fallbackText = validated.question ? fallback.answer || fallback.summary : `${fallback.headline}\n${fallback.summary}`
  if (!status.askConfigured) {
    if (wantStream) emitAnalysisNdjson(res, { ok: true, source: 'local', analysis: fallback }, fallbackText)
    else sendJson(res, 200, { ok: true, source: 'local', analysis: fallback })
    return
  }
  const cacheKey = hashKey(JSON.stringify({
    profile: validated.profile,
    day: validated.day,
    week: validated.week,
    question: validated.question,
  }))
  if (!validated.refresh) {
    const cached = getCache(cacheKey)
    if (cached) {
      if (wantStream) {
        const cachedText = validated.question ? cached.answer || cached.summary : `${cached.headline}\n${cached.summary}`
        emitAnalysisNdjson(res, { ok: true, source: 'ai', cached: true, model: status.model, analysis: cached }, cachedText)
      } else {
        sendJson(res, 200, { ok: true, source: 'ai', cached: true, model: status.model, analysis: cached })
      }
      return
    }
  }
  if (wantStream) {
    const out = startNdjson(res)
    const splitter = createMetaSplitter((chunk) => out.send({ type: 'delta', text: chunk }))
    let failed = false
    try {
      for await (const ev of callDeepSeekStream({
        env,
        model: status.model,
        messages: buildAnalyzeStreamMessages(validated),
        temperature: 0.5,
        maxTokens: 800,
        timeoutMs: 14_000,
      })) {
        if (res.writableEnded || res.destroyed) return
        if (ev.type === 'delta') splitter.feed(ev.text)
        else if (ev.type === 'error') {
          failed = true
          break
        } else if (ev.type === 'done') break
      }
    } catch {
      failed = true
    }
    const { text, metaFound, metaRaw } = splitter.finish()
    let final = fallback
    if (!failed && metaFound) {
      const parsed = extractJsonObject(metaRaw)
      const checked = validateAnalyzeOutput(parsed, fallback, validated.question)
      if (checked !== fallback) {
        final = checked
        if (!validated.refresh) setCache(cacheKey, final)
      }
    }
    if (final === fallback && !text && failed) {
      out.send({ type: 'done', payload: { ok: false, error: 'upstream_error' } })
    } else if (final === fallback) {
      out.send({ type: 'done', payload: { ok: true, source: 'local', analysis: fallback } })
    } else {
      out.send({ type: 'done', payload: { ok: true, source: 'ai', model: status.model, analysis: final } })
    }
    out.end()
    return
  }
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages: buildAnalyzeMessages(validated),
    temperature: 0.5,
    maxTokens: 700,
    timeoutMs: 10_000,
    json: true,
  })
  if (!called.ok) {
    sendJson(res, 200, { ok: true, source: 'local', analysis: fallback })
    return
  }
  const parsed = extractJsonObject(called.content)
  const analysis = validateAnalyzeOutput(parsed, fallback, validated.question)
  if (analysis === fallback) {
    sendJson(res, 200, { ok: true, source: 'local', analysis: fallback })
    return
  }
  if (!validated.refresh) setCache(cacheKey, analysis)
  sendJson(res, 200, { ok: true, source: 'ai', model: status.model, analysis })
}

export const __test__ = {
  validateAnalyzeBody,
  buildAnalyzeMessages,
  buildAnalyzeStreamMessages,
  validateAnalyzeOutput,
  fallbackAnalysis,
  handleAnalyze,
  ANALYSIS_TARGETS,
  ANALYZE_SYSTEM_PROMPT,
  deepseekStatus,
}
