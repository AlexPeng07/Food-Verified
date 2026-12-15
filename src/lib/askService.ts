/**
 * /api/ask 客户端：检查 AI 答疑是否已配置、发起检索增强提问（可带一张包装图）。
 * 同源调用，密钥只在服务端；失败/超时/未配置时返回结构化原因，由页面降级到本机检索。
 */
import type { AskSource } from './ask'
import { postNdjson } from './ndjsonClient'

export interface AskStatus {
  configured: boolean
  provider: 'deepseek' | 'manual'
  model: string
}

export type AskResult =
  | { ok: true; mode: 'ai'; answer: string; sources: AskSource[]; used: number[]; model: string }
  | { ok: true; mode: 'no_result'; text: string; sources: [] }
  | { ok: false; reason: 'unconfigured' | 'offline' | 'failed' | 'timeout' | 'bad_citations' }

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return null
  try {
    return await res.json()
  } catch {
    return null
  }
}

export async function getAskStatus(): Promise<AskStatus> {
  try {
    const res = await fetch('/api/ask', { headers: { Accept: 'application/json' } })
    if (!res.ok) return { configured: false, provider: 'manual', model: '' }
    const data = (await readJson(res)) as { configured?: unknown; provider?: unknown; model?: unknown } | null
    if (!data || typeof data !== 'object') return { configured: false, provider: 'manual', model: '' }
    const configured = data.configured === true
    return {
      configured,
      provider: configured ? 'deepseek' : 'manual',
      model: typeof data.model === 'string' ? data.model : '',
    }
  } catch {
    return { configured: false, provider: 'manual', model: '' }
  }
}

export async function askAi(question: string, image?: string): Promise<AskResult> {
  const body: { question: string; image?: string } = { question }
  if (image) body.image = image
  let res: Response
  try {
    res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 504) return { ok: false, reason: 'timeout' }
  const data = (await readJson(res)) as Record<string, unknown> | null
  if (!res.ok || !data || typeof data !== 'object') return { ok: false, reason: 'failed' }
  if (data.ok !== true) return { ok: false, reason: 'failed' }
  if (data.mode === 'no_result') return { ok: true, mode: 'no_result', text: String(data.text ?? ''), sources: [] }
  if (data.mode === 'ai') {
    const answer = typeof data.answer === 'string' ? data.answer : ''
    const sources = Array.isArray(data.sources) ? (data.sources as AskSource[]) : []
    const used = Array.isArray(data.used) ? data.used.filter((n): n is number => typeof n === 'number') : []
    if (!answer || !sources.length) return { ok: false, reason: 'bad_citations' }
    return { ok: true, mode: 'ai', answer, sources, used, model: typeof data.model === 'string' ? data.model : '' }
  }
  return { ok: false, reason: 'failed' }
}

/** 流式提问：逐片返回累计回答文本，最终以服务端校验过的来源与引用覆盖 */
export async function askAiStream(
  question: string,
  image: string | undefined,
  onDelta?: (fullText: string) => void,
): Promise<AskResult> {
  const body: Record<string, unknown> = { question }
  if (image) body.image = image
  const out = await postNdjson('/api/ask', body, { onDelta, timeoutMs: 45_000 })
  if (!out.ok) return { ok: false, reason: out.reason }
  const d = out.payload
  if (d.mode === 'no_result') return { ok: true, mode: 'no_result', text: String(d.text ?? ''), sources: [] }
  if (d.mode === 'ai') {
    const answer = typeof d.answer === 'string' ? d.answer : ''
    const sources = Array.isArray(d.sources) ? (d.sources as AskSource[]) : []
    const used = Array.isArray(d.used) ? d.used.filter((n): n is number => typeof n === 'number') : []
    if (!answer || !sources.length) return { ok: false, reason: 'bad_citations' }
    return { ok: true, mode: 'ai', answer, sources, used, model: typeof d.model === 'string' ? d.model : '' }
  }
  return { ok: false, reason: 'failed' }
}
