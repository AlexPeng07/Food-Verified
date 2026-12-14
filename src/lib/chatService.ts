/**
 * /api/chat 客户端：小据悬浮助手自由对话。
 * 同源调用，密钥只在服务端；失败/超时/未配置返回结构化原因，由面板给出温和的本机提示。
 */
export interface ChatSource {
  id: string
  kind: string
  title: string
  snippet: string
  ref: string
  to?: string
}

export interface ChatHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatReplyData {
  reply: string
  used: number[]
  suggestions: string[]
  actions: { label: string; to: string }[]
  sources: ChatSource[]
  source: 'ai' | 'local'
  model?: string
}

export type ChatResult =
  | { ok: true; data: ChatReplyData }
  | { ok: false; reason: 'unconfigured' | 'offline' | 'timeout' | 'failed' | 'bad_shape' }

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return null
  try {
    return await res.json()
  } catch {
    return null
  }
}

function parseSources(value: unknown): ChatSource[] {
  if (!Array.isArray(value)) return []
  const out: ChatSource[] = []
  for (const raw of value.slice(0, 8)) {
    if (!raw || typeof raw !== 'object') continue
    const s = raw as Record<string, unknown>
    if (typeof s.id !== 'string' || typeof s.title !== 'string') continue
    const to = typeof s.to === 'string' && s.to.startsWith('/') ? s.to : undefined
    out.push({
      id: s.id,
      kind: typeof s.kind === 'string' ? s.kind : 'ref',
      title: s.title,
      snippet: typeof s.snippet === 'string' ? s.snippet : '',
      ref: typeof s.ref === 'string' ? s.ref : '',
      ...(to ? { to } : {}),
    })
  }
  return out
}

function parseChatData(value: unknown): ChatReplyData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.reply !== 'string' || !v.reply.trim()) return null
  const suggestions = Array.isArray(v.suggestions)
    ? v.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4)
    : []
  const actions: { label: string; to: string }[] = []
  if (Array.isArray(v.actions)) {
    for (const raw of v.actions.slice(0, 3)) {
      if (!raw || typeof raw !== 'object') continue
      const a = raw as Record<string, unknown>
      if (typeof a.label !== 'string' || typeof a.to !== 'string') continue
      if (!a.label.trim() || !a.to.startsWith('/')) continue
      actions.push({ label: a.label.trim(), to: a.to.trim() })
    }
  }
  const used = Array.isArray(v.used) ? v.used.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0) : []
  return {
    reply: v.reply.trim(),
    used,
    suggestions,
    actions,
    sources: parseSources(v.sources),
    source: v.source === 'ai' ? 'ai' : 'local',
    ...(typeof v.model === 'string' ? { model: v.model } : {}),
  }
}

export async function askMascot(
  message: string,
  opts: { history?: ChatHistoryItem[]; context?: unknown; page?: string; role?: 'user' | 'merchant' } = {},
): Promise<ChatResult> {
  let res: Response
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        message,
        history: opts.history ?? [],
        context: opts.context ?? null,
        page: opts.page ?? '/',
        role: opts.role ?? 'user',
      }),
      signal: AbortSignal.timeout(22_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 504) return { ok: false, reason: 'timeout' }
  const json = (await readJson(res)) as Record<string, unknown> | null
  if (!res.ok || !json || json.ok !== true) return { ok: false, reason: 'failed' }
  const data = parseChatData(json)
  if (!data) return { ok: false, reason: 'bad_shape' }
  return { ok: true, data }
}

/**
 * 流式提问：服务端以 NDJSON 逐行返回 { type:'delta', text } 与最终 { type:'done', payload }。
 * onDelta 收到累计原文（含 [S#] 引用，由界面负责清洗）；完成时用经过服务端校验的最终 payload 覆盖。
 */
export async function streamMascot(
  message: string,
  opts: { history?: ChatHistoryItem[]; context?: unknown; page?: string; role?: 'user' | 'merchant' } = {},
  onDelta?: (fullText: string) => void,
): Promise<ChatResult> {
  let res: Response
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({
        message,
        history: opts.history ?? [],
        context: opts.context ?? null,
        page: opts.page ?? '/',
        role: opts.role ?? 'user',
        stream: true,
      }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 504) return { ok: false, reason: 'timeout' }
  if (!res.ok || !res.body) return { ok: false, reason: 'failed' }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let acc = ''
  let final: ChatReplyData | null = null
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
          onDelta?.(acc)
        } else if (ev.type === 'done' && ev.payload && typeof ev.payload === 'object') {
          final = parseChatData(ev.payload)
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
  if (!final) return { ok: false, reason: 'bad_shape' }
  return { ok: true, data: final }
}
