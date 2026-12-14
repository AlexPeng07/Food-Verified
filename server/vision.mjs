/**
 * /api/vision —— 标签转录代理（可选的识别服务）
 * 只把包装照片转录成结构化字段草稿，不做任何规则判定；密钥只在服务端读取，绝不下发浏览器。
 * 没有配置 DEEPSEEK_API_KEY 或 VISION_PROVIDER=manual 时返回未配置，前端自动保持手动录入。
 * 上游调用统一走 server/deepseek.mjs（同一套提示词/解析也供 /api/ask 带图提问使用）。
 */
import { callDeepSeek, extractJsonObject } from './deepseek.mjs'

const MAX_IMAGES = 3
const MAX_BODY_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_CHARS = 2_000_000
const RATE_LIMIT_PER_MIN = Number(process.env.VISION_RATE_PER_MIN) || 10
const SLOTS = new Set(['front', 'ingredients', 'nutrition'])
const SLOT_LABEL = { front: '正面', ingredients: '配料表', nutrition: '营养成分表' }
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/

const RATE = new Map()

const SYSTEM_PROMPT = `你是食品包装标签转录助手。只把图片中清晰可见的标签信息抄录成 JSON，不判断任何声称是否成立，不推测看不清的内容。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字，字段固定如下：
{
  "name": "食品名称，看不清填 null",
  "spec": "净含量/规格，如 500 mL，看不清填 null",
  "category": "食品类别，不确定填 null",
  "basisType": "100g 或 100ml 或 serving 或 null",
  "servingSize": "每份的克数或毫升数，数字或 null",
  "servingUnit": "g 或 ml 或 null",
  "ingredientsText": "配料表原文，用顿号分隔，括号内容保留；看不清填 null",
  "claims": [{"text": "包装上的宣传语原文", "confidence": 0.9}],
  "nutrition": {"energyKcal": null, "protein": null, "fat": null, "saturatedFat": null, "transFat": null, "carb": null, "sugar": null, "fiber": null, "sodium": null, "cholesterol": null},
  "confidence": {"name": 0.9, "spec": 0.9, "category": 0.8, "ingredientsText": 0.9, "claims": 0.9, "nutrition": 0.8},
  "uncertain": ["看不清或不确定的项目说明"]
}
规则：
1. 所有数值按标签上写的基准（每 100 g、每 100 mL 或每份）原样抄录，不要换算；energyKcal 填能量（kcal），若标签只标 kJ，按 1 kcal = 4.184 kJ 换算后保留 1 位小数。
2. 看不清或图片中没有的项目填 null，不要猜；没有的声称给空数组。
3. claims 只抄包装上的宣传语原文，不判断是否满足标准，也不补充标准里没有的内容。
4. confidence 是 0 到 1 的小数，表示你对该字段抄录准确性的把握；看不清的字段给低置信度或省略。
5. 只输出 JSON。`

export function visionStatus(env = process.env) {
  const key = String(env.DEEPSEEK_API_KEY || '').trim()
  const provider = String(env.VISION_PROVIDER || 'deepseek').trim().toLowerCase() || 'deepseek'
  const configured = Boolean(key) && provider === 'deepseek'
  return { configured, provider: configured ? 'deepseek' : 'manual' }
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

function validateImages(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.images)) return { error: 'bad_request' }
  if (body.images.length < 1 || body.images.length > MAX_IMAGES) return { error: 'image_count' }
  const seen = new Set()
  const out = []
  for (const item of body.images) {
    if (!item || typeof item !== 'object') return { error: 'bad_request' }
    const slot = String(item.slot || '')
    if (!SLOTS.has(slot) || seen.has(slot)) return { error: 'bad_slot' }
    const url = typeof item.dataUrl === 'string' ? item.dataUrl : ''
    if (!DATA_URL_RE.test(url) || url.length > MAX_IMAGE_CHARS) return { error: 'bad_image' }
    seen.add(slot)
    out.push({ slot, dataUrl: url.replace(/\s+/g, '') })
  }
  return { images: out }
}

const parseModelContent = extractJsonObject

/**
 * 把已校验的包装照片转录成字段草稿（不做判定）。
 * images: [{ slot, dataUrl }]；返回 { ok:true, data } 或 { ok:false, error }
 * error ∈ 'unconfigured' | 'timeout' | 'unreachable' | 'upstream' | 'upstream_bad_json' | 'bad_output'
 */
export async function transcribeImages(images, env = process.env, options = {}) {
  if (!String(env.DEEPSEEK_API_KEY || '').trim()) {
    return { ok: false, error: 'unconfigured' }
  }
  const totalChars = images.reduce((n, i) => n + i.dataUrl.length, 0)
  if (totalChars > 4_200_000) return { ok: false, error: 'too_large' }

  const promptText =
    options.promptText ||
    `请转录以下包装照片，按字段返回 JSON：${images.map((i) => `${SLOT_LABEL[i.slot] || '包装'}（${i.slot}）`).join('、')}。看不清的填 null。`
  const userContent = [
    { type: 'text', text: promptText },
    ...images.map((i) => ({ type: 'image_url', image_url: { url: i.dataUrl } })),
  ]

  const called = await callDeepSeek({
    env,
    model: String(env.VISION_MODEL || 'deepseek-flash'),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    temperature: 0,
    maxTokens: 1200,
    timeoutMs: 45_000,
    json: true,
  })
  if (!called.ok) {
    const map = {
      timeout: 'timeout',
      unreachable: 'unreachable',
      upstream: 'upstream',
      bad_json: 'upstream_bad_json',
      unconfigured: 'unconfigured',
    }
    return { ok: false, error: map[called.reason] || 'upstream', status: called.status }
  }
  const parsed = parseModelContent(called.content)
  if (!parsed) return { ok: false, error: 'bad_output' }
  return { ok: true, data: parsed }
}

export async function handleVision(req, res, env = process.env) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD') {
    sendJson(res, 200, visionStatus(env))
    return
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
    return
  }

  const status = visionStatus(env)
  if (!status.configured) {
    // 先排空请求体再回包，避免客户端写入被重置
    req.resume?.()
    sendJson(res, 503, { ok: false, error: 'unconfigured' })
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
  const validated = validateImages(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }

  const result = await transcribeImages(validated.images, env)
  if (!result.ok) {
    if (result.error === 'timeout') {
      sendJson(res, 504, { ok: false, error: 'upstream_timeout' })
    } else if (result.error === 'unreachable') {
      sendJson(res, 502, { ok: false, error: 'upstream_unreachable' })
    } else if (result.error === 'upstream') {
      sendJson(res, 502, { ok: false, error: 'upstream_error', status: result.status })
    } else if (result.error === 'upstream_bad_json') {
      sendJson(res, 502, { ok: false, error: 'upstream_bad_json' })
    } else if (result.error === 'unconfigured') {
      sendJson(res, 503, { ok: false, error: 'unconfigured' })
    } else {
      sendJson(res, 502, { ok: false, error: 'bad_output' })
    }
    return
  }
  sendJson(res, 200, { ok: true, data: result.data })
}

export const __test__ = {
  parseModelContent,
  validateImages,
  visionStatus,
  SYSTEM_PROMPT,
}
