/**
 * /api/ingredient —— 商品成分与作用解读（配料表逐项说明 + 商品整体说明）
 * GET  返回配置状态；
 * POST 接收商品标签信息（name / spec / category / ingredientsText / nutrition / claims）：
 *   1) 校验并净化请求体；
 *   2) 配置了 DeepSeek 时调用模型生成 JSON（关闭思考，低延迟）；
 *   3) 校验结构、配料名是否来自原文、禁用词与自我否定措辞，失败/未配置时回落本地确定性说明；
 *   4) 同一份标签信息短时缓存，避免重复调用。
 * 密钥只在服务端读取；只解释通常的配料作用与商品特点，不做判定、不编造数值。
 */
import { callDeepSeek, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { hasForbiddenConclusion } from './knowledge.mjs'

const MAX_BODY_BYTES = 24 * 1024
const RATE_LIMIT_PER_MIN = Number(process.env.INGREDIENT_RATE_PER_MIN) || 60
const CACHE_TTL_MS = 10 * 60 * 1000
const RATE = new Map()
const CACHE = new Map()

export const INGREDIENT_SYSTEM_PROMPT = `你是“食安有据”平台的标签解读助手“小据”。用户会给你一件商品的配料表、营养成分表与包装声称（均为标签原文转录）。
请解释：①每种主要成分通常是什么、在这件商品里起什么作用；②这件商品整体是什么样的食品。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：
{"overview":"一句商品整体说明，不超过80字","items":[{"name":"配料名","what":"它是什么，不超过45字","role":"在这件商品里的通常作用，不超过55字"}]}
规则：
1. items 输出 2–10 项，按配料表顺序覆盖主要配料；name 必须直接取自配料表原文，不要新增配料表里没有的成分；括号里的食品添加剂也按单个名称分别列出（如 柠檬酸、柠檬酸钠、β-胡萝卜素）。
2. 只解释通常的食品原料或添加剂作用，例如提供甜味、提供酸度、调节口感、着色、补充香气、营养强化、作为酸度调节剂等；不要编造具体添加量、检测结果、品牌历史或未给出的数字。
3. overview 概括商品品类、主要配料和标签上能看到的营养特点（如每 100 mL 糖 9.4 g、含维生素C），不要编造包装上没有的声称。
4. 不使用“合格、达标、认证、安全、不安全、健康、不健康、放心吃、已核验、推荐购买、最优”等结论词；不做疾病诊断或治疗建议，不给节食方案，不说“必须吃 / 不能吃”，不推荐品牌。
5. 不要写免责声明或否定自己的话，不要出现“仅供参考、不构成、非官方、未做检测、无法保证、无法判断、无法对比、暂无数据、暂无记录、暂无、不补 0”等措辞。
6. 语气平实、温和；只描述配料与标签信息本身，不评价商品好坏。`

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

export function validateIngredientBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const p = body.product && typeof body.product === 'object' && !Array.isArray(body.product) ? body.product : body
  const name = cleanText(p.name, 80)
  if (!name) return { error: 'bad_name' }
  const ingredientsText = cleanText(p.ingredientsText, 2000)
  if (ingredientsText.length < 2) return { error: 'bad_ingredients' }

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

  return {
    name,
    category: cleanText(p.category, 40),
    spec: cleanText(p.spec, 40),
    basisType,
    servingSize,
    servingUnit,
    basisLabel,
    ingredientsText,
    nutrition,
    claims,
  }
}

/** 拆分配料表原文：只按最外层分隔符切分，括号内的子配料跟随父配料，不单独成为一个主配料 */
export function splitIngredients(text) {
  const out = []
  let depth = 0
  let cur = ''
  const source = String(text || '').replace(/^配料[表]?[:：]\s*/, '')
  for (const ch of source) {
    if (ch === '(' || ch === '（') depth += 1
    if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1)
    if (depth === 0 && /[、,，;；\n]/.test(ch)) {
      const item = cur.trim()
      if (item) out.push(item)
      cur = ''
    } else {
      cur += ch
    }
  }
  const tail = cur.trim()
  if (tail) out.push(tail)
  return out.slice(0, 20)
}

