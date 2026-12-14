/**
 * 公示载荷编解码 —— docs/product/12-plan-audit-and-schedule.md §三
 * JSON（短键）→ fflate deflate → base64url → /m?d=<payload>
 * 载荷里不放结论：扫码端用同一套规则重新判定。
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { demoProductById } from './seed'
import { KCAL_TO_KJ, extractAddedObject } from './engine'
import type { Basis, Nutrition, ProductClaim, ProductData } from './types'

export interface PayloadV1 {
  v: 1
  n: string
  s?: string
  c?: string
  b?: string
  i?: string
  u?: Record<string, number>
  r: string
  k?: string[]
  a?: number
  t: number
  q?: { q: string; a: string }[]
  h?: string
}

const CLAIM_ID_BY_ALIAS: Record<string, string> = {
  '0添加': 'no_added',
  不添加: 'no_added',
  零添加: 'no_added',
  未添加: 'no_added',
  无添加: 'no_added',
  '0蔗糖': 'sucrose.free',
  无蔗糖: 'sucrose.free',
  零蔗糖: 'sucrose.free',
  不添加蔗糖: 'sucrose.free',
  无糖: 'sugar.free',
  '0糖': 'sugar.free',
  零糖: 'sugar.free',
  不含糖: 'sugar.free',
  低糖: 'sugar.low',
  少糖: 'sugar.low',
  无钠: 'sodium.free',
  无盐: 'sodium.free',
  '0钠': 'sodium.free',
  极低钠: 'sodium.verylow',
  极少钠: 'sodium.verylow',
  低钠: 'sodium.low',
  低盐: 'sodium.low',
  少盐: 'sodium.low',
  无脂肪: 'fat.free',
  '0脂肪': 'fat.free',
  零脂肪: 'fat.free',
  不含脂肪: 'fat.free',
  低脂: 'fat.low',
  低脂肪: 'fat.low',
  少油: 'fat.low',
  脱脂: 'fat.nonfat',
  无饱和脂肪: 'satfat.free',
  '0饱和脂肪': 'satfat.free',
  低饱和脂肪: 'satfat.low',
  无反式脂肪: 'transfat.free',
  '0反式脂肪': 'transfat.free',
  不含反式脂肪酸: 'transfat.free',
  无胆固醇: 'cholesterol.free',
  '0胆固醇': 'cholesterol.free',
  低胆固醇: 'cholesterol.low',
  高蛋白: 'protein.high',
  富含蛋白: 'protein.high',
  高纤维: 'fiber.high',
  高膳食纤维: 'fiber.high',
  富含膳食纤维: 'fiber.high',
  无能量: 'energy.free',
  '0卡': 'energy.free',
  零卡: 'energy.free',
  非油炸: 'nonfried',
}

function normalize(text: string): string {
  return text
    .replace(/[\s\u3000]/g, '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Oo〇]/g, '0')
}

function claimKey(claim: ProductClaim, ruleId?: string): string {
  const norm = normalize(claim.text)
  const isAdded = ruleId === 'no_added' || /不添加|0添加|零添加|未添加|无添加/.test(norm)
  if (isAdded) {
    // “0 添加 X”必须带上 X：扫码端要靠它做配料冲突核对，否则结论不同源
    const objectText = extractAddedObject(claim.text)
    return objectText ? `no_added:${objectText}` : 'no_added'
  }
  if (ruleId) return ruleId
  const sorted = Object.keys(CLAIM_ID_BY_ALIAS).sort((a, b) => b.length - a.length)
  for (const alias of sorted) {
    if (norm.includes(alias)) return CLAIM_ID_BY_ALIAS[alias]
  }
  return `custom:${claim.text}`
}

export function shortHash(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6)
}

function canonical(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort()
  return JSON.stringify(keys.map((k) => [k, obj[k]]))
}

export function basisToString(basis: Basis): string {
  const t = String(basis.type ?? '').toLowerCase()
  if (t === 'serving' || t === 'per_serving' || t === '份') {
    const size = basis.servingSize
    const unit = String(basis.servingUnit ?? 'g').toLowerCase() === 'ml' ? 'ml' : 'g'
    return size ? `${size}${unit}` : 'serving'
  }
  return t === '100ml' ? '100ml' : '100g'
}

export function basisFromString(r: string): Basis {
  if (r === '100g' || r === '100ml') return { type: r }
  const m = r.match(/^([\d.]+)(g|ml)$/)
  if (m) return { type: 'serving', servingSize: Number(m[1]), servingUnit: m[2] as 'g' | 'ml' }
  return { type: 'serving', servingSize: null, servingUnit: 'g' }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
  const bin = atob(b64 + pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

const ALLERGEN_ORDER = ['gluten', 'crustacean', 'fish', 'egg', 'peanut', 'soy', 'milk', 'nut']

export interface EncodeInput {
  name: string
  spec?: string
  category?: string
  shopName?: string
  ingredientsText: string
  nutrition: Nutrition
  basis: Basis
  claims: ProductClaim[]
  allergenIds: string[]
  faq?: { q: string; a: string }[]
  date?: Date
}

export interface EncodeResult {
  payload: PayloadV1
  d: string
  length: number
  trimmed: string[]
  withinA5: boolean
  within5cm: boolean
}

export function encodePayload(input: EncodeInput): EncodeResult {
  const trimmed: string[] = []
  const u: Record<string, number> = {}
  const n = input.nutrition
  const put = (k: string, v: number | null | undefined) => {
    if (v === null || v === undefined || Number.isNaN(v)) return
    u[k] = Number(Number(v).toFixed(1))
  }
  if (n.energyKcal !== null && n.energyKcal !== undefined) put('e', Number((n.energyKcal * KCAL_TO_KJ).toFixed(1)))
  put('p', n.protein)
  put('f', n.fat)
  put('sa', n.saturatedFat)
  put('tr', n.transFat)
  put('cb', n.carb)
  put('sg', n.sugar)
  put('na', n.sodium)
  put('fb', n.fiber)
  put('ch', n.cholesterol)

  let mask = 0
  for (const id of input.allergenIds) {
    const bit = ALLERGEN_ORDER.indexOf(id)
    if (bit >= 0) mask |= 1 << bit
  }

  const d = input.date ?? new Date()
  const t = Number(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`)

  const payload: PayloadV1 = {
    v: 1,
    n: input.name.slice(0, 24),
    s: input.spec,
    c: input.category,
    b: input.shopName,
    i: input.ingredientsText.slice(0, 120),
    u,
    r: basisToString(input.basis),
    k: input.claims.map((c) => claimKey(c, c.id)),
    a: mask,
    t,
  }
  if (input.faq?.length) payload.q = input.faq.slice(0, 3).map((f) => ({ q: f.q.slice(0, 40), a: f.a.slice(0, 40) }))

  const build = (p: PayloadV1) => {
    const body = { ...p }
    delete body.h
    p.h = shortHash(canonical(body as Record<string, unknown>))
    const json = JSON.stringify(p)
    const packed = deflateSync(strToU8(json), { level: 9 })
    return toBase64Url(packed)
  }

  let encoded = build(payload)
  const LIMIT_A5 = 1200
  const LIMIT_5CM = 800

  if (encoded.length > LIMIT_A5) {
    if (payload.q) {
      delete payload.q
      trimmed.push('商家问答')
      encoded = build(payload)
    }
  }
  if (encoded.length > LIMIT_A5) {
    if (payload.b) {
      delete payload.b
      trimmed.push('店名')
      encoded = build(payload)
    }
  }
  if (encoded.length > LIMIT_A5) {
    payload.n = payload.n.slice(0, 12)
    trimmed.push('名称截断到 12 字')
    encoded = build(payload)
  }
  if (encoded.length > LIMIT_A5) {
    if (payload.i && payload.i.length > 60) {
      payload.i = payload.i.slice(0, 60)
      trimmed.push('配料截断到 60 字')
      encoded = build(payload)
    }
  }
  if (encoded.length > LIMIT_A5) {
    if (payload.k && payload.k.length > 3) {
      payload.k = payload.k.slice(0, 3)
      trimmed.push('声称只留前 3 条')
      encoded = build(payload)
    }
  }
  if (encoded.length > LIMIT_A5) {
    if (payload.i) {
      delete payload.i
      trimmed.push('配料未随码提供')
      encoded = build(payload)
    }
  }

  return {
    payload,
    d: encoded,
    length: encoded.length,
    trimmed,
    withinA5: encoded.length <= LIMIT_A5,
    within5cm: encoded.length <= LIMIT_5CM,
  }
}

export interface DecodeResult {
  ok: boolean
  reason?: 'alias-missing' | 'broken' | 'version' | 'hash'
  product?: ProductData
  faq?: { q: string; a: string }[]
  alias?: string
  hashOk?: boolean
  payload?: PayloadV1
}

const DEMO_ALIASES: Record<string, string> = {
  'demo-1': 'demo-soda-0sugar',
  'demo-2': 'demo-cracker-low-sodium',
  'demo-3': 'demo-sauce-lowsalt',
  'demo-4': 'demo-candy-sugarfree',
  'demo-5': 'demo-milk-highprotein',
}

export function decodePayload(d: string): DecodeResult {
  if (!d) return { ok: false, reason: 'alias-missing' }
  const alias = DEMO_ALIASES[d]
  if (alias) {
    const p = demoProductById.get(alias)
    if (!p) return { ok: false, reason: 'alias-missing' }
    return {
      ok: true,
      product: { ...p, source: 'merchant', reviewed: false, generatedAt: '示例码（合成数据）', version: 1 },
      alias: d,
      hashOk: true,
    }
  }
  try {
    const bytes = fromBase64Url(d)
    const json = strFromU8(inflateSync(bytes))
    const payload = JSON.parse(json) as PayloadV1
    if (payload.v !== 1) return { ok: false, reason: 'version' }
    const body = { ...payload }
    delete body.h
    const expected = shortHash(canonical(body as Record<string, unknown>))
    const hashOk = !payload.h || payload.h === expected
    const basis = basisFromString(payload.r)
    const u = payload.u ?? {}
    const nutrition: Nutrition = {
      energyKcal: u.e !== undefined ? Number((u.e / KCAL_TO_KJ).toFixed(2)) : null,
      protein: u.p ?? null,
      fat: u.f ?? null,
      saturatedFat: u.sa ?? null,
      transFat: u.tr ?? null,
      carb: u.cb ?? null,
      sugar: u.sg ?? null,
      sodium: u.na ?? null,
      fiber: u.fb ?? null,
      cholesterol: u.ch ?? null,
    }
    const claims: ProductClaim[] = (payload.k ?? []).map((k) => {
      if (k.startsWith('custom:')) return { text: k.slice(7) }
      if (k === 'no_added' || k.startsWith('no_added:')) {
        const objectText = k.slice('no_added'.length + (k.includes(':') ? 1 : 0))
        return { id: 'no_added', text: objectText ? `0 添加${objectText}` : '0 添加' }
      }
      return { id: k, text: CLAIM_TEXT[k] ?? k }
    })
    const allergenIds = ALLERGEN_ORDER.filter((_, i) => ((payload.a ?? 0) >> i) & 1)
    const product: ProductData = {
      id: `payload-${shortHash(d)}`,
      name: payload.n || '未命名商品',
      spec: payload.s,
      category: payload.c,
      basis,
      nutrition,
      ingredientsText: payload.i ?? '',
      claims,
      allergens: allergenIds,
      source: 'merchant',
      reviewed: false,
      shopName: payload.b,
      generatedAt: String(payload.t),
      version: 1,
      payloadHashOk: hashOk,
    }
    return { ok: true, product, faq: payload.q, hashOk, payload }
  } catch {
    return { ok: false, reason: 'broken' }
  }
}

const CLAIM_TEXT: Record<string, string> = {
  'sugar.free': '无糖',
  'sugar.low': '低糖',
  'sodium.free': '无钠',
  'sodium.verylow': '极低钠',
  'sodium.low': '低钠',
  'fat.free': '无脂肪',
  'fat.low': '低脂',
  'fat.nonfat': '脱脂',
  'satfat.free': '无饱和脂肪',
  'satfat.low': '低饱和脂肪',
  'transfat.free': '无反式脂肪',
  'cholesterol.free': '无胆固醇',
  'cholesterol.low': '低胆固醇',
  'protein.high': '高蛋白',
  'fiber.high': '高膳食纤维',
  'energy.free': '无能量',
  'sucrose.free': '0 蔗糖',
  no_added: '0 添加',
  nonfried: '非油炸',
}

export { CLAIM_ID_BY_ALIAS }
