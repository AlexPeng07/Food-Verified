/**
 * 识别服务客户端（/api/vision）—— 把包装照片转录成字段草稿。
 * 模型只转录、不判定；密钥只在服务端，浏览器拿不到。
 * 未配置或调用失败时返回明确原因，页面退回手动录入，不阻断核验。
 */
import type { ImageSlot, ScanDraft } from './models'

export const NUTRIENT_KEYS = ['energyKcal', 'protein', 'fat', 'saturatedFat', 'transFat', 'carb', 'sugar', 'fiber', 'sodium', 'cholesterol'] as const
export type NutrientKey = (typeof NUTRIENT_KEYS)[number]

export const CONFIDENCE_KEYS = ['name', 'spec', 'category', 'basisType', 'ingredientsText', 'claims', 'nutrition'] as const
export type ConfidenceKey = (typeof CONFIDENCE_KEYS)[number]

export interface RecognizedClaim {
  text: string
  confidence: number | null
}

export interface RecognizedLabel {
  name: string | null
  spec: string | null
  category: string | null
  basisType: '100g' | '100ml' | 'serving' | null
  servingSize: number | null
  servingUnit: 'g' | 'ml' | null
  ingredientsText: string | null
  claims: RecognizedClaim[]
  nutrition: Partial<Record<NutrientKey, number | null>>
  confidence: Partial<Record<ConfidenceKey, number>>
  uncertain: string[]
}

export interface VisionServiceStatus {
  configured: boolean
  provider: string
}

export type VisionFailReason = 'unconfigured' | 'offline' | 'failed' | 'timeout' | 'too_large' | 'rate_limited'

export type VisionResult = { ok: true; data: RecognizedLabel } | { ok: false; reason: VisionFailReason }

function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim().replace(/\s+/g, ' ')
  if (!t) return null
  if (/^(null|undefined|none|n\/a|未知|看不清|无法辨认)$/i.test(t)) return null
  return t.slice(0, max)
}

function cleanNum(raw: unknown, max = 1_000_000): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 && raw <= max ? raw : null
  if (typeof raw === 'string') {
    const t = raw.trim()
    if (/^\d+(\.\d+)?$/.test(t)) {
      const n = Number(t)
      if (Number.isFinite(n) && n <= max) return n
    }
  }
  return null
}

function cleanConf(raw: unknown): number | null {
  const n = cleanNum(raw, 100)
  return n === null ? null : Math.round(Math.min(1, n) * 100) / 100
}

function cleanBasis(raw: unknown): RecognizedLabel['basisType'] {
  if (raw === '100g' || raw === '100ml' || raw === 'serving') return raw
  return null
}

/** 把模型返回的任意对象收成规整、可直接渲染的草稿结构；任何字段类型不对就置 null，不猜 */
export function normalizeRecognized(raw: unknown): RecognizedLabel {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const confRaw = obj.confidence && typeof obj.confidence === 'object' && !Array.isArray(obj.confidence) ? (obj.confidence as Record<string, unknown>) : {}
  const confidence: Partial<Record<ConfidenceKey, number>> = {}
  for (const k of CONFIDENCE_KEYS) {
    const c = cleanConf(confRaw[k])
    if (c !== null) confidence[k] = c
  }

  const nutritionRaw = obj.nutrition && typeof obj.nutrition === 'object' && !Array.isArray(obj.nutrition) ? (obj.nutrition as Record<string, unknown>) : {}
  const nutrition: Partial<Record<NutrientKey, number | null>> = {}
  for (const k of NUTRIENT_KEYS) nutrition[k] = cleanNum(nutritionRaw[k])

  const claimsRaw = Array.isArray(obj.claims) ? obj.claims : []
  const claims: RecognizedClaim[] = []
  const seen = new Set<string>()
  for (const item of claimsRaw) {
    const text = cleanText(typeof item === 'string' ? item : item && typeof item === 'object' ? (item as Record<string, unknown>).text : null, 60)
    if (!text || seen.has(text)) continue
    seen.add(text)
    const c = item && typeof item === 'object' ? cleanConf((item as Record<string, unknown>).confidence) : null
    claims.push({ text, confidence: c })
    if (claims.length >= 12) break
  }

  const uncertainRaw = Array.isArray(obj.uncertain) ? obj.uncertain : []
  const uncertain: string[] = []
  for (const item of uncertainRaw) {
    const t = cleanText(item, 60)
    if (t && !uncertain.includes(t)) uncertain.push(t)
    if (uncertain.length >= 8) break
  }

  const servingUnitRaw = obj.servingUnit
  const unit = typeof servingUnitRaw === 'string' ? servingUnitRaw.trim().toLowerCase() : ''
  return {
    name: cleanText(obj.name, 60),
    spec: cleanText(obj.spec, 40),
    category: cleanText(obj.category, 40),
    basisType: cleanBasis(obj.basisType),
    servingSize: cleanNum(obj.servingSize, 100_000),
    servingUnit: unit === 'g' || unit === 'ml' ? unit : null,
    ingredientsText: cleanText(obj.ingredientsText, 1000),
    claims,
    nutrition,
    confidence,
    uncertain,
  }
}

