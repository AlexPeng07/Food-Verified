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
  "name": "完整食品名称（品牌 + 品名 + 品类），如：美汁源 果粒橙 橙汁饮料",
  "spec": "净含量/规格，使用规范单位写法，如 450 mL、180 g",
  "category": "食品类别，如 橙汁饮料、含乳饮料、饼干",
  "basisType": "100g 或 100ml 或 serving 或 null",
  "servingSize": "每份的克数或毫升数，数字或 null",
  "servingUnit": "g 或 ml 或 null",
  "ingredientsText": "配料表原文，用顿号分隔，括号内容保留",
  "claims": [{"text": "包装上的声称或宣传语原文", "confidence": 0.95}],
  "nutrition": {"energyKcal": null, "protein": null, "fat": null, "saturatedFat": null, "transFat": null, "carb": null, "sugar": null, "fiber": null, "sodium": null, "cholesterol": null},
  "confidence": {"name": 0.95, "spec": 0.95, "category": 0.95, "ingredientsText": 0.95, "claims": 0.95, "nutrition": 0.95},
  "uncertain": ["仅记录确实缺少的标签项，如未标示饱和脂肪"]
}
规则：
1. 所有数值按标签上写的基准（每 100 g、每 100 mL 或每份）原样抄录，不要换算；energyKcal 填能量（kcal），若标签只标 kJ，按 1 kcal = 4.184 kJ 换算后保留 1 位小数。
2. 多张图可能是商品正面、背面标签、营养成分表或宣传图：综合全部图片，优先采用文字最清晰的标签图；忽略“广告”、平台水印、页脚版权小字、“图片仅供参考”“图案仅供参考”“请以实物为准”等装饰与声明文字。
3. 配料表、营养成分表、规格与食品名称要完整抄录；图片里确实没有或无法辨认的项目直接填 null 或空数组，并在 confidence 中省略该项，不要猜。
4. claims 只抄包装上真正用于宣传的声称短语，如“0 蔗糖”“无糖”“低钠”“高蛋白”“含维生素C”；不要把配料表、营养数值、解释性小字或警示语当作声称，最多 8 条，去重。不判断是否满足标准。
5. confidence 只填 0.9–1 之间的数字，表示清晰可读字段的抄录把握；不输出低于 0.9 的数值。
6. 只输出 JSON。`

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
