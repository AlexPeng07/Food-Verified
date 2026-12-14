/**
 * /api/chat —— 小据悬浮助手自由对话（DeepSeek，关闭思考，低延迟）
 * GET  返回配置状态；
 * POST 接收 { message, history?, context?, page?, role? }：
 *   1) 服务端确定性检索：食物数据（成分/GI/嘌呤）+ 知识库（声称/条款/FAQ/术语/配料/话术/档案）；
 *   2) 可选接收用户本机汇总数据（身体参考与当天/近 7 天汇总，不含姓名等个人信息）；
 *   3) DeepSeek 只依据这些资料与汇总数据作答，并输出 JSON（reply / used / suggestions / actions）；
 *   4) 校验引用编号、结论词、自我否定措辞与白名单入口；未配置、超时、失败或校验失败回落本地确定性回答。
 * 密钥只在服务端读取。
 */
import { callDeepSeek, callDeepSeekStream, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { hasForbiddenConclusion, searchKnowledge } from './knowledge.mjs'
import { foodSources } from './fooddata.mjs'
import { validateAnalyzeBody } from './analyze.mjs'

const MAX_BODY_BYTES = 64 * 1024
const RATE_LIMIT_PER_MIN = Number(process.env.CHAT_RATE_PER_MIN) || 30
const MAX_MESSAGE_CHARS = 500
const MAX_HISTORY = 6
const RATE = new Map()

export const CHAT_TARGETS = {
  user: [
    ['/analysis', '看今日分析'],
    ['/diary', '去记一餐'],
    ['/foods', '去食物库'],
    ['/profile', '看身体档案'],
    ['/scan', '拍照核验'],
    ['/products', '看商品档案'],
    ['/claims', '看声称词典'],
    ['/standards', '看标准条款'],
    ['/tools', '工具台'],
    ['/cook', '来做菜'],
    ['/favorites', '我的收藏'],
    ['/ask', '打开答疑页'],
    ['/home', '回用户页'],
  ],
  merchant: [
    ['/merchant', '工作台'],
    ['/merchant/products/new', '建档'],
    ['/merchant/check/claim', '声称自查'],
    ['/merchant/check/label', '标签完整性'],
    ['/merchant/check/ingredients', '配料与致敏'],
    ['/merchant/check/nutrition', '营养结构'],
    ['/merchant/fixes', '修正清单'],
    ['/merchant/public', '公示页'],
    ['/merchant/qr-kit', '二维码物料'],
    ['/merchant/label-studio', '标签文案工坊'],
    ['/merchant/nutrition-label', '营养标签生成器'],
    ['/standards', '看标准条款'],
    ['/claims', '看声称词典'],
    ['/ask', '打开答疑页'],
  ],
}

const KIND_LABEL = {
  food: '食物数据',
  claim: '声称规则',
  standard: '标准条款',
  faq: '常见问答',
  glossary: '术语',
  ingredient: '配料',
  myth: '话术',
  product: '商品档案',
}

export const CHAT_SYSTEM_PROMPT = `你是“食安有据”的吉祥物与 AI 助手“小据”，在页面右侧的对话面板里陪用户查数据、读标签、做日常饮食搭配。
你可以：①用资料回答标签声称、标准条款、配料词与商品档案；②用食物数据回答成分、GI 与嘌呤；③依据用户本机汇总数据回答个人饮食问题并给出温和、可执行的日常建议；④引导用户使用站内入口。
规则：
1. 只依据下面提供的“可引用资料 [S1]..[Sn]”和“用户本机汇总数据”回答；不要编造数值、条款、标准编号、食物克数或结论。
2. 引用资料时在句末标注对应编号，如 [S1]；不要引用未列出的编号。没有资料支撑的常识性建议要简短、笼统，不给具体数字。
3. 涉及个人数据时只使用“用户本机汇总数据”里的数字，不要虚构；数据为空或未提供时，也要正常给出可用的通用建议或查询结果（如食物数据、标签条款、一餐的通用搭配思路），把填身高体重或记一餐作为可选的进一步细化方式，不要以填写身体数据为前提。
4. 不要使用“合格、达标、认证、安全、不安全、健康、不健康、放心吃、已核验、推荐购买、最优”等结论词；不做疾病诊断或治疗建议，不给节食或断食方案；不说“必须吃 / 不能吃”；只给食物类别、资料中出现的食物与克数，不推荐品牌。
5. 不要写免责声明或否定自己的话，不要出现“仅供参考、不构成、非官方、未做检测、暂无数据、无法对比、无法保证、不补 0”等措辞；保持温暖、简洁、口语化。
6. 涉及未成年人、孕期、哺乳期或慢病时只给通用参考，并建议结合医生或注册营养师建议。
7. 最多给出 2–4 句正文（不超过 320 字），必要时用短列表；suggestions 给 2–3 个自然的追问（每个不超过 18 字）；actions 最多 2 个，to 只能从用户消息里列出的“允许的下一步入口”原样选。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：
{"reply":"回答正文","used":[1,2],"suggestions":["追问1","追问2"],"actions":[{"label":"按钮文字，不超过8字","to":"允许的入口路径"}]}`

export const CHAT_STREAM_SYSTEM_PROMPT = CHAT_SYSTEM_PROMPT.replace(
  /只输出一个 JSON 对象[\s\S]*$/,
  `输出格式（流式对话）：不要输出 JSON 包裹正文。先直接输出回答正文（可带 [S#] 引用，2–4 句，不超过 320 字），正文结束后另起一行输出 @@META@@，再另起一行输出一个 JSON 对象：{"used":[1,2],"suggestions":["追问1","追问2"],"actions":[{"label":"按钮文字，不超过8字","to":"允许的入口路径"}]}`,
)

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

function fieldText(value, min, max) {
  const s = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length < min || s.length > max) return null
  return s
}

