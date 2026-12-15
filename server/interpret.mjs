/**
 * /api/interpret —— 商品逐条解读（配料表与营养成分表）
 * 场景：商品没有可核对的含量声称时，不再给出空白结论，而是按标签原文生成逐条解读。
 * GET  返回配置状态；
 * POST 接收精简后的商品标签信息（name / basis / ingredientsText / nutrition / claims / allergens 等）：
 *   1) 校验并净化请求体（字段白名单、数值范围、字符串长度）；
 *   2) 配置了 DeepSeek 时调用模型生成结构化逐条解读（关闭思考，低延迟）；
 *   3) 校验结构、长度、禁用词与自我否定措辞，失败/未配置时回落本地确定性解读；
 *   4) 同一份标签信息短时缓存，避免重复调用。
 * 密钥只在服务端读取；本接口只解读标签原文，不伪造包装声称。
 */
import { callDeepSeek, callDeepSeekStream, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { startNdjson } from './ndjson.mjs'
import { hasForbiddenConclusion } from './knowledge.mjs'

const MAX_BODY_BYTES = 24 * 1024
const RATE_LIMIT_PER_MIN = Number(process.env.INTERPRET_RATE_PER_MIN) || 40
const CACHE_TTL_MS = 10 * 60 * 1000
const RATE = new Map()
const CACHE = new Map()

export const INTERPRET_SYSTEM_PROMPT = `你是“食安有据”平台的标签解读助手“小据”。用户会给你一件商品标签上的配料表、营养成分表、致敏提示与标签声称（均为标签原文转录）。
请把配料与营养成分表拆成 4–6 条逐条解读，帮助读者对照包装原文阅读。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：
{"overview":"一句总览，不超过60字","items":[{"title":"小标题，不超过16字","text":"逐条解读，不超过110字","basis":"依据，如：标签配料表原文；标签营养成分表"}]}
规则：
1. items 输出 4–6 条，依次覆盖：配料表结构（前几位配料）、能量与蛋白质/脂肪/碳水、钠、糖与膳食纤维、致敏物质提示、标签声称说明（有声称时）。
2. 每条都必须引用传入的具体数值或配料名称，不要编造未给出的数字、标准编号、检测结果或包装上没有的声称。
3. 标签上没有含量声称时，overview 直接概括配料与营养表要点，不要写“没有可核验的声称”“无结论”“暂无”等否定式表述。
4. 不要使用“合格、达标、认证、安全、不安全、健康、不健康、放心吃、已核验、推荐购买、最优”等结论词；不做疾病诊断或治疗建议，不给节食或断食方案，不说“必须吃 / 不能吃”，不推荐品牌。
5. 不要写免责声明或否定自己的话，不要出现“仅供参考、不构成、非官方、未做检测、无法保证、无法判断、无法对比、暂无数据、暂无记录、暂无、不补 0”等措辞。
6. 语气平实、温和、面向日常阅读；只描述标签原文与数值本身，不替读者下“好/坏”判断。`

const SELF_NEGATING_RE = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|无法对比|无法与|暂无数据|暂无记录|暂无|不负责任|不补\s*0/

const NUTRIENT_KEYS = {
  energyKcal: 20000,
  protein: 2000,
  fat: 2000,
  saturatedFat: 2000,
  transFat: 2000,
  carb: 3000,
  sugar: 2000,
  fiber: 500,
  sodium: 100000,
  cholesterol: 5000,
}

const ALLERGEN_NAMES = {
  gluten: '含麸质谷物',
  milk: '乳',
  egg: '蛋',
  soy: '大豆',
  peanut: '花生',
  nut: '坚果',
  fish: '鱼',
  shellfish: '甲壳类或贝类',
  sesame: '芝麻',
}

const ALLERGEN_TERMS = {
  gluten: /小麦|大麦|黑麦|面粉|麸质|面包/,
  milk: /牛奶|生牛乳|乳粉|乳清|奶油|奶酪|乳制品|炼乳|酸奶/,
  egg: /鸡蛋|蛋清|蛋黄|全蛋|蛋粉/,
  soy: /大豆|黄豆|酱油|豆粕|豆浆/,
  peanut: /花生/,
  nut: /核桃|腰果|杏仁|榛子|开心果|坚果|碧根果|夏威夷果/,
  fish: /鱼露|鱼油|鱼肉|鳕鱼|金枪鱼/,
  shellfish: /虾|蟹|蛤|牡蛎|贝类/,
  sesame: /芝麻/,
}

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

function numOrNull(value, max) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return Math.round(Math.min(max, Math.max(0, n)) * 10) / 10
}

