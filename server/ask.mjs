/**
 * /api/ask —— 检索增强 AI 答疑（可选，DeepSeek 只依据本机知识库来源作答）
 * GET  返回配置状态 { configured, provider, model }；
 * POST 接收 { question ≤500 字, image? dataURL }：
 *   1) 可选：先把图片转录成标签字段（只用于识别问题对象，不做独立判定）；
 *   2) 确定性检索本机知识库（声称/标准/问答/术语/配料/话术/社区用户上传的档案）；
 *   3) 0 条来源直接返回固定无结果话术，不调模型；
 *   4) 有来源才让模型在 [S1]..[Sn] 中作答，并校验引用编号、长度、结论词；
 *   5) 校验失败或资料不足统一回落固定无结果话术。
 * 密钥只在服务端读取；未配置返回 503，前端自动降级本机检索。
 */
import { callDeepSeek, callDeepSeekStream, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { startNdjson } from './ndjson.mjs'
import { transcribeImages } from './vision.mjs'
import { NO_RESULT_TEXT, buildContext, searchKnowledge, validateCitedAnswer } from './knowledge.mjs'

const MAX_BODY_BYTES = 3 * 1024 * 1024
const MAX_QUESTION_CHARS = 500
const MAX_IMAGE_CHARS = 1_500_000
const RATE_LIMIT_PER_MIN = Number(process.env.ASK_RATE_PER_MIN) || 10
const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/
const DEFAULT_IMAGE_QUESTION = '这张包装图里的标签说了什么？'
const RATE = new Map()

export const ASK_SYSTEM_PROMPT = `你是“食安有据”的答疑助手。严格按以下规则回答：
1. 只能依据下面编号为 [S1]..[Sn] 的资料回答，不得引用资料以外的知识，不得编造数值、条款、标准编号或结论。
2. 每条关键依据后标注对应来源编号（如 [S1]）；引用的编号必须来自下面列出的资料。
3. 资料不足以回答时，answer 固定输出 NO_RESULT，不要猜测，也不要编造。
4. 不要使用“合格、达标、认证、安全、不安全、放心吃、健康、不健康、已核验、推荐购买、最优”等结论词（引用标准名称“食品安全国家标准”时除外）。
5. 不做疾病诊断或治疗建议；涉及身体指标时只说明通用参考范围，并建议咨询医生或营养师。
6. 涉及具体商品时，只说“按标签标示值与资料条件比对”，不称为检测结果，也不替商品下结论。
7. 如果用户随问题上传了包装图，只能说明“图片只用于识别问题对象，不独立判定”。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：{"used":[1],"answer":"……[S1]……"}
其中 used 为实际引用的来源序号数组，answer 为回答正文且不超过 400 字。`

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

export function validateAskBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (question.length > MAX_QUESTION_CHARS) return { error: 'question_too_long' }
  let image = null
  if (body.image !== undefined && body.image !== null && body.image !== '') {
    if (typeof body.image !== 'string') return { error: 'bad_image' }
    if (body.image.length > MAX_IMAGE_CHARS) return { error: 'image_too_large' }
    if (!DATA_URL_RE.test(body.image)) return { error: 'bad_image' }
    image = body.image.replace(/\s+/g, '')
  }
  if (!question && !image) return { error: 'empty' }
  return { question, image }
}

/** 把问题与图片转录字段拼成检索词（只用于检索，不做判定） */
export function buildRetrievalQuery(question, recognized) {
  const parts = [String(question || '').trim()]
  if (recognized && typeof recognized === 'object') {
    if (typeof recognized.name === 'string') parts.push(recognized.name)
    if (typeof recognized.spec === 'string') parts.push(recognized.spec)
    if (typeof recognized.ingredientsText === 'string') parts.push(recognized.ingredientsText.slice(0, 400))
    if (Array.isArray(recognized.claims)) {
      for (const c of recognized.claims) {
        if (c && typeof c === 'object' && typeof c.text === 'string') parts.push(c.text)
        else if (typeof c === 'string') parts.push(c)
      }
    }
  }
  return parts
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ')
}

