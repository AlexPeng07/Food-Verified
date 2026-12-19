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

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  source?: 'ai' | 'local'
  used?: number[]
  sources?: ChatSource[]
  suggestions?: string[]
  actions?: { label: string; to: string }[]
  streaming?: boolean
}

export const CHAT_HISTORY_LIMIT = 20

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
  | { ok: false; reason: 'unconfigured' | 'offline' | 'timeout' | 'failed' | 'bad_shape' | 'aborted' }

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

/** 清洗本机保存的对话记录：字段异常时丢弃或收窄，避免旧数据/损坏数据导致面板崩溃 */
export function sanitizeChatMessages(raw: unknown, limit = CHAT_HISTORY_LIMIT): ChatMessage[] {
  if (!Array.isArray(raw)) return []
  const out: ChatMessage[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const x = item as Record<string, unknown>
    if (typeof x.id !== 'string' || (x.role !== 'user' && x.role !== 'assistant') || typeof x.text !== 'string') continue
    const sources = parseSources(x.sources)
    const used = Array.isArray(x.used)
      ? x.used.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0)
      : []
    const suggestions = Array.isArray(x.suggestions)
      ? x.suggestions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4)
      : []
    const actions: { label: string; to: string }[] = []
    if (Array.isArray(x.actions)) {
      for (const a of x.actions.slice(0, 3)) {
        if (!a || typeof a !== 'object') continue
        const label = typeof (a as { label?: unknown }).label === 'string' ? (a as { label: string }).label.trim() : ''
        const to = typeof (a as { to?: unknown }).to === 'string' ? (a as { to: string }).to.trim() : ''
        if (!label || !to.startsWith('/')) continue
        if (!actions.some((y) => y.to === to)) actions.push({ label, to })
      }
    }
    out.push({
      id: x.id,
      role: x.role,
      text: x.text,
      at: typeof x.at === 'number' && Number.isFinite(x.at) ? x.at : Date.now(),
      source: x.source === 'ai' || x.source === 'local' ? x.source : undefined,
      ...(used.length ? { used } : {}),
      ...(sources.length ? { sources } : {}),
      ...(suggestions.length ? { suggestions } : {}),
      ...(actions.length ? { actions } : {}),
      streaming: false,
    })
  }
  return out.slice(-Math.max(1, limit))
}

/** 把语音识别出的文本接到已有输入后面，自动补空格并限制在 500 字内 */
export function mergeVoiceTranscript(base: string, spoken: string): string {
  const b = base.trimEnd()
  const s = spoken.replace(/\s+/g, ' ').trim()
  if (!s) return base.slice(0, 500)
  if (!b) return s.slice(0, 500)
  const joiner = /[\s，。！？、,.!?]$/.test(b) ? '' : ' '
  return `${b}${joiner}${s}`.slice(0, 500)
}

/** 去掉 [S#] 引用标记，同时保留回答里的换行与短列表结构 */
export function stripChatCitations(text: string): string {
  return text
    .replace(/[ \t]*\[S\d+\]/g, '')
    .replace(/[ \t]*\[S?\d*$/, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function combineAbortSignals(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!external) return timeout
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  if (external.aborted || timeout.aborted) {
    ctrl.abort()
    return ctrl.signal
  }
  external.addEventListener('abort', abort, { once: true })
  timeout.addEventListener('abort', abort, { once: true })
  return ctrl.signal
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
  opts: { history?: ChatHistoryItem[]; context?: unknown; page?: string; role?: 'user' | 'merchant'; signal?: AbortSignal } = {},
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
      signal: combineAbortSignals(30_000, opts.signal),
    })
  } catch (e) {
    if (opts.signal?.aborted) return { ok: false, reason: 'aborted' }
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
    if (opts.signal?.aborted) return { ok: false, reason: 'aborted' }
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* ignore */
    }
  }
  if (!final) return { ok: false, reason: opts.signal?.aborted ? 'aborted' : 'bad_shape' }
  return { ok: true, data: final }
}