function fieldText(value, min, max) {
  const s = cleanText(value, max + 20)
  if (s.length < min || s.length > max) return null
  return s
}

function badText(text) {
  return hasForbiddenConclusion(text) || SELF_NEGATING_RE.test(text)
}

export function validateInterpretBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const p = body.product && typeof body.product === 'object' && !Array.isArray(body.product) ? body.product : body
  const name = cleanText(p.name, 80)
  if (!name) return { error: 'bad_name' }

  const nutrition = {}
  const src = p.nutrition && typeof p.nutrition === 'object' && !Array.isArray(p.nutrition) ? p.nutrition : {}
  for (const [key, max] of Object.entries(NUTRIENT_KEYS)) {
    const v = numOrNull(src[key], max)
    if (v !== null) nutrition[key] = v
  }

  const basisRaw = p.basis && typeof p.basis === 'object' ? p.basis : {}
  const basisType = basisRaw.type === '100ml' ? '100ml' : basisRaw.type === 'serving' ? 'serving' : '100g'
  const servingSize = basisType === 'serving' ? numOrNull(basisRaw.servingSize, 10000) : null
  const servingUnit = basisRaw.servingUnit === 'ml' ? 'ml' : 'g'
  const basisLabel =
    basisType === '100ml'
      ? '每 100 mL'
      : basisType === 'serving'
        ? `每份${servingSize ? ` ${servingSize} ${servingUnit === 'ml' ? 'mL' : 'g'}` : ''}`
        : '每 100 g'

  const claims = Array.isArray(p.claims)
    ? p.claims
        .slice(0, 12)
        .map((c) => cleanText(typeof c === 'string' ? c : c && typeof c === 'object' ? c.text : '', 60))
        .filter(Boolean)
    : []

  const allergens = Array.isArray(p.allergens)
    ? [...new Set(p.allergens.map((a) => cleanText(a, 20)).filter(Boolean))].slice(0, 12)
    : []

  return {
    name,
    brand: cleanText(p.brand, 60),
    category: cleanText(p.category, 30),
    spec: cleanText(p.spec, 40),
    basisType,
    servingSize,
    servingUnit,
    basisLabel,
    ingredientsText: cleanText(p.ingredientsText, 2000),
    nutrition,
    claims,
    allergens,
    labelNotes: cleanText(p.labelNotes, 1200),
    refresh: body.refresh === true,
  }
}

function nrvPct(value, ref) {
  return Math.round((value / ref) * 100)
}

function splitIngredients(text) {
  return String(text || '')
    .split(/[、,，;；\n]/)
    .map((s) => s.replace(/^配料[表]?[:：]?/, '').trim())
    .filter(Boolean)
    .slice(0, 40)
}