export function buildAskMessages({ question, sources, recognized }) {
  const system = `${ASK_SYSTEM_PROMPT}\n\n可引用资料：\n${buildContext(sources)}`
  const lines = [`用户问题：${String(question || '').trim() || DEFAULT_IMAGE_QUESTION}`]
  if (recognized && typeof recognized === 'object') {
    const brief = {
      name: typeof recognized.name === 'string' ? recognized.name : null,
      spec: typeof recognized.spec === 'string' ? recognized.spec : null,
      claims: Array.isArray(recognized.claims)
        ? recognized.claims.map((c) => (c && typeof c === 'object' ? c.text : c)).filter((x) => typeof x === 'string')
        : [],
      ingredientsText: typeof recognized.ingredientsText === 'string' ? recognized.ingredientsText.slice(0, 300) : null,
    }
    lines.push(`用户随问题上传了一张包装照片，识别到的标签字段（只用于识别问题对象，不独立判定）：${JSON.stringify(brief)}`)
  }
  lines.push('请按规则只依据上面列出的资料作答，输出 JSON。')
  return [
    { role: 'system', content: system },
    { role: 'user', content: lines.join('\n') },
  ]
}

/** 流式模式的提示词：正文直接输出（不再要求 JSON），来源编号由服务端根据检索结果校验 */
export function buildAskStreamMessages({ question, sources, recognized }) {
  const rules = ASK_SYSTEM_PROMPT.split('只输出一个 JSON 对象')[0]
  const system = `${rules}只输出回答正文，不要输出 JSON、不要输出代码块；保留 [S1]..[Sn] 引用标注，回答正文不超过 400 字。\n\n可引用资料：\n${buildContext(sources)}`
  const lines = [`用户问题：${String(question || '').trim() || DEFAULT_IMAGE_QUESTION}`]
  if (recognized && typeof recognized === 'object') {
    const brief = {
      name: typeof recognized.name === 'string' ? recognized.name : null,
      spec: typeof recognized.spec === 'string' ? recognized.spec : null,
      claims: Array.isArray(recognized.claims)
        ? recognized.claims.map((c) => (c && typeof c === 'object' ? c.text : c)).filter((x) => typeof x === 'string')
        : [],
      ingredientsText: typeof recognized.ingredientsText === 'string' ? recognized.ingredientsText.slice(0, 300) : null,
    }
    lines.push(`用户随问题上传了一张包装照片，识别到的标签字段（只用于识别问题对象，不独立判定）：${JSON.stringify(brief)}`)
  }
  lines.push('请按规则只依据上面列出的资料作答，直接输出回答正文。')
  return [
    { role: 'system', content: system },
    { role: 'user', content: lines.join('\n') },
  ]
}

function extractUsedFromAnswer(answer, sources) {
  const used = []
  const re = /\[S(\d+)\]/g
  let m
  while ((m = re.exec(answer)) !== null) {
    const n = Number(m[1])
    if (Number.isInteger(n) && n >= 1 && n <= sources.length && !used.includes(n)) used.push(n)
  }
  return used.sort((a, b) => a - b)
}

function noResult(res, stream = false) {
  if (stream) {
    const out = startNdjson(res)
    out.send({ type: 'delta', text: NO_RESULT_TEXT })
    out.send({ type: 'done', payload: { ok: true, mode: 'no_result', text: NO_RESULT_TEXT, sources: [] } })
    out.end()
    return
  }
  sendJson(res, 200, { ok: true, mode: 'no_result', text: NO_RESULT_TEXT, sources: [] })
}