/**
 * 把识别结果填入草稿：只补空字段，不覆盖用户已经手填的内容；填入后仍必须由用户勾选确认。
 */
export function applyRecognizedToDraft(draft: ScanDraft, rec: RecognizedLabel): ScanDraft {
  const next: ScanDraft = {
    ...draft,
    basis: { ...draft.basis },
    nutrition: { ...draft.nutrition },
    claims: [...draft.claims],
    confirmed: false,
  }
  const conf: Record<string, number> = { ...(draft.recognition?.confidence ?? {}) }
  const filled: Record<string, boolean> = {}

  if (rec.name && !draft.name.trim()) {
    next.name = rec.name
    filled.name = true
  }
  if (rec.spec && !draft.spec.trim()) {
    next.spec = rec.spec
    filled.spec = true
  }
  if (rec.category && !draft.category.trim()) {
    next.category = rec.category
    filled.category = true
  }
  // 默认基准是 100g，可被识别结果修正；用户手动改过的基准不覆盖
  if (rec.basisType && draft.basis.type === '100g') {
    if (rec.basisType === 'serving') {
      next.basis = {
        type: 'serving',
        servingSize: rec.servingSize ?? draft.basis.servingSize ?? null,
        servingUnit: rec.servingUnit ?? draft.basis.servingUnit ?? 'g',
      }
    } else {
      next.basis = { type: rec.basisType }
    }
    filled.basisType = true
  }
  if (rec.ingredientsText && !draft.ingredientsText.trim()) {
    next.ingredientsText = rec.ingredientsText
    filled.ingredientsText = true
  }
  for (const key of NUTRIENT_KEYS) {
    const v = rec.nutrition[key]
    const cur = draft.nutrition[key]
    if (v !== null && v !== undefined && (cur === null || cur === undefined)) {
      next.nutrition[key] = v
      filled[`nut.${key}`] = true
    }
  }
  let addedClaims = false
  for (const c of rec.claims) {
    if (!next.claims.some((x) => x.text === c.text)) {
      next.claims.push({ text: c.text })
      addedClaims = true
    }
  }
  if (addedClaims) filled.claims = true

  for (const k of CONFIDENCE_KEYS) {
    const c = rec.confidence[k]
    if (c === undefined) continue
    if (k === 'nutrition') {
      for (const nutKey of NUTRIENT_KEYS) if (filled[`nut.${nutKey}`]) conf[`nut.${nutKey}`] = c
      if (Object.keys(filled).some((x) => x.startsWith('nut.'))) conf.nutrition = c
    } else if (filled[k]) {
      conf[k] = c
    }
  }

  next.recognition = { at: new Date().toISOString(), confidence: conf }
  next.updatedAt = new Date().toISOString()
  return next
}

/* ============ 网络调用 ============ */

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function getVisionStatus(): Promise<VisionServiceStatus> {
  try {
    const res = await fetchWithTimeout('/api/vision', { method: 'GET', headers: { Accept: 'application/json' } }, 4000)
    if (!res.ok) return { configured: false, provider: 'manual' }
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return { configured: false, provider: 'manual' }
    const data = (await res.json()) as { configured?: unknown; provider?: unknown }
    return {
      configured: data.configured === true,
      provider: typeof data.provider === 'string' ? data.provider : 'manual',
    }
  } catch {
    return { configured: false, provider: 'manual' }
  }
}

export async function recognizeLabel(images: { slot: ImageSlot; dataUrl: string }[]): Promise<VisionResult> {
  let res: Response
  try {
    res = await fetchWithTimeout(
      '/api/vision',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ images }),
      },
      50_000,
    )
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === 'AbortError'
    return { ok: false, reason: aborted ? 'timeout' : 'offline' }
  }
  if (res.status === 503) return { ok: false, reason: 'unconfigured' }
  if (res.status === 429) return { ok: false, reason: 'rate_limited' }
  if (res.status === 413) return { ok: false, reason: 'too_large' }
  if (!res.ok) return { ok: false, reason: 'failed' }
  try {
    const body = (await res.json()) as { ok?: unknown; data?: unknown }
    if (body.ok !== true) return { ok: false, reason: 'failed' }
    return { ok: true, data: normalizeRecognized(body.data) }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

export function confidenceLevel(c: number | null | undefined): 'high' | 'mid' | 'low' | null {
  if (c === null || c === undefined) return null
  if (c >= 0.9) return 'high'
  if (c >= 0.7) return 'mid'
  return 'low'
}
