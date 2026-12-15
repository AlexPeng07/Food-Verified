/**
 * 商品逐条解读（配料表与营养成分表）：
 * - buildInterpretPayload：把商品整理成发给 /api/interpret 的精简标签信息；
 * - localInterpret：本机确定性解读，首屏立刻有内容，离线/未配置 AI 时也永不为空；
 * - 服务端返回的 AI 解读与本机结构一致，前端按同一套卡片展示并缓存。
 */
import type { ProductData } from './types'
import { basisText } from './engine'

export interface InterpretItem {
  title: string
  text: string
  basis: string
}

export interface InterpretResult {
  overview: string
  items: InterpretItem[]
  source: 'ai' | 'local'
  model?: string
  cached?: boolean
  generatedAt: string
}

export interface InterpretPayload {
  name: string
  brand?: string
  category?: string
  spec?: string
  basis: { type: '100g' | '100ml' | 'serving'; servingSize?: number | null; servingUnit?: 'g' | 'ml' }
  ingredientsText: string
  nutrition: Record<string, number | null | undefined>
  claims: { text: string }[]
  allergens: string[]
  labelNotes?: string
}

const NUTRIENT_KEYS = ['energyKcal', 'protein', 'fat', 'saturatedFat', 'transFat', 'carb', 'sugar', 'fiber', 'sodium', 'cholesterol'] as const

const ALLERGEN_NAMES: Record<string, string> = {
  gluten: '含麸质谷物',
  milk: '乳',
  egg: '蛋',
  soy: '大豆',
  peanut: '花生',
  nut: '坚果',
  fish: '鱼',
  shellfish: '甲壳类或贝类',
  sesame: '芝麻',
}

const ALLERGEN_TERMS: [string, RegExp][] = [
  ['gluten', /小麦|大麦|黑麦|面粉|麸质|面包/],
  ['milk', /牛奶|生牛乳|乳粉|乳清|奶油|奶酪|乳制品|炼乳|酸奶/],
  ['egg', /鸡蛋|蛋清|蛋黄|全蛋|蛋粉/],
  ['soy', /大豆|黄豆|酱油|豆粕|豆浆/],
  ['peanut', /花生/],
  ['nut', /核桃|腰果|杏仁|榛子|开心果|坚果|碧根果|夏威夷果/],
  ['fish', /鱼露|鱼油|鱼肉|鳕鱼|金枪鱼/],
  ['shellfish', /虾|蟹|蛤|牡蛎|贝类/],
  ['sesame', /芝麻/],
]