async function handleAskStream({ res, env, status, question, sources, recognized }) {
  const out = startNdjson(res)
  const messages = buildAskStreamMessages({ question, sources, recognized })
  let raw = ''
  let failed = false
  try {
    for await (const ev of callDeepSeekStream({
      env,
      model: status.model,
      messages,
      temperature: 0.2,
      maxTokens: 600,
      timeoutMs: 30_000,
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
  const answer = raw.trim()
  if (failed && !answer) {
    out.send({ type: 'done', payload: { ok: false, error: 'upstream_error' } })
    out.end()
    return
  }
  const used = extractUsedFromAnswer(answer, sources)
  const check = answer ? validateCitedAnswer({ used, answer }, sources) : { ok: false }
  if (check.ok) {
    out.send({
      type: 'done',
      payload: { ok: true, mode: 'ai', answer: check.answer, sources: check.sources, used: check.used, model: status.model },
    })
  } else {
    out.send({ type: 'done', payload: { ok: true, mode: 'no_result', text: NO_RESULT_TEXT, sources: [] } })
  }
  out.end()
}

export async function handleAsk(req, res, env = process.env) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD') {
    const status = deepseekStatus(env)
    sendJson(res, 200, {
      configured: status.askConfigured,
      provider: status.provider,
      model: status.model,
      visionConfigured: status.visionConfigured,
    })
    return
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
    return
  }

  const status = deepseekStatus(env)
  if (!status.askConfigured) {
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
  const validated = validateAskBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, validated.error === 'image_too_large' ? 413 : 400, { ok: false, error: validated.error })
    return
  }

  const { question, image } = validated
  const wantStream = parsedBody.value && typeof parsedBody.value === 'object' && parsedBody.value.stream === true
  let recognized = null
  if (image) {
    const trans = await transcribeImages([{ slot: 'ingredients', dataUrl: image }], env, {
      promptText: '请转录这张包装或标签照片中清晰可见的标签信息，按字段返回 JSON；看不清的填 null，不做任何判断。',
    })
    if (trans.ok) {
      recognized = trans.data
    } else if (!question || trans.error === 'unconfigured') {
      // 没有任何文字问题时，图片识别失败就无法继续；有文字问题时降级为只按文字检索
      if (trans.error === 'unconfigured') {
        sendJson(res, 503, { ok: false, error: 'unconfigured' })
      } else {
        sendJson(res, trans.error === 'timeout' ? 504 : 502, { ok: false, error: 'vision_failed' })
      }
      return
    }
  }

  const query = buildRetrievalQuery(question, recognized)
  const sources = searchKnowledge(query)
  if (!sources.length) {
    noResult(res, wantStream)
    return
  }
  if (wantStream) {
    await handleAskStream({ res, env, status, question, sources, recognized })
    return
  }

  const messages = buildAskMessages({ question, sources, recognized })
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages,
    temperature: 0.2,
    maxTokens: 600,
    timeoutMs: 30_000,
    json: true,
  })
  if (!called.ok) {
    if (called.reason === 'timeout') {
      sendJson(res, 504, { ok: false, error: 'timeout' })
    } else if (called.reason === 'unconfigured') {
      sendJson(res, 503, { ok: false, error: 'unconfigured' })
    } else if (called.reason === 'upstream') {
      sendJson(res, 502, { ok: false, error: 'upstream_error', status: called.status })
    } else {
      sendJson(res, 502, { ok: false, error: called.reason || 'upstream_error' })
    }
    return
  }

  const parsed = extractJsonObject(called.content)
  if (!parsed) {
    noResult(res)
    return
  }
  const check = validateCitedAnswer(parsed, sources)
  if (!check.ok) {
    noResult(res)
    return
  }
  sendJson(res, 200, {
    ok: true,
    mode: 'ai',
    answer: check.answer,
    sources: check.sources,
    used: check.used,
    model: status.model,
  })
}

export const __test__ = {
  validateAskBody,
  buildRetrievalQuery,
  buildAskMessages,
  buildAskStreamMessages,
  ASK_SYSTEM_PROMPT,
  NO_RESULT_TEXT,
  searchKnowledge,
  validateCitedAnswer,
  buildContext,
  handleAsk,
  deepseekStatus,
}