function truncate(s, max) {
  const str = String(s || '').replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

function detectAllergens(product) {
  const out = new Set(product.allergens || [])
  const text = product.ingredientsText || ''
  for (const [id, re] of Object.entries(ALLERGEN_TERMS)) {
    if (out.has(id)) continue
    if (re.test(text)) out.add(id)
  }
  return [...out].filter((id) => id in ALLERGEN_NAMES)
}

/** 本地确定性逐条解读：未配置、超时、限流或校验失败时的稳定回退，永远不为空 */
export function localInterpret(product) {
  const { name, basisLabel, ingredientsText, nutrition, claims } = product
  const ingredients = splitIngredients(ingredientsText)
  const items = []

  if (ingredients.length) {
    items.push({
      title: `配料表（${ingredients.length} 种）`,
      text: `前三位是${ingredients.slice(0, 3).join('、')}；排在越前通常加入量越高。完整配料：${truncate(ingredients.join('、'), 110)}。`,
      basis: '标签配料表原文',
    })
  }

  const macroBits = []
  if (nutrition.energyKcal !== undefined) macroBits.push(`能量 ${nutrition.energyKcal} kcal`)
  if (nutrition.protein !== undefined) macroBits.push(`蛋白质 ${nutrition.protein} g（NRV ${nrvPct(nutrition.protein, 60)}%）`)
  if (nutrition.fat !== undefined) macroBits.push(`脂肪 ${nutrition.fat} g（NRV ${nrvPct(nutrition.fat, 60)}%）`)
  if (nutrition.carb !== undefined) macroBits.push(`碳水 ${nutrition.carb} g（NRV ${nrvPct(nutrition.carb, 300)}%）`)
  if (macroBits.length) {
    const fatBits = []
    if (nutrition.saturatedFat !== undefined) fatBits.push(`其中饱和脂肪 ${nutrition.saturatedFat} g`)
    if (nutrition.transFat !== undefined) fatBits.push(`反式脂肪 ${nutrition.transFat} g`)
    items.push({
      title: '能量与供能成分',
      text: `${basisLabel} 标示：${macroBits.join('，')}${fatBits.length ? `；${fatBits.join('，')}` : ''}。可以按实际吃到的份量折算。`,
      basis: '标签营养成分表',
    })
  }

  const microBits = []
  if (nutrition.sodium !== undefined) {
    const level =
      nutrition.sodium <= 120
        ? '，在每 100 g(mL) 120 mg 以内'
        : nutrition.sodium <= 600
          ? '，处于 120–600 mg 区间'
          : '，超过每 100 g(mL) 600 mg'
    microBits.push(`钠 ${nutrition.sodium} mg（NRV ${nrvPct(nutrition.sodium, 2000)}%）${level}`)
  }
  if (nutrition.sugar !== undefined) {
    const note = nutrition.sugar <= 0.5 ? '（接近 0）' : nutrition.sugar <= 5 ? '（在 5 g 以内）' : ''
    microBits.push(`糖 ${nutrition.sugar} g${note}`)
  }
  if (nutrition.fiber !== undefined) microBits.push(`膳食纤维 ${nutrition.fiber} g（NRV ${nrvPct(nutrition.fiber, 25)}%）`)
  if (microBits.length) {
    const tips = []
    if (nutrition.sugar !== undefined && nutrition.sugar > 15) tips.push('可以结合每次食用份量一起看')
    if (nutrition.sodium !== undefined && nutrition.sodium > 600) tips.push('可以搭配清淡的饮品或配菜')
    items.push({
      title: '钠、糖与膳食纤维',
      text: `${basisLabel} 标示：${microBits.join('，')}。${tips.length ? `${tips.join('；')}。` : '按日常份量对照即可。'}`,
      basis: '标签营养成分表',
    })
  }

  const allergens = detectAllergens(product)
  if (allergens.length) {
    items.push({
      title: '致敏物质提示',
      text: `配料表出现与${allergens.map((a) => ALLERGEN_NAMES[a]).join('、')}相关的原料；对这类原料敏感时请先核对包装上的致敏提示与配料原文。`,
      basis: '配料表文本与致敏提示',
    })
  }

  if (claims.length) {
    items.push({
      title: '标签声称说明',
      text: `包装上标示了 ${claims.length} 条声称：${truncate(claims.join('、'), 70)}；逐条规则判定见本页上方结论，这里补充配料与营养表要点。`,
      basis: '标签声称原文',
    })
  }

  if (items.length < 3) {
    items.push({
      title: '配料与营养表对照',
      text: ingredientsText
        ? '先看排在前面的主要原料，再结合营养成分表按每份实际吃到的量对照阅读。'
        : '可以结合包装实物上的配料表与营养成分表逐项对照阅读。',
      basis: '标签信息',
    })
  }
  if (items.length < 3) {
    items.push({
      title: '按份量阅读标签',
      text: '营养成分表按标示基准给出数值，实际吃到的量可以按份量比例折算。',
      basis: '标签营养成分表',
    })
  }

  const finalItems = items.slice(0, 6)
  const overviewBits = []
  if (nutrition.energyKcal !== undefined) overviewBits.push(`能量 ${nutrition.energyKcal} kcal`)
  if (nutrition.protein !== undefined) overviewBits.push(`蛋白质 ${nutrition.protein} g`)
  if (nutrition.sodium !== undefined) overviewBits.push(`钠 ${nutrition.sodium} mg`)
  const overview = `${name}：${basisLabel}${overviewBits.length ? `约含${overviewBits.join('、')}` : '的标签要点'}，已整理 ${finalItems.length} 条逐条解读。`
  return { overview, items: finalItems }
}

export function buildInterpretMessages(product) {
  const brief = {
    name: product.name,
    brand: product.brand || undefined,
    category: product.category || undefined,
    spec: product.spec || undefined,
    basis: product.basisLabel,
    ingredientsText: product.ingredientsText,
    nutrition: product.nutrition,
    claims: product.claims,
    allergens: product.allergens,
    labelNotes: product.labelNotes || undefined,
  }
  const lines = [
    `以下是商品标签信息（JSON）：\n${JSON.stringify(brief)}`,
    '',
    '请按规则把配料表与营养成分表拆成逐条解读，只依据这些标签原文与数值，只输出一个 JSON 对象。',
  ]
  return [
    { role: 'system', content: INTERPRET_SYSTEM_PROMPT },
    { role: 'user', content: lines.join('\n') },
  ]
}

/** 流式模式：直接输出可读的逐条解读正文，便于边生成边展示 */
export const INTERPRET_STREAM_SYSTEM_PROMPT = `${INTERPRET_SYSTEM_PROMPT.split('只输出一个 JSON 对象')[0]}直接输出给用户看的逐条解读正文，不要输出 JSON、不要输出代码块、不要使用 Markdown 标记。
格式要求：
第一行：一句总览（不超过 60 字）；
第二行起：每条解读一行，格式为「序号. 小标题｜解读正文｜依据」，三列之间用全角竖线“｜”分隔；
共输出 4–6 条，依次覆盖配料表结构、能量与供能成分、钠、糖与膳食纤维、致敏物质、标签声称说明（有声称时）。
${INTERPRET_SYSTEM_PROMPT.slice(INTERPRET_SYSTEM_PROMPT.indexOf('规则：'))}
补充：描述包装上的声称时，请统一写“营养声称”或“标签声称”，不要出现“健康声称”字样。`

export function buildInterpretStreamMessages(product) {
  const brief = {
    name: product.name,
    brand: product.brand || undefined,
    category: product.category || undefined,
    spec: product.spec || undefined,
    basis: product.basisLabel,
    ingredientsText: product.ingredientsText,
    nutrition: product.nutrition,
    claims: product.claims,
    allergens: product.allergens,
    labelNotes: product.labelNotes || undefined,
  }
  return [
    { role: 'system', content: INTERPRET_STREAM_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `以下是商品标签信息（JSON）：\n${JSON.stringify(brief)}\n\n请按格式输出总览与逐条解读，只依据这些标签原文与数值。`,
    },
  ]
}

/** 解析流式正文：第一行总览，后面每行“序号. 小标题｜正文｜依据” */
export function parseInterpretStreamText(text) {
  const lines = String(text || '')
    .replace(/\*\*/g, '')
    .replace(/健康声称/g, '营养声称')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!lines.length) return null
  let overview = ''
  const items = []
  for (const rawLine of lines) {
    const stripped = rawLine.replace(/^[-*•]\s*/, '')
    const numbered = stripped.match(/^\s*(?:\d{1,2}\s*[.、．)）]|[一二三四五六七八九十]+\s*[、.．])\s*(.+)$/)
    const body = numbered ? numbered[1].trim() : stripped
    const parts = body
      .split(/[｜|]/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length >= 3) {
      items.push({ title: parts[0], text: parts[1], basis: parts.slice(2).join('；') })
    } else if (parts.length === 2) {
      items.push({ title: parts[0], text: parts[1], basis: '标签配料表与营养成分表' })
    } else if (!overview) {
      overview = body.replace(/^(总览|概述|overview)\s*[:：]\s*/i, '').trim()
    } else if (!items.length) {
      overview = overview ? `${overview} ${body}` : body
    }
  }
  if (!overview || items.length < 3) return null
  return { overview, items: items.slice(0, 6) }
}