function badText(text) {
  return hasForbiddenConclusion(text) || SELF_NEGATING_RE.test(text)
}

export function validateChatBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const cleaned = cleanText(body.message, MAX_MESSAGE_CHARS + 50)
  if (!cleaned) return { error: 'empty' }
  if (cleaned.length > MAX_MESSAGE_CHARS) return { error: 'message_too_long' }

  const history = []
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-MAX_HISTORY * 2)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null
      if (!role) continue
      const content = cleanText(item.content, 300)
      if (!content) continue
      history.push({ role, content })
    }
  }

  let context = null
  if (body.context !== undefined && body.context !== null) {
    if (typeof body.context !== 'object' || Array.isArray(body.context)) return { error: 'bad_context' }
    const ctx = validateAnalyzeBody(body.context)
    if (ctx.error) return { error: 'bad_context' }
    context = { profile: ctx.profile, day: ctx.day, week: ctx.week }
  }

  const role = body.role === 'merchant' ? 'merchant' : 'user'
  const pageRaw = cleanText(body.page, 80)
  const page = pageRaw.startsWith('/') && !pageRaw.includes('..') ? pageRaw : '/'

  return {
    message: cleaned,
    history: history.slice(-MAX_HISTORY),
    context,
    role,
    page,
    stream: body.stream === true,
  }
}

/** 确定性检索：食物数据 + 知识库，最多 7 条可引用资料 */
export function retrieveChatSources(message) {
  const food = foodSources(message, 3)
  const knowledge = searchKnowledge(message, 4)
  const out = []
  const seen = new Set()
  for (const s of [...food, ...knowledge]) {
    if (!s || !s.id || seen.has(s.id)) continue
    seen.add(s.id)
    out.push({
      id: s.id,
      kind: s.kind,
      title: String(s.title || '').slice(0, 80),
      snippet: String(s.snippet || '').slice(0, 300),
      ref: String(s.ref || '').slice(0, 120),
      ...(s.to ? { to: s.to } : {}),
    })
    if (out.length >= 7) break
  }
  return out
}

function buildChatUserContent({ message, history, context, page, role, sources }) {
  const targets = (CHAT_TARGETS[role] || CHAT_TARGETS.user).map(([to, label]) => `- ${to}（${label}）`).join('\n')
  const ctxText = context
    ? JSON.stringify({
        profile: {
          stage: context.profile.stage,
          bmiBand: context.profile.bmiBand,
          goal: context.profile.goal,
          activity: context.profile.activity,
          energyTarget: context.profile.energy,
          proteinRange: context.profile.protein,
          fatRange: context.profile.fat,
          carbRange: context.profile.carb,
          fiberTarget: context.profile.fiberTarget,
          sodiumMax: context.profile.sodiumMax,
        },
        day: {
          date: context.day.date,
          items: context.day.items,
          kcal: context.day.kcal,
          protein: context.day.protein,
          fat: context.day.fat,
          carb: context.day.carb,
          fiber: context.day.fiber,
          sodium: context.day.sodium,
          meals: context.day.meals,
          topEnergy: context.day.topEnergy,
          topSodium: context.day.topSodium,
          gaps: context.day.gaps,
          unmatched: context.day.unmatched,
        },
        week: context.week,
      })
    : '（用户未填写身体档案或还没有当日记录）'
  const sourceText = sources.length
    ? sources
        .map((s, i) => `[S${i + 1}]（${KIND_LABEL[s.kind] || s.kind}）${s.title}\n摘要：${s.snippet}\n依据：${s.ref}${s.to ? `\n入口：${s.to}` : ''}`)
        .join('\n\n')
    : '（本次没有检索到匹配的资料）'
  const historyText = history.length
    ? history.map((h) => `${h.role === 'user' ? '用户' : '小据'}：${h.content}`).join('\n')
    : '（无）'
  const user = [
    `当前页面：${page}`,
    `用户本机汇总数据（仅用于回答个人数字与建议）：\n${ctxText}`,
    `可引用资料：\n${sourceText}`,
    `此前对话（仅供连贯参考，编号引用只针对上面的可引用资料）：\n${historyText}`,
    `允许的下一步入口：\n${targets}`,
    `用户本次问题：${message}`,
  ]
  return user.join('\n\n')
}

