/**
 * 条码客户端：同源调用 /api/barcode（本地档案 + Open Food Facts 单条）。
 * 只负责“这是谁”的查询，不生成判定；失败返回结构化原因，页面保留手动路径。
 */
import type { ProductData } from './types'

export type BarcodeLookup =
  | { ok: true; found: true; via: 'local' | 'off'; product: ProductData; image?: string }
  | { ok: true; found: false }
  | { ok: false; reason: 'bad_code' | 'rate_limited' | 'offline' | 'timeout' | 'upstream' | 'failed' }

export const BARCODE_RE = /^\d{8,14}$/

export function isValidBarcode(input: string): boolean {
  return BARCODE_RE.test(input.trim())
}

/**
 * 从扫码结果或手动输入里解析商家公示码参数 d：
 * 支持完整链接 https://.../m?d=...、站内路径 /m?d=...，以及单独粘贴的 d=...。
 */
export function extractMerchantCode(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  let candidate = raw
  if (!/^https?:\/\//i.test(candidate) && /(^|\/)m\?/i.test(candidate)) {
    candidate = candidate.startsWith('/') ? `https://local${candidate}` : `https://local/${candidate}`
  }
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const url = new URL(candidate)
      if (url.pathname === '/m' || url.pathname.endsWith('/m')) {
        const d = url.searchParams.get('d')?.trim()
        return d && d.length >= 2 ? d : null
      }
    } catch {
      return null
    }
    return null
  }
  const m = raw.match(/^(?:d=|\?d=|&d=)(.+)$/)
  if (m) {
    const value = m[1].split('&')[0]?.trim() ?? ''
    if (!value) return null
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return null
}

/** 浏览器是否提供原生条码识别（BarcodeDetector，Chrome/Edge/Android 等） */
export function detectBarcodeSupport(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window
}

export async function lookupBarcode(code: string): Promise<BarcodeLookup> {
  const clean = code.trim()
  if (!BARCODE_RE.test(clean)) return { ok: false, reason: 'bad_code' }
  let res: Response
  try {
    res = await fetch(`/api/barcode?code=${encodeURIComponent(clean)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    return { ok: false, reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'offline' }
  }
  if (res.status === 400) return { ok: false, reason: 'bad_code' }
  if (res.status === 429) return { ok: false, reason: 'rate_limited' }
  if (res.status === 502 || res.status === 504) return { ok: false, reason: 'upstream' }
  const type = res.headers.get('content-type') || ''
  if (!res.ok || !type.includes('application/json')) return { ok: false, reason: 'failed' }
  let data: unknown
  try {
    data = await res.json()
  } catch {
    return { ok: false, reason: 'failed' }
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'failed' }
  const d = data as Record<string, unknown>
  if (d.ok !== true) {
    if (d.error === 'rate_limited') return { ok: false, reason: 'rate_limited' }
    if (d.error === 'upstream') return { ok: false, reason: 'upstream' }
    if (d.error === 'bad_code') return { ok: false, reason: 'bad_code' }
    return { ok: false, reason: 'failed' }
  }
  if (d.found !== true) return { ok: true, found: false }
  const product = d.product as ProductData | undefined
  if (!product || typeof product !== 'object' || typeof product.id !== 'string' || typeof product.name !== 'string') {
    return { ok: false, reason: 'failed' }
  }
  return {
    ok: true,
    found: true,
    via: d.via === 'local' ? 'local' : 'off',
    product,
    image: typeof d.image === 'string' && d.image ? d.image : undefined,
  }
}