function numOrUndef(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

export function buildInterpretPayload(product: ProductData): InterpretPayload {
  const nutrition: Record<string, number | undefined> = {}
  const src = product.nutrition as Record<string, number | null | undefined>
  for (const key of NUTRIENT_KEYS) {
    const v = numOrUndef(src[key])
    if (v !== undefined) nutrition[key] = v
  }
  return {
    name: product.name,
    ...(product.brand ? { brand: product.brand } : {}),
    ...(product.category ? { category: product.category } : {}),
    ...(product.spec ? { spec: product.spec } : {}),
    basis: {
      type: product.basis.type,
      servingSize: product.basis.servingSize ?? null,
      servingUnit: product.basis.servingUnit ?? 'g',
    },
    ingredientsText: product.ingredientsText ?? '',
    nutrition,
    claims: (product.claims ?? []).map((c) => ({ text: c.text })),
    allergens: product.allergens ?? [],
    ...(product.labelNotes ? { labelNotes: product.labelNotes } : {}),
  }
}

function hashString(str: string): string {
  let h = 5381
  for (let i = 0; i < str.length; i += 1) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return String(h >>> 0)
}

export function interpretCacheKey(product: ProductData): string {
  const payload = buildInterpretPayload(product)
  return `interpret:v1:${hashString(JSON.stringify(payload))}`
}

function nrvPct(value: number, ref: number): number {
  return Math.round((value / ref) * 100)
}

function splitIngredients(text: string): string[] {
  return String(text || '')
    .split(/[、,，;；\n]/)
    .map((s) => s.replace(/^配料[表]?[:：]?/, '').trim())
    .filter(Boolean)
    .slice(0, 40)
}

function truncate(s: string, max: number): string {
  const str = String(s || '').replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

function detectAllergens(product: ProductData): string[] {
  const out = new Set(product.allergens ?? [])
  const text = product.ingredientsText || ''
  for (const [id, re] of ALLERGEN_TERMS) {
    if (out.has(id)) continue
    if (re.test(text)) out.add(id)
  }
  return [...out].filter((id) => id in ALLERGEN_NAMES)
}

/** 本机确定性逐条解读（与服务端 localInterpret 保持同一套口径） */
export function localInterpret(product: ProductData): { overview: string; items: InterpretItem[] } {
  const name = product.name
  const basisLabel = `每 ${basisText(product)}`
  const n = product.nutrition as Record<string, number | null | undefined>
  const v = (key: string): number | undefined => numOrUndef(n[key])
  const ingredientsText = product.ingredientsText ?? ''
  const ingredients = splitIngredients(ingredientsText)
  const claims = (product.claims ?? []).map((c) => c.text).filter(Boolean)
  const items: InterpretItem[] = []

  if (ingredients.length) {
    items.push({
      title: `配料表（${ingredients.length} 种）`,
      text: `前三位是${ingredients.slice(0, 3).join('、')}；排在越前通常加入量越高。完整配料：${truncate(ingredients.join('、'), 110)}。`,
      basis: '标签配料表原文',
    })
  }

  const energy = v('energyKcal')
  const protein = v('protein')
  const fat = v('fat')
  const carb = v('carb')
  const macroBits: string[] = []
  if (energy !== undefined) macroBits.push(`能量 ${energy} kcal`)
  if (protein !== undefined) macroBits.push(`蛋白质 ${protein} g（NRV ${nrvPct(protein, 60)}%）`)
  if (fat !== undefined) macroBits.push(`脂肪 ${fat} g（NRV ${nrvPct(fat, 60)}%）`)
  if (carb !== undefined) macroBits.push(`碳水 ${carb} g（NRV ${nrvPct(carb, 300)}%）`)
  if (macroBits.length) {
    const fatBits: string[] = []
    const saturated = v('saturatedFat')
    const trans = v('transFat')
    if (saturated !== undefined) fatBits.push(`其中饱和脂肪 ${saturated} g`)
    if (trans !== undefined) fatBits.push(`反式脂肪 ${trans} g`)
    items.push({
      title: '能量与供能成分',
      text: `${basisLabel} 标示：${macroBits.join('，')}${fatBits.length ? `；${fatBits.join('，')}` : ''}。可以按实际吃到的份量折算。`,
      basis: '标签营养成分表',
    })
  }

  const sodium = v('sodium')
  const sugar = v('sugar')
  const fiber = v('fiber')
  const microBits: string[] = []
  if (sodium !== undefined) {
    const level = sodium <= 120 ? '，在每 100 g(mL) 120 mg 以内' : sodium <= 600 ? '，处于 120–600 mg 区间' : '，超过每 100 g(mL) 600 mg'
    microBits.push(`钠 ${sodium} mg（NRV ${nrvPct(sodium, 2000)}%）${level}`)
  }
  if (sugar !== undefined) {
    const note = sugar <= 0.5 ? '（接近 0）' : sugar <= 5 ? '（在 5 g 以内）' : ''
    microBits.push(`糖 ${sugar} g${note}`)
  }
  if (fiber !== undefined) microBits.push(`膳食纤维 ${fiber} g（NRV ${nrvPct(fiber, 25)}%）`)
  if (microBits.length) {
    const tips: string[] = []
    if (sugar !== undefined && sugar > 15) tips.push('可以结合每次食用份量一起看')
    if (sodium !== undefined && sodium > 600) tips.push('可以搭配清淡的饮品或配菜')
    items.push({
      title: '钠、糖与膳食纤维',
      text: `${basisLabel} 标示：${microBits.join('，')}。${tips.length ? `${tips.join('；')}。` : '按日常份量对照即可。'}`,
      basis: '标签营养成分表',
    })
  }

  const allergens = detectAllergens(product)
  if (allergens.length) {
    items.push({
      title: '致敏物质提示',
      text: `配料表出现与${allergens.map((a) => ALLERGEN_NAMES[a]).join('、')}相关的原料；对这类原料敏感时请先核对包装上的致敏提示与配料原文。`,
      basis: '配料表文本与致敏提示',
    })
  }

  if (claims.length) {
    items.push({
      title: '标签声称说明',
      text: `包装上标示了 ${claims.length} 条声称：${truncate(claims.join('、'), 70)}；逐条规则判定见本页上方结论，这里补充配料与营养表要点。`,
      basis: '标签声称原文',
    })
  }

  if (items.length < 3) {
    items.push({
      title: '配料与营养表对照',
      text: ingredientsText
        ? '先看排在前面的主要原料，再结合营养成分表按每份实际吃到的量对照阅读。'
        : '可以结合包装实物上的配料表与营养成分表逐项对照阅读。',
      basis: '标签信息',
    })
  }
  if (items.length < 3) {
    items.push({
      title: '按份量阅读标签',
      text: '营养成分表按标示基准给出数值，实际吃到的量可以按份量比例折算。',
      basis: '标签营养成分表',
    })
  }

  const finalItems = items.slice(0, 6)
  const overviewBits: string[] = []
  if (energy !== undefined) overviewBits.push(`能量 ${energy} kcal`)
  if (protein !== undefined) overviewBits.push(`蛋白质 ${protein} g`)
  if (sodium !== undefined) overviewBits.push(`钠 ${sodium} mg`)
  const overview = `${name}：${basisLabel}${overviewBits.length ? `约含${overviewBits.join('、')}` : '的标签要点'}，已整理 ${finalItems.length} 条逐条解读。`
  return { overview, items: finalItems }
}

export function makeLocalResult(product: ProductData): InterpretResult {
  return { ...localInterpret(product), source: 'local', generatedAt: new Date().toISOString() }
}

/** 解析服务端返回并校验结构（异常时返回 null，由调用方兜底） */
export function parseInterpretResult(value: unknown, source: 'ai' | 'local', model?: string, cached?: boolean): InterpretResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.overview !== 'string' || !v.overview.trim()) return null
  if (!Array.isArray(v.items) || v.items.length < 1) return null
  const items: InterpretItem[] = []
  for (const raw of v.items.slice(0, 8)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const it = raw as Record<string, unknown>
    if (typeof it.title !== 'string' || typeof it.text !== 'string') continue
    if (!it.title.trim() || !it.text.trim()) continue
    items.push({
      title: it.title.trim(),
      text: it.text.trim(),
      basis: typeof it.basis === 'string' && it.basis.trim() ? it.basis.trim() : '标签配料表与营养成分表',
    })
  }
  if (!items.length) return null
  return {
    overview: v.overview.trim(),
    items,
    source,
    ...(model ? { model } : {}),
    ...(cached ? { cached: true } : {}),
    generatedAt: new Date().toISOString(),
  }
}