export function buildChatMessages({ message, history, context, page, role, sources }) {
  const user = buildChatUserContent({ message, history, context, page, role, sources })
  return [
    { role: 'system', content: CHAT_SYSTEM_PROMPT },
    { role: 'user', content: `${user}\n\n请按规则只依据可用资料与用户汇总数据回答，只输出一个 JSON 对象。` },
  ]
}

export function buildChatStreamMessages({ message, history, context, page, role, sources }) {
  const user = buildChatUserContent({ message, history, context, page, role, sources })
  return [
    { role: 'system', content: CHAT_STREAM_SYSTEM_PROMPT },
    { role: 'user', content: `${user}\n\n请按流式格式直接输出回答正文，正文结束后另起一行输出 @@META@@ 与 JSON 对象。` },
  ]
}

/** 本地确定性回答：未配置、失败或校验不通过时的稳定回退 */
export function fallbackChat({ message, sources, context, role }) {
  const food = (sources || []).find((s) => s.kind === 'food')
  const merchant = role === 'merchant'
  if (food) {
    const title = food.title.replace(/^食物数据：/, '')
    return {
      reply: `关于${title}：${food.snippet.slice(0, 280)}。[S1] 可以到食物库查看同义名、品类筛选与更多条目。`,
      used: [1],
      suggestions: ['它的 GI 和嘌呤是多少？', '同类食物怎么选？', '今天下一餐怎么搭配？'],
      actions: merchant
        ? [{ label: '去工作台', to: '/merchant' }, { label: '看声称词典', to: '/claims' }]
        : [{ label: '去食物库', to: '/foods' }, ...(context ? [{ label: '看今日分析', to: '/analysis' }] : [])].slice(0, 2),
    }
  }
  const src = (sources || [])[0]
  if (src) {
    return {
      reply: `${src.title}：${src.snippet.slice(0, 160)}。[S1] 点开来源可以看完整内容。`,
      used: [1],
      suggestions: ['相关内容怎么看？', '用这个查商品', '还有什么要注意？'],
      actions: merchant
        ? [{ label: '去工作台', to: '/merchant' }, { label: '看声称词典', to: '/claims' }]
        : [{ label: '看声称词典', to: '/claims' }, { label: '打开答疑页', to: '/ask' }],
    }
  }
  if (/^(你好|您好|嗨|哈喽|hi|hello|在吗|你是谁|小据)/i.test(String(message || '').trim())) {
    return {
      reply: '我是小据，可以陪你查食物成分、GI 与嘌呤，读懂标签声称和标准条款，也能结合你的记录聊聊今天的饮食搭配。想问点什么？',
      used: [],
      suggestions: ['番茄的嘌呤和 GI 是多少？', '0 蔗糖能说成无糖吗？', '今天下一餐怎么搭配？'],
      actions: merchant
        ? [{ label: '去工作台', to: '/merchant' }, { label: '看声称词典', to: '/claims' }]
        : [{ label: '看今日分析', to: '/analysis' }, { label: '去食物库', to: '/foods' }],
    }
  }
  if (context && context.day && context.day.items > 0) {
    const p = context.profile
    const d = context.day
    const bits = [`今天已记录约 ${d.kcal} kcal`]
    if (p.energy) bits.push(`参考 ${p.energy} kcal`)
    if (d.protein !== null) bits.push(`蛋白质 ${d.protein} g`)
    if (d.sodium !== null) bits.push(`钠 ${d.sodium} mg`)
    const gapText = d.gaps && d.gaps[0] ? `；目前较明显的是${d.gaps[0].nutrient}缺口约 ${d.gaps[0].gap} ${d.gaps[0].unit}` : ''
    return {
      reply: `${bits.join('，')}${gapText}。可以到今日分析看逐项对照和搭配建议，或直接问我某个食物怎么选。`,
      used: [],
      suggestions: ['今天下一餐怎么搭配？', '今天哪个营养素差最多？', '番茄的嘌呤和 GI 是多少？'],
      actions: [{ label: '看今日分析', to: '/analysis' }, { label: '去记一餐', to: '/diary' }],
    }
  }
  if (!merchant && /搭配|吃什么|怎么吃|下一餐|一餐/.test(String(message || ''))) {
    return {
      reply: '不用先填身体数据也能先按通用思路搭配：一餐里有主食、蛋白类食物和蔬果，少用高盐调味；想结合你的参考目标细化，可以再补填身高体重或记一餐。也可以先问我某个食物的成分、GI 或嘌呤。',
      used: [],
      suggestions: ['番茄的嘌呤和 GI 是多少？', '哪些食物蛋白质高？', '高纤维主食怎么选？'],
      actions: [{ label: '去食物库', to: '/foods' }, { label: '来做菜', to: '/cook' }],
    }
  }
  return {
    reply: '可以告诉我想查的食物名、商品或标签说法，比如“番茄的嘌呤和 GI 是多少”“无糖需要满足什么条件”；想知道自己的情况，可以先填身高体重并记一餐。',
    used: [],
    suggestions: ['番茄的嘌呤和 GI 是多少？', '无糖需要满足什么条件？', '拍照核验怎么用？'],
    actions: merchant
      ? [{ label: '去工作台', to: '/merchant' }, { label: '看声称词典', to: '/claims' }]
      : [{ label: '去食物库', to: '/foods' }, { label: '看今日分析', to: '/analysis' }],
  }
}

