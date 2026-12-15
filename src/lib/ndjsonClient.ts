/**
 * 客户端 NDJSON 流式请求共用工具：
 * 请求体附 stream:true，服务端逐行返回 { type:'delta', text } 与最终 { type:'done', payload }。
 * 统一处理 503/504/网络失败与逐行解析；调用方只关心增量回调与最终 payload。
 */
export type StreamFailReason = 'unconfigured' | 'timeout' | 'offline' | 'failed'

export type NdjsonOutcome = { ok: true; payload: Record<string, unknown> } | { ok: false; reason: StreamFailReason }

export async function postNdjson(
  url: string,
  body: Record<string, unknown>,
  opts: { onDelta?: (fullText: string) => void; timeoutMs?: number } = {},
): Promise<NdjsonOutcome> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ ...body, stream: true }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 504) return { ok: false, reason: 'timeout' }
  if (!res.ok || !res.body) return { ok: false, reason: 'failed' }
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/x-ndjson')) return { ok: false, reason: 'failed' }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let acc = ''
  let payload: Record<string, unknown> | null = null
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (!line) continue
        let ev: Record<string, unknown>
        try {
          ev = JSON.parse(line) as Record<string, unknown>
        } catch {
          continue
        }
        if (ev.type === 'delta' && typeof ev.text === 'string') {
          acc += ev.text
          opts.onDelta?.(acc)
        } else if (ev.type === 'done' && ev.payload && typeof ev.payload === 'object' && !Array.isArray(ev.payload)) {
          payload = ev.payload as Record<string, unknown>
        }
      }
    }
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* ignore */
    }
  }
  if (!payload) return { ok: false, reason: 'failed' }
  if (payload.ok !== true) return { ok: false, reason: 'failed' }
  return { ok: true, payload }
}