function truncate(s, max) {
  const str = String(s || '').replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

/** 本地确定性成分说明：未配置、超时、限流或校验失败时的稳定回退 */
export function localIngredientExplain(product) {
  const ingredients = splitIngredients(product.ingredientsText)
  const overviewBits = []
  if (product.category) overviewBits.push(`属于${product.category}`)
  if (product.spec) overviewBits.push(`规格 ${product.spec}`)
  const top = ingredients.slice(0, 3).join('、')
  const macro = []
  if (product.nutrition.energyKcal !== undefined) macro.push(`能量 ${product.nutrition.energyKcal} kcal`)
  if (product.nutrition.sugar !== undefined) macro.push(`糖 ${product.nutrition.sugar} g`)
  if (product.nutrition.sodium !== undefined) macro.push(`钠 ${product.nutrition.sodium} mg`)
  const overview = truncate(
    `${product.name}${overviewBits.length ? `，${overviewBits.join('、')}` : ''}；配料表前几位是${top || '标签列出的原料'}${macro.length ? `，${product.basisLabel} 标示${macro.join('、')}` : ''}。`,
    110,
  )
  const items = ingredients.slice(0, 10).map((name, idx) => ({
    name,
    what: `配料表列出的成分“${name}”。`,
    role:
      idx < 3
        ? '排在配料表前列，通常加入量较高，是这件商品的主要原料之一。'
        : '排在配料表后段，用于补充风味、口感或加工特性。',
  }))
  if (items.length < 2) {
    items.push({
      name: ingredients[0] || '配料',
      what: '标签配料表中的原料。',
      role: '按标签配料表原文列出的原料使用。',
    })
  }
  return { overview, items: items.slice(0, 10) }
}

export function buildIngredientMessages(product) {
  const brief = {
    name: product.name,
    category: product.category || undefined,
    spec: product.spec || undefined,
    basis: product.basisLabel,
    ingredientsText: product.ingredientsText,
    ingredients: splitIngredients(product.ingredientsText),
    nutrition: product.nutrition,
    claims: product.claims,
  }
  return [
    { role: 'system', content: INGREDIENT_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `以下是商品标签信息（JSON）：\n${JSON.stringify(brief)}\n\n请按规则输出商品整体说明与每种成分的作用，只依据这些标签原文与数值，只输出一个 JSON 对象。`,
    },
  ]
}

function normName(s) {
  return String(s || '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[（(].*?[)）]/g, '')
    .toLowerCase()
}

function normPlain(s) {
  return String(s || '')
    .replace(/[\s\u3000]/g, '')
    .toLowerCase()
}

export function validateIngredientOutput(raw, fallback, ingredientsText) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const overview = fieldText(raw.overview, 6, 160)
  if (!overview || badText(overview)) return fallback
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 12) : []
  const ingredientsPlain = normPlain(ingredientsText)
  const seen = new Set()
  const items = []
  for (const it of rawItems) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return fallback
    const name = fieldText(it.name, 1, 30)
    const what = fieldText(it.what, 2, 90)
    const role = fieldText(it.role, 4, 120)
    if (!name || !what || !role) continue
    if (badText(name) || badText(what) || badText(role)) return fallback
    const key = normName(name) || normPlain(name)
    if (!key || seen.has(key)) continue
    if (!ingredientsPlain.includes(normPlain(name)) && !ingredientsPlain.includes(key)) continue
    seen.add(key)
    items.push({ name, what, role })
    if (items.length >= 10) break
  }
  if (items.length < 2) return fallback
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
  if (CACHE.size > 300) {
    const now = Date.now()
    for (const [k, v] of CACHE) if (now - v.at > CACHE_TTL_MS) CACHE.delete(k)
  }
}

export async function handleIngredient(req, res, env = process.env) {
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
  const validated = validateIngredientBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }
  const fallback = localIngredientExplain(validated)
  const status = deepseekStatus(env)
  if (!status.askConfigured) {
    sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  const cacheKey = hashKey(
    JSON.stringify({
      name: validated.name,
      category: validated.category,
      spec: validated.spec,
      basis: validated.basisLabel,
      ingredientsText: validated.ingredientsText,
      nutrition: validated.nutrition,
      claims: validated.claims,
    }),
  )
  const refresh = parsedBody.value && typeof parsedBody.value === 'object' && parsedBody.value.refresh === true
  if (!refresh) {
    const cached = getCache(cacheKey)
    if (cached) {
      sendJson(res, 200, { ok: true, source: 'ai', cached: true, model: status.model, result: cached })
      return
    }
  }
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages: buildIngredientMessages(validated),
    temperature: 0.3,
    maxTokens: 900,
    timeoutMs: 14_000,
    json: true,
  })
  if (!called.ok) {
    sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  const parsed = extractJsonObject(called.content)
  const result = validateIngredientOutput(parsed, fallback, validated.ingredientsText)
  if (result === fallback) {
    sendJson(res, 200, { ok: true, source: 'local', result: fallback })
    return
  }
  if (!refresh) setCache(cacheKey, result)
  sendJson(res, 200, { ok: true, source: 'ai', model: status.model, result })
}

export const __test__ = {
  validateIngredientBody,
  splitIngredients,
  localIngredientExplain,
  buildIngredientMessages,
  validateIngredientOutput,
  handleIngredient,
  INGREDIENT_SYSTEM_PROMPT,
  deepseekStatus,
}