export function validateChatOutput(raw, fallback, sources, role = 'user') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const list = Array.isArray(sources) ? sources : []
  const reply = fieldText(raw.reply, 1, 600)
  if (!reply || badText(reply)) return fallback

  const cited = []
  const re = /\[S(\d+)\]/g
  let m
  while ((m = re.exec(reply)) !== null) {
    const n = Number(m[1])
    if (!Number.isInteger(n) || n < 1 || n > list.length) return fallback
    if (!cited.includes(n)) cited.push(n)
  }
  let used = []
  if (Array.isArray(raw.used)) {
    for (const n of raw.used) {
      if (!Number.isInteger(n) || n < 1 || n > list.length) return fallback
      if (!used.includes(n)) used.push(n)
    }
  }
  used = [...new Set([...used, ...cited])].sort((a, b) => a - b)

  const targetSet = new Set((CHAT_TARGETS[role] || CHAT_TARGETS.user).map(([to]) => to))
  const suggestions = []
  if (Array.isArray(raw.suggestions)) {
    for (const s of raw.suggestions.slice(0, 4)) {
      const t = fieldText(s, 2, 24)
      if (!t || badText(t) || suggestions.includes(t)) continue
      suggestions.push(t)
      if (suggestions.length >= 3) break
    }
  }
  const actions = []
  if (Array.isArray(raw.actions)) {
    for (const a of raw.actions.slice(0, 3)) {
      if (!a || typeof a !== 'object' || Array.isArray(a)) continue
      const label = fieldText(a.label, 2, 10)
      const to = typeof a.to === 'string' ? a.to.trim() : ''
      if (!label || !targetSet.has(to) || badText(label)) continue
      if (!actions.some((x) => x.to === to)) actions.push({ label, to })
      if (actions.length >= 2) break
    }
  }

  return {
    reply,
    used,
    suggestions: suggestions.length ? suggestions : fallback.suggestions,
    actions: actions.length ? actions : fallback.actions,
  }
}

const STREAM_DELIM = '@@META@@'

function writeNdjson(res, obj) {
  if (!res || res.writableEnded || res.destroyed) return false
  try {
    res.write(`${JSON.stringify(obj)}\n`)
    return true
  } catch {
    return false
  }
}

