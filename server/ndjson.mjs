/**
 * NDJSON 流式响应共用工具：/api/ask、/api/analyze、/api/interpret 与 /api/chat 同一协议。
 * 每行一个 JSON：{ type:'delta', text } 逐步输出正文；{ type:'done', payload } 给出最终校验结果。
 * 正文与结构化元数据之间用 @@META@@ 分隔，流式输出时只把分隔符之前的内容发给前端。
 */
export const STREAM_DELIM = '@@META@@'

export function writeNdjson(res, obj) {
  if (!res || res.writableEnded || res.destroyed) return false
  try {
    res.write(`${JSON.stringify(obj)}\n`)
    return true
  } catch {
    return false
  }
}

export function startNdjson(res) {
  if (!res || res.writableEnded) {
    return { send: () => false, end: () => undefined, closed: true }
  }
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
  return {
    send: (obj) => writeNdjson(res, obj),
    end: () => {
      if (!res.writableEnded) res.end()
    },
    closed: false,
  }
}

/** 增量拆分流式文本：delimiter 之前的内容逐片发给 onText，之后的内容作为 metaRaw 收集 */
export function createMetaSplitter(onText) {
  let pending = ''
  let metaFound = false
  let metaRaw = ''
  let text = ''
  return {
    feed(chunk) {
      if (!chunk) return
      if (metaFound) {
        metaRaw += chunk
        return
      }
      pending += chunk
      const idx = pending.indexOf(STREAM_DELIM)
      if (idx >= 0) {
        const before = pending.slice(0, idx)
        if (before) {
          text += before
          onText(before)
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
        text += out
        onText(out)
      }
    },
    finish() {
      if (pending) {
        if (!metaFound) {
          text += pending
          onText(pending)
        } else {
          metaRaw += pending
        }
        pending = ''
      }
      return { text: text.trim(), metaFound, metaRaw: metaRaw.trim() }
    },
  }
}
