/**
 * /api/interpret 客户端：商品逐条解读。
 * 同源调用，密钥只在服务端；先读本机缓存，再请求服务端（AI 或服务端本地回退），
 * 任何失败都回落到本机确定性解读，保证逐条结论区永远有内容。
 */
import type { ProductData } from './types'
import { buildInterpretPayload, interpretCacheKey, makeLocalResult, parseInterpretResult, type InterpretResult } from './interpret'
import { postNdjson } from './ndjsonClient'
import { readKV, writeKV } from './store'

const CACHE_TTL = 7 * 24 * 3600 * 1000

interface CacheBox {
  at: number
  result: InterpretResult
}

export function readCachedInterpret(product: ProductData): InterpretResult | null {
  const key = interpretCacheKey(product)
  const box = readKV<CacheBox | null>(key, null)
  if (!box || typeof box !== 'object' || typeof box.at !== 'number') return null
  if (Date.now() - box.at > CACHE_TTL) return null
  if (!box.result || !Array.isArray(box.result.items) || !box.result.items.length) return null
  return { ...box.result, cached: true }
}

function writeCachedInterpret(product: ProductData, result: InterpretResult): void {
  try {
    writeKV(interpretCacheKey(product), { at: Date.now(), result } satisfies CacheBox)
  } catch {
    /* 存储不可用时忽略 */
  }
}

export interface InterpretStatus {
  configured: boolean
  model?: string
}

export async function getInterpretStatus(): Promise<InterpretStatus> {
  try {
    const res = await fetch('/api/interpret', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) })
    if (!res.ok) return { configured: false }
    const type = res.headers.get('content-type') || ''
    if (!type.includes('application/json')) return { configured: false }
    const json = (await res.json()) as Record<string, unknown>
    return { configured: json.configured === true, ...(typeof json.model === 'string' ? { model: json.model } : {}) }
  } catch {
    return { configured: false }
  }
}

export async function requestInterpret(product: ProductData, opts: { refresh?: boolean } = {}): Promise<InterpretResult> {
  if (!opts.refresh) {
    const cached = readCachedInterpret(product)
    if (cached) return cached
  }
  let res: Response
  try {
    res = await fetch('/api/interpret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ product: buildInterpretPayload(product), refresh: opts.refresh === true }),
      signal: AbortSignal.timeout(16_000),
    })
  } catch {
    return makeLocalResult(product)
  }
  if (!res.ok) return makeLocalResult(product)
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return makeLocalResult(product)
  let json: Record<string, unknown> | null = null
  try {
    json = (await res.json()) as Record<string, unknown>
  } catch {
    return makeLocalResult(product)
  }
  if (!json || json.ok !== true) return makeLocalResult(product)
  const source = json.source === 'ai' ? 'ai' : 'local'
  const model = typeof json.model === 'string' ? json.model : undefined
  const parsed = parseInterpretResult(json.result, source, model, json.cached === true)
  if (!parsed) return makeLocalResult(product)
  // 服务端返回本地回退时，用本机生成的结果展示（内容一致，避免传输差异）
  if (source === 'local') return makeLocalResult(product)
  writeCachedInterpret(product, parsed)
  return parsed
}

/** 流式逐条解读：边生成边展示正文，完成后用校验过的结构化结果替换 */
export async function requestInterpretStream(
  product: ProductData,
  opts: { refresh?: boolean; onDelta?: (fullText: string) => void } = {},
): Promise<InterpretResult> {
  if (!opts.refresh) {
    const cached = readCachedInterpret(product)
    if (cached) return cached
  }
  const out = await postNdjson(
    '/api/interpret',
    { product: buildInterpretPayload(product), refresh: opts.refresh === true },
    { onDelta: opts.onDelta, timeoutMs: 20_000 },
  )
  if (!out.ok) return makeLocalResult(product)
  const d = out.payload
  const source = d.source === 'ai' ? 'ai' : 'local'
  const model = typeof d.model === 'string' ? d.model : undefined
  const parsed = parseInterpretResult(d.result, source, model, d.cached === true)
  if (!parsed || source === 'local') return makeLocalResult(product)
  writeCachedInterpret(product, parsed)
  return parsed
}
