/**
 * /api/analyze 客户端：请求 AI 个性化解读与追问回答。
 * 同源调用，密钥只在服务端；失败/超时/未配置时返回失败原因，由页面保留本机即时解读。
 */
import type { AnalyzeAction, AnalyzeInsight, AnalyzePayload, AnalyzeResult } from './analysis'
import { postNdjson } from './ndjsonClient'

export type AnalyzeResponse =
  | { ok: true; source: 'ai' | 'local'; result: AnalyzeResult }
  | { ok: false; reason: 'unconfigured' | 'timeout' | 'offline' | 'failed' | 'bad_shape' }

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return null
  try {
    return await res.json()
  } catch {
    return null
  }
}

function parseResult(value: unknown): AnalyzeResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.headline !== 'string' || !v.headline.trim()) return null
  if (typeof v.summary !== 'string' || !v.summary.trim()) return null
  if (!Array.isArray(v.insights) || !Array.isArray(v.actions)) return null
  const insights: AnalyzeInsight[] = []
  for (const item of v.insights) {
    if (!item || typeof item !== 'object') continue
    const it = item as Record<string, unknown>
    if (typeof it.title !== 'string' || typeof it.text !== 'string') continue
    if (!it.title.trim() || !it.text.trim()) continue
    insights.push({ title: it.title.trim(), text: it.text.trim() })
  }
  const actions: AnalyzeAction[] = []
  for (const item of v.actions) {
    if (!item || typeof item !== 'object') continue
    const a = item as Record<string, unknown>
    if (typeof a.label !== 'string' || typeof a.to !== 'string') continue
    if (!a.label.trim() || !a.to.startsWith('/')) continue
    actions.push({ label: a.label.trim(), to: a.to.trim() })
  }
  if (!insights.length) return null
  const result: AnalyzeResult = {
    headline: v.headline.trim(),
    summary: v.summary.trim(),
    insights,
    actions,
  }
  if (typeof v.answer === 'string' && v.answer.trim()) result.answer = v.answer.trim()
  return result
}

export async function requestAnalysis(payload: AnalyzePayload, opts: { refresh?: boolean } = {}): Promise<AnalyzeResponse> {
  let res: Response
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, refresh: opts.refresh === true }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 504) return { ok: false, reason: 'timeout' }
  const data = (await readJson(res)) as Record<string, unknown> | null
  if (!res.ok || !data || data.ok !== true) return { ok: false, reason: 'failed' }
  const result = parseResult(data.analysis)
  if (!result) return { ok: false, reason: 'bad_shape' }
  return { ok: true, source: data.source === 'ai' ? 'ai' : 'local', result }
}

/** 流式分析：先边生成边展示正文，完成后用服务端校验过的结构化结果替换 */
export async function requestAnalysisStream(
  payload: AnalyzePayload,
  opts: { refresh?: boolean; onDelta?: (fullText: string) => void } = {},
): Promise<AnalyzeResponse> {
  const out = await postNdjson('/api/analyze', { ...payload, refresh: opts.refresh === true }, { onDelta: opts.onDelta, timeoutMs: 22_000 })
  if (!out.ok) return { ok: false, reason: out.reason }
  const data = out.payload
  const result = parseResult(data.analysis)
  if (!result) return { ok: false, reason: 'bad_shape' }
  return { ok: true, source: data.source === 'ai' ? 'ai' : 'local', result }
}
