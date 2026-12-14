/**
 * DeepSeek 上游调用的公共封装（仅服务端使用，密钥只从环境变量读取，绝不回传浏览器/日志）。
 * /api/vision 与 /api/ask 共用：系统根证书合并、状态判断、统一请求与 JSON 提取。
 */
import tls from 'node:tls'

let trustReady = false
/** Node 24+ 可把系统根证书并入默认信任链（部分网络环境的根证书只装在系统里）；不关闭校验 */
export function ensureSystemTrust() {
  if (trustReady) return
  trustReady = true
  try {
    if (typeof tls.getCACertificates === 'function' && typeof tls.setDefaultCACertificates === 'function') {
      const merged = [...tls.getCACertificates('default'), ...tls.getCACertificates('system')]
      tls.setDefaultCACertificates([...new Set(merged)])
    }
  } catch {
    /* Node 20 等没有该 API 时沿用默认 CA */
  }
}

export function deepseekStatus(env = process.env) {
  const key = String(env.DEEPSEEK_API_KEY || '').trim()
  const visionProvider = String(env.VISION_PROVIDER || 'deepseek').trim().toLowerCase() || 'deepseek'
  const askProvider = String(env.ASK_PROVIDER || 'deepseek').trim().toLowerCase() || 'deepseek'
  const askConfigured = Boolean(key) && askProvider === 'deepseek'
  const visionConfigured = Boolean(key) && visionProvider === 'deepseek'
  return {
    configured: askConfigured && visionConfigured,
    askConfigured,
    visionConfigured,
    provider: askConfigured ? 'deepseek' : 'manual',
    model: String(env.ASK_MODEL || 'deepseek-flash').trim() || 'deepseek-flash',
    visionModel: String(env.VISION_MODEL || 'deepseek-flash').trim() || 'deepseek-flash',
  }
}

/**
 * 调用 DeepSeek chat/completions。
 * 返回 { ok:true, content } 或 { ok:false, reason:'unconfigured'|'timeout'|'unreachable'|'upstream'|'bad_json', status? }。
 * 上游响应体可能含账号信息，只记录状态码，不打印体内容，也不含密钥。
 */
export async function callDeepSeek({
  env = process.env,
  model,
  messages,
  temperature = 0.2,
  maxTokens = 600,
  timeoutMs = 30_000,
  json = true,
} = {}) {
  const key = String(env.DEEPSEEK_API_KEY || '').trim()
  if (!key) return { ok: false, reason: 'unconfigured' }

  const payload = {
    model: model || 'deepseek-flash',
    thinking: { type: 'disabled' },
    temperature,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    max_tokens: maxTokens,
    messages,
  }

  let upstream
  try {
    ensureSystemTrust()
    upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    const detail =
      e && typeof e === 'object' && 'cause' in e && e.cause
        ? String(e.cause.code || e.cause.message || e.cause)
        : ''
    console.error('[deepseek] request failed:', name, e instanceof Error ? e.message : String(e), detail)
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable' }
  }

  if (!upstream.ok) {
    return { ok: false, reason: 'upstream', status: upstream.status }
  }

  let data
  try {
    data = await upstream.json()
  } catch {
    return { ok: false, reason: 'bad_json' }
  }
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    return { ok: false, reason: 'bad_json' }
  }
  return { ok: true, content }
}

/**
 * 流式调用 DeepSeek chat/completions（stream: true，thinking disabled）。
 * 异步生成器：yield { type:'delta', text } / { type:'done' } / { type:'error', reason, status? }。
 * 上游响应体不打印、不回传错误详情；密钥只在服务端。
 */
export async function* callDeepSeekStream({
  env = process.env,
  model,
  messages,
  temperature = 0.4,
  maxTokens = 900,
  timeoutMs = 20_000,
} = {}) {
  const key = String(env.DEEPSEEK_API_KEY || '').trim()
  if (!key) {
    yield { type: 'error', reason: 'unconfigured' }
    return
  }
  const payload = {
    model: model || 'deepseek-flash',
    thinking: { type: 'disabled' },
    temperature,
    max_tokens: maxTokens,
    stream: true,
    messages,
  }
  let upstream
  try {
    ensureSystemTrust()
    upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    console.error('[deepseek] stream request failed:', name, e instanceof Error ? e.message : String(e))
    yield { type: 'error', reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable' }
    return
  }
  if (!upstream.ok || !upstream.body) {
    yield { type: 'error', reason: 'upstream', status: upstream.status }
    return
  }
  const reader = upstream.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const rawLine = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 1)
        const line = rawLine.trim()
        if (!line.startsWith('data:')) continue
        const dataStr = line.slice(5).trim()
        if (!dataStr || dataStr === '[DONE]') continue
        try {
          const obj = JSON.parse(dataStr)
          const delta = obj?.choices?.[0]?.delta?.content
          if (typeof delta === 'string' && delta) yield { type: 'delta', text: delta }
        } catch {
          /* 忽略无法解析的分片行 */
        }
      }
    }
    yield { type: 'done' }
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    yield { type: 'error', reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable' }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* ignore */
    }
  }
}

/** 解析模型输出的 JSON 对象：容忍 ```json 代码块与前后多余文字；数组/空内容返回 null */
export function extractJsonObject(text) {
  if (typeof text !== 'string') return null
  let raw = text.trim()
  const fence = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fence) raw = fence[1].trim()
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    return null
  } catch {
    const start = raw.indexOf('{')
    const end = raw.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(raw.slice(start, end + 1))
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
      } catch {
        return null
      }
    }
    return null
  }
}

export const __test__ = {
  deepseekStatus,
  extractJsonObject,
}