function formattedInterpretText(result) {
  const lines = [result.overview]
  result.items.forEach((it, i) => {
    lines.push(`${i + 1}. ${it.title}｜${it.text}｜${it.basis}`)
  })
  return lines.join('\n')
}

export function validateInterpretOutput(raw, fallback) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const overview = fieldText(raw.overview, 6, 160)
  if (!overview || badText(overview)) return fallback
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 6) : []
  if (rawItems.length < 3) return fallback
  const items = []
  for (const it of rawItems) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return fallback
    const title = fieldText(it.title, 1, 30)
    const text = fieldText(it.text, 8, 220)
    if (!title || !text) return fallback
    if (badText(title) || badText(text)) return fallback
    const basis = cleanText(it.basis, 60) || '标签配料表与营养成分表'
    if (badText(basis)) return fallback
    items.push({ title, text, basis })
  }
  return { overview, items }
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
  return hit.result
}

function setCache(key, result) {
  CACHE.set(key, { at: Date.now(), result })
  if (CACHE.size > 200) {
    const now = Date.now()
    for (const [k, v] of CACHE) if (now - v.at > CACHE_TTL_MS) CACHE.delete(k)
  }
}

export async function handleInterpret(req, res, env = process.env) {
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
  const validated = validateInterpretBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }
  const fallback = localInterpret(validated)
  const status = deepseekStatus(env)
  const wantStream = parsedBody.value && typeof parsedBody.value === 'object' && parsedBody.value.stream === true
  const emitStream = (payload, result) => {
    const out = startNdjson(res)
    out.send({ type: 'delta', text: formattedInterpretText(result) })
    out.send({ type: 'done', payload })
    out.end()
  }
  if (!status.askConfigured) {
    if (wantStream) emitStream({ ok: true, source: 'local', result: fallback }, fallback)
    else sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  const cacheKey = hashKey(
    JSON.stringify({
      name: validated.name,
      basis: validated.basisLabel,
      ingredientsText: validated.ingredientsText,
      nutrition: validated.nutrition,
      claims: validated.claims,
      allergens: validated.allergens,
    }),
  )
  if (!validated.refresh) {
    const cached = getCache(cacheKey)
    if (cached) {
      const payload = { ok: true, source: 'ai', cached: true, model: status.model, result: cached }
      if (wantStream) emitStream(payload, cached)
      else sendJson(res, 200, payload)
      return
    }
  }
  if (wantStream) {
    const out = startNdjson(res)
    let raw = ''
    let failed = false
    try {
      for await (const ev of callDeepSeekStream({
        env,
        model: status.model,
        messages: buildInterpretStreamMessages(validated),
        temperature: 0.4,
        maxTokens: 760,
        timeoutMs: 14_000,
      })) {
        if (res.writableEnded || res.destroyed) return
        if (ev.type === 'delta') {
          raw += ev.text
          out.send({ type: 'delta', text: ev.text })
        } else if (ev.type === 'error') {
          failed = true
          break
        } else if (ev.type === 'done') {
          break
        }
      }
    } catch {
      failed = true
    }
    const parsed = failed && !raw.trim() ? null : parseInterpretStreamText(raw)
    const checked = parsed ? validateInterpretOutput(parsed, fallback) : fallback
    if (checked === fallback) {
      if (failed && !raw.trim()) {
        out.send({ type: 'done', payload: { ok: false, error: 'upstream_error' } })
      } else {
        out.send({ type: 'done', payload: { ok: true, source: 'local', result: fallback } })
      }
      out.end()
      return
    }
    if (!validated.refresh) setCache(cacheKey, checked)
    out.send({ type: 'done', payload: { ok: true, source: 'ai', model: status.model, result: checked } })
    out.end()
    return
  }
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages: buildInterpretMessages(validated),
    temperature: 0.4,
    maxTokens: 760,
    timeoutMs: 12_000,
    json: true,
  })
  if (!called.ok) {
    sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  const parsed = extractJsonObject(called.content)
  const result = validateInterpretOutput(parsed, fallback)
  if (result === fallback) {
    sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  if (!validated.refresh) setCache(cacheKey, result)
  sendJson(res, 200, { ok: true, source: 'ai', model: status.model, result })
}

export const __test__ = {
  validateInterpretBody,
  buildInterpretMessages,
  buildInterpretStreamMessages,
  parseInterpretStreamText,
  validateInterpretOutput,
  localInterpret,
  handleInterpret,
  INTERPRET_SYSTEM_PROMPT,
  deepseekStatus,
}