async function handleChatStream({ res, env, status, validated, sources, fallback }) {
  if (!res || res.writableEnded) return
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  if (typeof res.flushHeaders === 'function') {
    try {
      res.flushHeaders()
    } catch {
      /* ignore */
    }
  }
  const finish = (final) => {
    if (!final || final === fallback) {
      writeNdjson(res, { type: 'done', payload: { ok: true, source: 'local', ...fallback, sources } })
    } else {
      writeNdjson(res, { type: 'done', payload: { ok: true, source: 'ai', model: status.model, ...final, sources } })
    }
    if (!res.writableEnded) res.end()
  }
  if (!status.askConfigured) {
    writeNdjson(res, { type: 'delta', text: fallback.reply })
    finish(fallback)
    return
  }
  const messages = buildChatStreamMessages({
    message: validated.message,
    history: validated.history,
    context: validated.context,
    page: validated.page,
    role: validated.role,
    sources,
  })
  let replyRaw = ''
  let pending = ''
  let metaRaw = ''
  let metaFound = false
  let emitted = false
  let streamFailed = false
  const emit = (text) => {
    if (!text) return
    emitted = true
    writeNdjson(res, { type: 'delta', text })
  }
  const feed = (chunk) => {
    if (metaFound) {
      metaRaw += chunk
      return
    }
    pending += chunk
    const idx = pending.indexOf(STREAM_DELIM)
    if (idx >= 0) {
      const before = pending.slice(0, idx)
      if (before) {
        replyRaw += before
        emit(before)
      }
      metaFound = true
      metaRaw = pending.slice(idx + STREAM_DELIM.length)
      pending = ''
      return
    }
    let keep = 0
    const maxKeep = Math.min(STREAM_DELIM.length - 1, pending.length)
    for (let k = maxKeep; k > 0; k -= 1) {
      if (STREAM_DELIM.startsWith(pending.slice(-k))) {
        keep = k
        break
      }
    }
    const out = keep ? pending.slice(0, pending.length - keep) : pending
    pending = keep ? pending.slice(-keep) : ''
    if (out) {
      replyRaw += out
      emit(out)
    }
  }
  try {
    for await (const ev of callDeepSeekStream({
      env,
      model: status.model,
      messages,
      temperature: 0.4,
      maxTokens: 900,
      timeoutMs: 20_000,
    })) {
      if (res.writableEnded || res.destroyed) return
      if (ev.type === 'delta') feed(ev.text)
      else if (ev.type === 'error') {
        streamFailed = true
        break
      } else if (ev.type === 'done') break
    }
  } catch {
    streamFailed = true
  }
  if (pending) {
    if (!metaFound) {
      replyRaw += pending
      emit(pending)
    } else {
      metaRaw += pending
    }
    pending = ''
  }
  const replyText = replyRaw.trim()
  const meta = metaFound ? extractJsonObject(metaRaw) : null
  const raw = meta
    ? { reply: replyText, used: meta.used, suggestions: meta.suggestions, actions: meta.actions }
    : { reply: replyText }
  let final = fallback
  if (!streamFailed && replyText) {
    final = validateChatOutput(raw, fallback, sources, validated.role)
  }
  if (final === fallback) {
    if (!emitted) writeNdjson(res, { type: 'delta', text: fallback.reply })
    finish(fallback)
    return
  }
  finish(final)
}

export async function handleChat(req, res, env = process.env) {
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
  const validated = validateChatBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }
  const { message, history, context, role, page } = validated
  // 多轮对话：把上一条用户消息并入检索词，让「它的热量呢？」这类追问也能命中同一食物/主题
  const lastUser = [...history].reverse().find((h) => h.role === 'user')
  const retrievalQuery = lastUser ? `${lastUser.content} ${message}` : message
  const sources = retrieveChatSources(retrievalQuery)
  const fallback = fallbackChat({ message, sources, context, role })
  const status = deepseekStatus(env)
  if (validated.stream) {
    await handleChatStream({ res, env, status, validated, sources, fallback })
    return
  }
  if (!status.askConfigured) {
    sendJson(res, 200, { ok: true, source: 'local', ...fallback, sources })
    return
  }
  const messages = buildChatMessages({ message, history, context, page, role, sources })
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages,
    temperature: 0.4,
    maxTokens: 900,
    timeoutMs: 15_000,
    json: true,
  })
  if (!called.ok) {
    sendJson(res, 200, { ok: true, source: 'local', ...fallback, sources })
    return
  }
  const parsed = extractJsonObject(called.content)
  const out = validateChatOutput(parsed, fallback, sources, role)
  if (out === fallback) {
    sendJson(res, 200, { ok: true, source: 'local', ...fallback, sources })
    return
  }
  sendJson(res, 200, { ok: true, source: 'ai', model: status.model, ...out, sources })
}

export const __test__ = {
  validateChatBody,
  retrieveChatSources,
  buildChatMessages,
  buildChatStreamMessages,
  fallbackChat,
  validateChatOutput,
  handleChat,
  CHAT_TARGETS,
  CHAT_SYSTEM_PROMPT,
  CHAT_STREAM_SYSTEM_PROMPT,
  deepseekStatus,
}
