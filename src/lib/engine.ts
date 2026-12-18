/**
 * 规则引擎 —— 纯函数、无 IO、只在浏览器里跑一份。
 * 判定全部由确定性规则完成：归一化 → 声称绑定 → 逐条判定 → 交叉检查 → 四态输出。
 * 依据：docs/product/07-data-model-and-rules.md、docs/research/13-data-sources-verified.md §8。
 * 规则库状态见 claims.json 的 status：active 表示已逐条对照标准原文核对；仍有 draft 时界面标注“规则核对中”。
 */
import {
  additives,
  allergenClasses,
  claimById,
  claims,
  claimsUpdatedAt,
  clauseById,
  ingredientByName,
  JUDGE_DATE,
  OFFICIAL_CHANNELS,
  RULE_VERSION,
  standardByCode,
  standardsUpdatedAt,
} from './seed'
import type {
  Additive,
  AllergenHit,
  Citation,
  ClaimEvaluation,
  ClaimRule,
  IngredientNode,
  LayerResult,
  Outcome,
  ProductData,
  ProductEvaluation,
} from './types'

/* ============ 文本工具 ============ */

export function normalizeClaimText(input: string): string {
  return input
    .replace(/[\s\u3000]/g, '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Oo〇]/g, '0')
    .replace(/％/g, '%')
    .toLowerCase()
}

const ADDED_RE = /(不添加|0添加|零添加|未添加|无添加|不使用|0使用)/

/** 种子 aliases 之外的补充写法（07 §5.3 变体表要求覆盖） */
const SUPPLEMENT_ALIASES: Record<string, string[]> = {
  'sucrose.free': ['不含蔗糖'],
  'sugar.free': ['没有糖'],
  'sodium.free': ['不含钠', '不含盐'],
  'fat.free': ['没有脂肪'],
}

export function matchClaimRule(text: string): ClaimRule | null {
  const norm = normalizeClaimText(text)
  if (ADDED_RE.test(norm)) return claimById.get('no_added') ?? null
  let best: { rule: ClaimRule; len: number } | null = null
  for (const rule of claims) {
    const aliases = [...rule.aliases, ...(SUPPLEMENT_ALIASES[rule.id] ?? [])]
    for (const alias of aliases) {
      const a = normalizeClaimText(alias)
      if (a && norm.includes(a) && (!best || a.length > best.len)) {
        best = { rule, len: a.length }
      }
    }
  }
  return best ? best.rule : null
}

/** “0 添加 X”里的 X */
export function extractAddedObject(text: string): string {
  const norm = normalizeClaimText(text)
  const m = norm.match(/(?:不添加|0添加|零添加|未添加|无添加|不使用|0使用)(.+)$/)
  return m ? m[1] : ''
}

/* ============ 配料解析与致敏映射 ============ */

const SUCROSE_TERMS = ['白砂糖', '蔗糖', '冰糖', '甘蔗糖浆', '红糖', '黑糖', '绵白糖']
const OTHER_SUGAR_TERMS = ['果葡糖浆', '葡萄糖浆', '麦芽糖浆', '淀粉糖浆', '结晶果糖', '果糖', '葡萄糖', '蜂蜜']
const SUGAR_ALCOHOL_TERMS = ['麦芽糖醇', '赤藓糖醇', '山梨糖醇', '木糖醇', '乳糖醇', '异麦芽酮糖醇']
const HYDROGENATED_TERMS = ['氢化植物油', '部分氢化', '氢化油', '人造奶油', '起酥油', '代可可脂']

const ADDITIVE_OBJECT_MAP: Record<string, string[]> = {
  防腐剂: ['防腐剂'],
  甜味剂: ['甜味剂'],
  着色剂: ['着色剂'],
  色素: ['着色剂'],
  香精: ['食用香精', '香精'],
  香料: ['食用香精', '香精'],
  增稠剂: ['增稠剂'],
  抗氧化剂: ['抗氧化剂'],
  乳化剂: ['乳化剂'],
  漂白剂: ['漂白剂'],
  护色剂: ['护色剂'],
  膨松剂: ['膨松剂'],
  水分保持剂: ['水分保持剂'],
  酸度调节剂: ['酸度调节剂'],
  稳定剂: ['稳定剂', '稳定剂和凝固剂', '稳定和凝固剂'],
  凝固剂: ['凝固剂', '稳定剂和凝固剂'],
  抗结剂: ['抗结剂'],
  被膜剂: ['被膜剂'],
  增味剂: ['增味剂'],
}

/** 添加剂词条的多种写法：主名、括号内别名、“及其X盐”的主成分（仅公开可展示词条） */
const ADDITIVE_TERMS: { term: string; additive: Additive }[] = (() => {
  const out: { term: string; additive: Additive }[] = []
  for (const a of additives) {
    if (a.displayable === false || a.needsReview || a.status === 'draft') continue
    const terms = new Set<string>()
    /* 只剥离末尾的别名括号（如“焦糖色(普通法)”），保留 L(+)-酒石酸 这类名称里的化学记号 */
    const mainMatch = a.name.match(/^(.+?)[（(][^()（）]*[）)]\s*$/)
    const main = (mainMatch ? mainMatch[1] : a.name).trim()
    if (main.length >= 2) terms.add(main)
    /* 同一词条可能用逗号并列多个名称（如“L(+)-酒石酸,dl-酒石酸”“山梨糖醇,山梨糖醇液”），逐个拆成可匹配名称 */
    for (const rawPart of main.split(/[,，、]/)) {
      const part = rawPart.replace(/^(又名|包括)/, '').trim()
      if (part.length >= 2) terms.add(part)
      /* 标签里常见 β/B 混写（如 B-胡萝卜素），补一个等价写法 */
      if (part.includes('β-')) terms.add(part.replace(/β-/g, 'B-'))
      const base = part.replace(/及其.*$/, '').trim()
      if (base.length >= 2) terms.add(base)
    }
    const inner = a.name.match(/[（(](.*)[)）]/)
    if (inner) {
      for (const raw of inner[1].split(/[,，、]/)) {
        const clean = raw.replace(/^(又名|包括)/, '').trim()
        if (clean.length >= 2) terms.add(clean)
      }
    }
    for (const term of terms) out.push({ term, additive: a })
  }
  return out.sort((x, y) => y.term.length - x.term.length)
})()

/** 名称里自带逗号的添加剂（如“单,双甘油脂肪酸酯”）在切分时保护起来，避免被误切成两段 */
const COMMA_PROTECTED_TERMS: string[] = (() => {
  const set = new Set<string>()
  for (const a of additives) {
    if (a.displayable === false || a.needsReview || a.status === 'draft') continue
    if (/[,，]/.test(a.name)) set.add(a.name)
  }
  return [...set].sort((x, y) => y.length - x.length)
})()

function protectCommas(text: string): string {
  let out = text
  for (const term of COMMA_PROTECTED_TERMS) {
    if (!out.includes(term)) continue
    const safe = term.replace(/,/g, '\u0001').replace(/，/g, '\u0002')
    out = out.split(term).join(safe)
  }
  return out
}

function restoreCommas(text: string): string {
  return text.replace(/\u0001/g, ',').replace(/\u0002/g, '，')
}

export function findAdditiveInText(text: string): Additive | undefined {
  for (const t of ADDITIVE_TERMS) {
    if (text.includes(t.term)) return t.additive
  }
  return undefined
}

const OPEN_BRACKETS = '（(【['
const CLOSE_BRACKETS = '）)】]'
const SEPARATOR_CHARS = '、,，;；/／。'
/** 标签里用于统领子项的分组名：拆开后每个子项独立成节点 */
const ADDITIVE_GROUP_RE =
  /^(食品添加剂|复配.{0,20}|营养强化剂|乳化剂|增稠剂|着色剂|防腐剂|甜味剂|酸度调节剂|稳定剂|凝固剂|膨松剂|抗氧化剂|水分保持剂|被膜剂|抗结剂|消泡剂|护色剂|漂白剂|增味剂)$/

function splitTopLevel(text: string): string[] {
  const src = protectCommas(text || '')
  const parts: string[] = []
  let buf = ''
  let depth = 0
  for (const ch of src) {
    if (OPEN_BRACKETS.includes(ch)) depth += 1
    else if (CLOSE_BRACKETS.includes(ch)) depth = Math.max(0, depth - 1)
    const isSeparator = depth === 0 && SEPARATOR_CHARS.includes(ch)
    if (isSeparator) {
      if (buf.trim()) parts.push(restoreCommas(buf.trim()))
      buf = ''
    } else {
      buf += ch
    }
  }
  if (buf.trim()) parts.push(restoreCommas(buf.trim()))
  return parts.map((s) => s.replace(/^[\s、,，;；。]+|[\s、,，;；。]+$/g, '').trim()).filter(Boolean)
}

function wrapperGroup(raw: string): { base: string; inner: string } | null {
  const m = raw.match(/^(.+?)[（(【[](.+)[）)】\]]$/)
  if (!m) return null
  const base = m[1].replace(/\s+/g, '').trim()
  const inner = m[2].trim()
  if (!inner || !ADDITIVE_GROUP_RE.test(base)) return null
  return { base, inner }
}

function baseIngredientName(raw: string): string {
  const m = raw.match(/^(.+?)[（(【[](.+)[）)】\]]$/)
  if (m && m[1].trim().length >= 2) return m[1].trim()
  return raw.replace(/[。.\s]+$/g, '').trim() || raw
}

/**
 * 配料解析：
 * - 顶层按顿号/逗号/分号/斜杠/句号切分，括号整体保留；
 * - “食品添加剂（…）”“复配…（…）”等分组标签会展开为逐个添加剂节点，各自带功能类别；
 * - 其他配料里的括号（如“植物油（棕榈油、大豆油）”）继续保持父节点归并，只对主名称做匹配，避免把括号里的“柠檬酸”误判成父配料。
 */
/** 标签转录偶有漏写右括号：按句号切段后补齐未闭合括号，避免后面的内容被误当成括号内子项 */
function balanceBrackets(text: string): string {
  let depth = 0
  for (const ch of text) {
    if (OPEN_BRACKETS.includes(ch)) depth += 1
    else if (CLOSE_BRACKETS.includes(ch)) depth = Math.max(0, depth - 1)
  }
  return depth > 0 ? `${text}${'）'.repeat(depth)}` : text
}

export function parseIngredients(text: string): IngredientNode[] {
  const src = (text || '').trim()
  if (!src) return []
  const out: IngredientNode[] = []
  const append = (parts: string[], group?: string, depth = 0) => {
    if (depth > 4) return
    for (const raw of parts) {
      /* 标签里的“面饼: 小麦粉”“调味粉包: 白砂糖”等前缀是子配料分组名，拆出真正配料，避免被当成未收录词 */
      const colon = raw.match(/^([^:：（）()]{1,12})[:：]\s*(.+)$/)
      const display = colon && colon[2].trim().length >= 1 ? colon[2].trim() : raw
      if (!display) continue
      const wrapper = wrapperGroup(display)
      if (wrapper) {
        append(splitTopLevel(wrapper.inner), group ?? wrapper.base, depth + 1)
        continue
      }
      const name = baseIngredientName(display)
      const additive = findAdditiveInText(name)
      const ingredient = ingredientByName.get(name) ?? ingredientByName.get(display)
      /* 个别标签漏写右括号会把普通配料卷进“食品添加剂(…)”里：只给真正识别为添加剂/添加剂类配料的节点保留分组 */
      const effectiveGroup = group && (additive || (ingredient && ingredient.category === '食品添加剂')) ? group : undefined
      out.push({
        index: out.length,
        raw: display,
        name,
        kind: additive ? 'additive' : ingredient ? 'ingredient' : 'unknown',
        additive,
        ingredient,
        allergenHits: detectAllergens(raw),
        ...(effectiveGroup ? { group: effectiveGroup } : {}),
      })
    }
  }
  const roots: string[] = []
  for (const sentence of src.split('。')) {
    const balanced = balanceBrackets(sentence.trim())
    if (!balanced) continue
    for (const part of splitTopLevel(balanced)) {
      const cleaned = part.replace(/^(配料表?|配料)\s*[:：]\s*/, '').replace(/^[；;、,，\s]+/, '')
      if (cleaned) roots.push(cleaned)
    }
  }
  append(roots)
  return out
}

export function detectAllergens(text: string): AllergenHit[] {
  const src = text || ''
  if (!src) return []
  const hits: AllergenHit[] = []
  for (const cls of allergenClasses) {
    const candidates: { term: string; confidence: 'high' | 'check'; note?: string }[] = [
      ...cls.examples.map((t) => ({ term: t, confidence: 'high' as const })),
      ...cls.hidden.map((h) => ({ term: h.term, confidence: h.confidence, note: h.note })),
    ].sort((a, b) => b.term.length - a.term.length)
    for (const c of candidates) {
      const pos = src.indexOf(c.term)
      if (pos >= 0) {
        hits.push({
          classId: cls.id,
          className: cls.name,
          term: c.term,
          confidence: c.confidence,
          note: c.note,
          position: pos,
        })
        break
      }
    }
  }
  return hits
}

/* ============ 营养与基准 ============ */

export const NUTRIENT_LABEL: Record<string, string> = {
  energy: '能量',
  protein: '蛋白质',
  fat: '脂肪',
  saturatedFat: '饱和脂肪',
  transFat: '反式脂肪',
  carb: '碳水化合物',
  sugar: '糖',
  sodium: '钠',
  fiber: '膳食纤维',
  cholesterol: '胆固醇',
  sucrose: '蔗糖',
}

export const NUTRIENT_UNIT: Record<string, string> = {
  energy: 'kJ',
  protein: 'g',
  fat: 'g',
  saturatedFat: 'g',
  transFat: 'g',
  carb: 'g',
  sugar: 'g',
  sodium: 'mg',
  fiber: 'g',
  cholesterol: 'mg',
  sucrose: 'g',
}

export const NRV: Record<string, number | null> = {
  energy: 8400,
  protein: 60,
  fat: 60,
  saturatedFat: 20,
  carb: 300,
  fiber: 25,
  sodium: 2000,
  sugar: null,
  transFat: null,
  cholesterol: null,
  sucrose: null,
}

export const KCAL_TO_KJ = 4.184

export function basisType(product: ProductData): '100g' | '100ml' | 'serving' {
  const t = String(product.basis.type ?? '').toLowerCase()
  if (t === '100ml' || t === '100毫升') return '100ml'
  if (t === 'serving' || t === 'per_serving' || t === '份') return 'serving'
  return '100g'
}

export function isLiquid(product: ProductData): boolean {
  const t = basisType(product)
  if (t === '100ml') return true
  if (t === 'serving') return String(product.basis.servingUnit ?? 'g').toLowerCase() === 'ml'
  return false
}

export function basisText(product: ProductData): string {
  const t = basisType(product)
  if (t === '100g') return '100 g'
  if (t === '100ml') return '100 mL'
  const size = product.basis.servingSize
  const unit = String(product.basis.servingUnit ?? 'g').toLowerCase() === 'ml' ? 'mL' : 'g'
  return size ? `每份 ${size} ${unit}` : '每份'
}

export function per100Text(product: ProductData): string {
  return isLiquid(product) ? '100 mL' : '100 g'
}

/** 净含量：优先取档案字段，否则从规格里解析（如“500 mL”“1 kg”） */
export function netContentOf(product: ProductData): { value: number; unit: 'g' | 'ml' } | null {
  if (product.basis.netContent) return { value: product.basis.netContent, unit: product.basis.netUnit === 'ml' ? 'ml' : 'g' }
  const m = (product.spec ?? '').match(/(\d+(?:\.\d+)?)\s*(mL|ml|毫升|L|l|升|g|kg|克|千克)/)
  if (!m) return null
  const raw = Number(m[1])
  const u = m[2].toLowerCase()
  if (u === 'l' || u === '升') return { value: raw * 1000, unit: 'ml' }
  if (u === 'kg' || u === '千克') return { value: raw * 1000, unit: 'g' }
  return { value: raw, unit: u === 'ml' || u === '毫升' ? 'ml' : 'g' }
}

/** 取原始标示值（未换算） */
export function rawNutrient(product: ProductData, key: string): number | null {
  const n = product.nutrition as Record<string, number | null | undefined>
  const v = key === 'energy' ? (n.energyKcal ?? n.energy) : n[key]
  if (v === undefined || v === null || Number.isNaN(v)) return null
  if (key === 'energy') return v * KCAL_TO_KJ
  return v
}

/** 归一化到每 100 g / 100 mL；按份标示且缺份量时返回 null */
export function per100Nutrient(product: ProductData, key: string): number | null {
  const raw = rawNutrient(product, key)
  if (raw === null) return null
  if (basisType(product) !== 'serving') return raw
  const size = product.basis.servingSize
  if (!size || size <= 0) return null
  return (raw / size) * 100
}

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '未标示'
  const rounded = Number(v.toFixed(digits))
  return String(rounded)
}

export function valueText(product: ProductData, key: string, per100 = true): string {
  const v = per100 ? per100Nutrient(product, key) : rawNutrient(product, key)
  if (v === null) return '未标示'
  const digits = key === 'sodium' || key === 'cholesterol' || key === 'energy' ? 0 : 1
  return `${fmtNum(v, digits)} ${NUTRIENT_UNIT[key]}/${per100 ? per100Text(product) : basisText(product)}`
}

/* ============ 条款引用 ============ */

const CLAUSE_ALIAS: Record<string, string> = {
  '附录C 表C.1': 'C.1',
  '附录C 表C.2': 'C.2',
  '附录C 表C.3': 'C.3',
}

function findClause(standardCode: string, clause: string) {
  for (const c of clauseById.values()) {
    if (c.standard === standardCode && c.clause === clause) return c
  }
  const alias = CLAUSE_ALIAS[clause]
  if (alias) {
    for (const c of clauseById.values()) {
      if (c.standard === standardCode && c.clause.includes(alias)) return c
    }
  }
  return undefined
}

export function buildCitation(code: string, clause: string, sub?: string): Citation {
  const std = standardByCode.get(code)
  const cl = findClause(code, clause)
  const source = std?.source ?? '国家卫生健康委'
  return {
    standardCode: code,
    standardName: std?.name ?? '',
    clause,
    sub,
    text: cl?.text,
    status: std?.status === 'published_not_effective' ? 'published_not_effective' : 'current',
    effectiveFrom: cl?.effectiveFrom ?? std?.effective ?? '',
    source,
    sourceUrl: OFFICIAL_CHANNELS[source] ?? OFFICIAL_CHANNELS['食品安全国家标准数据检索平台'],
    localFile: std?.localFile ?? null,
    verifiedAt: standardsUpdatedAt,
  }
}

function citationsFor(rule: ClaimRule, version: 'current' | 'next'): Citation[] {
  const list = rule.standards.filter((s) =>
    version === 'current' ? s.code.endsWith('2011') || s.code.endsWith('2024') : s.code.endsWith('2025'),
  )
  const fallback = list.length ? list : rule.standards
  return dedupeCitations(fallback.map((s) => buildCitation(s.code, s.clause, s.sub)))
}

export function dedupeCitations(list: Citation[]): Citation[] {
  const seen = new Set<string>()
  return list.filter((c) => {
    const k = `${c.standardCode}|${c.clause}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function dedupeNotes(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))]
}

/* ============ 数值规则 ============ */

const LIQUID_THRESHOLD: Record<string, number> = {
  'solid_3_liquid_1.5': 1.5,
  'solid_0.75_liquid': 0.75,
  solid_10_liquid: 10,
  solid_6_liquid: 6,
  solid_3_liquid: 3,
}

function thresholdFor(rule: ClaimRule, liquid: boolean): number | null {
  if (!rule.condition) return null
  const basis = rule.condition.basis
  if (basis === 'dairy_only') return liquid ? 0.5 : 1.5
  if (basis === '100g_or_100mL') return rule.condition.value
  if (basis in LIQUID_THRESHOLD) return liquid ? LIQUID_THRESHOLD[basis] : rule.condition.value
  return rule.condition.value
}

function conditionText(rule: ClaimRule, liquid: boolean): string {
  if (!rule.condition) return ''
  const t = thresholdFor(rule, liquid)
  const unit = rule.condition.unit.split('/')[0]
  const per = liquid ? '100 mL' : '100 g'
  return `${rule.condition.op}${t} ${unit}/${per}`
}

function compare(op: '<=' | '>=', value: number, threshold: number): boolean {
  return op === '<=' ? value <= threshold : value >= threshold
}

interface NumericCtx {
  product: ProductData
  liquid: boolean
}

function evaluateNumeric(rule: ClaimRule, ctx: NumericCtx): LayerResult {
  const { product, liquid } = ctx
  const key = rule.nutrient ?? ''
  const label = NUTRIENT_LABEL[key] ?? key
  const threshold = thresholdFor(rule, liquid)
  const condText = conditionText(rule, liquid)
  const value = per100Nutrient(product, key)
  const citations = citationsFor(rule, 'current')

  if (rule.condition?.basis === 'dairy_only' && !isDairy(product)) {
    return {
      status: 'insufficient_evidence',
      sentence: `无法判断。“脱脂”仅适用于乳品类，这件商品属于${product.category ?? '其他品类'}。可以改用“无或不含脂肪”这类声称核对。`,
      reason: `“脱脂”仅指乳品类（液体乳/酸奶 ≤0.5 g/100 g，乳粉 ≤1.5 g/100 g）`,
      citations,
      conditionText: condText,
    }
  }

  if (value === null) {
    const basisMissing = basisType(product) === 'serving' && !product.basis.servingSize
    const missing = basisMissing ? ['每份的量', `${label}标示值`] : [`${label}标示值`]
    return {
      status: 'insufficient_evidence',
      sentence: `无法判断。${basisMissing ? '按份标示但缺每份的量，无法折算到每 100 g(mL)' : `${label}未标示`}。可以补充${missing.join('与')}后再核验。`,
      reason: basisMissing ? '按份标示但缺每份的量，无法折算到每 100 g(mL)' : `${label}未标示`,
      missing,
      citations,
      conditionText: condText,
    }
  }

  const op = rule.condition!.op
  const passes = compare(op, value, threshold!)
  const shown = valueText(product, key)
  const digits = key === 'sodium' || key === 'cholesterol' || key === 'energy' ? 0 : 1

  if (!passes) {
    return {
      status: 'not_meets',
      sentence: `『${rule.label}』与标签信息冲突：${label}标示 ${fmtNum(value, digits)} ${NUTRIENT_UNIT[key]}/${per100Text(product)}，${op === '<=' ? '高于' : '低于'}条件 ${condText}。`,
      reason: `${label}标示 ${fmtNum(value, digits)} ${NUTRIENT_UNIT[key]}/${per100Text(product)}，${op === '<=' ? '高于' : '低于'}条件 ${condText}`,
      citations,
      conditionText: condText,
    }
  }

  // 附加条件
  const extra = checkExtraConditions(rule, ctx)
  if (extra) {
    return {
      ...extra,
      citations,
      conditionText: condText,
    }
  }

  return {
    status: 'meets',
    sentence: `按标签标示值，满足『${rule.label}』的条件（${condText}，标示 ${shown}）。`,
    reason: `${label}标示 ${shown}，满足 ${condText}`,
    citations,
    conditionText: condText,
  }
}

function isDairy(product: ProductData): boolean {
  const c = (product.category ?? '').trim()
  if (!c) return false
  if (/饮料|饮品|豆奶|椰奶|奶油|奶茶|奶糖|奶片|奶昔|雪糕|冰淇淋/.test(c)) return false
  return /乳|奶/.test(c)
}

function satFatEnergyShare(product: ProductData): number | null {
  const sat = per100Nutrient(product, 'saturatedFat')
  const energyKj = per100Nutrient(product, 'energy')
  if (sat === null || energyKj === null || energyKj <= 0) return null
  return ((sat * 37) / energyKj) * 100
}

function fatEnergyShare(product: ProductData): number | null {
  const fat = per100Nutrient(product, 'fat')
  const energyKj = per100Nutrient(product, 'energy')
  if (fat === null || energyKj === null || energyKj <= 0) return null
  return ((fat * 37) / energyKj) * 100
}

function checkExtraConditions(rule: ClaimRule, ctx: NumericCtx): Omit<LayerResult, 'citations' | 'conditionText'> | null {
  const { product, liquid } = ctx
  const lowSatThreshold = liquid ? 0.75 : 1.5

  if (rule.id === 'satfat.low') {
    const share = satFatEnergyShare(product)
    if (share === null) {
      return {
        status: 'needs_check',
        sentence: `数值满足条件，但饱和脂肪供能比无法计算（缺能量或饱和脂肪标示），建议核对。`,
        reason: '饱和脂肪供能比无法计算（缺能量或饱和脂肪标示）',
        missing: ['能量标示值'],
      }
    }
    if (share > 10) {
      return {
        status: 'not_meets',
        sentence: `『${rule.label}』与标签信息冲突：饱和脂肪供能比约 ${share.toFixed(1)}%，超过 ≤10% 的限制性条件。`,
        reason: `饱和脂肪供能比约 ${share.toFixed(1)}%，超过 ≤10% 的限制性条件`,
      }
    }
  }

  if (rule.id === 'satfat.free') {
    const trans = per100Nutrient(product, 'transFat')
    if (trans === null) {
      return {
        status: 'needs_check',
        sentence: `数值满足条件，但反式脂肪未标示，标准按饱和脂肪与反式脂肪之和计算，建议核对。`,
        reason: '反式脂肪未标示，标准按饱和脂肪与反式脂肪之和计算',
        missing: ['反式脂肪标示值'],
      }
    }
  }

  if (rule.id === 'cholesterol.free' || rule.id === 'cholesterol.low') {
    const sat = per100Nutrient(product, 'saturatedFat')
    if (sat === null) {
      return {
        status: 'needs_check',
        sentence: `数值满足条件，但标准要求同时符合低饱和脂肪，饱和脂肪未标示，建议核对。`,
        reason: '标准要求同时符合低饱和脂肪，饱和脂肪未标示',
        missing: ['饱和脂肪标示值'],
      }
    }
    if (sat > lowSatThreshold) {
      return {
        status: 'not_meets',
        sentence: `『${rule.label}』与标签信息冲突：胆固醇符合条件，但饱和脂肪 ${fmtNum(sat)} g/${per100Text(product)} 未同时满足低饱和脂肪（≤${lowSatThreshold} g/${per100Text(product)}）。`,
        reason: `饱和脂肪 ${fmtNum(sat)} g/${per100Text(product)} 未同时满足低饱和脂肪（≤${lowSatThreshold} g/${per100Text(product)}）`,
      }
    }
  }

  if (rule.id === 'energy.free') {
    const share = fatEnergyShare(product)
    if (share === null) {
      return {
        status: 'needs_check',
        sentence: `数值满足条件，但脂肪供能比无法计算（缺脂肪或能量标示），建议核对。`,
        reason: '脂肪供能比无法计算（缺脂肪或能量标示）',
        missing: ['脂肪标示值'],
      }
    }
    if (share > 50) {
      return {
        status: 'not_meets',
        sentence: `『${rule.label}』与标签信息冲突：脂肪供能比约 ${share.toFixed(0)}%，超过 ≤50% 的限制性条件。`,
        reason: `脂肪供能比约 ${share.toFixed(0)}%，超过 ≤50% 的限制性条件`,
      }
    }
  }

  return null
}

/* ============ 配料类声称 ============ */

function hasAny(text: string, terms: string[]): string | null {
  for (const t of terms) {
    if (text.includes(t)) return t
  }
  return null
}

function evaluateSucroseFree(rule: ClaimRule, product: ProductData, claimText: string): { current: LayerResult; next: LayerResult; notes: string[] } {
  const notes: string[] = []
  const ing = product.ingredientsText || ''
  const cur = citationsFor(rule, 'current')
  const nxt = citationsFor(rule, 'next')
  const norm = normalizeClaimText(claimText)
  const textHasAdded = ADDED_RE.test(norm)

  if (!ing.trim()) {
    const base: Omit<LayerResult, 'citations'> = {
      status: 'insufficient_evidence',
      sentence: '无法判断。配料表未提供，无法核对是否含蔗糖类配料。可以补充配料表后再核验。',
      reason: '配料表未提供',
      missing: ['配料表'],
    }
    return { current: { ...base, citations: cur }, next: { ...base, citations: nxt }, notes }
  }

  const sucroseTerm = hasAny(ing, SUCROSE_TERMS)
  const otherSugar = hasAny(ing, OTHER_SUGAR_TERMS)
  const labeled = per100Nutrient(product, 'sucrose')

  // 现行 GB 7718—2011 4.1.4.2
  let current: LayerResult
  if (labeled === 0 && !sucroseTerm) {
    current = {
      status: 'meets',
      sentence: `按标签标示值，满足『${rule.label}』的条件（标示蔗糖 0 g/${per100Text(product)}，配料中无蔗糖类配料）。`,
      reason: `标示蔗糖 0 g/${per100Text(product)}，配料中无蔗糖类配料`,
      citations: cur,
    }
  } else if (sucroseTerm) {
    current = {
      status: 'needs_check',
      sentence: `『${claimText}』按现行标准未直接禁止，但配料含“${sucroseTerm}”且未标示蔗糖含量，依 4.1.4.2 需定量标示，建议核对。`,
      reason: `配料含“${sucroseTerm}”且未标示蔗糖含量，依 GB 7718—2011 4.1.4.2 需定量标示`,
      citations: cur,
    }
  } else if (otherSugar) {
    current = {
      status: 'insufficient_evidence',
      sentence: `无法判断。配料含“${otherSugar}”，它不等于蔗糖，无法据此判断蔗糖含量。可以补充蔗糖含量标示后再核验。`,
      reason: `配料含“${otherSugar}”，果葡糖浆、果糖、葡萄糖不等于蔗糖`,
      missing: ['蔗糖含量标示'],
      citations: cur,
    }
    notes.push('果葡糖浆、果糖、葡萄糖不等于蔗糖，不能仅凭它们判“0 蔗糖”不满足。')
  } else {
    current = {
      status: 'needs_check',
      sentence: `『${claimText}』按现行标准未直接禁止，但未标示蔗糖含量，依 4.1.4.2 需定量标示，建议核对。`,
      reason: '未标示蔗糖含量，依 GB 7718—2011 4.1.4.2 需定量标示',
      citations: cur,
    }
  }

  // 新标 GB 7718—2025 4.4.2.1 / 4.4.2.2
  let next: LayerResult
  if (textHasAdded) {
    next = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：按 GB 7718—2025 4.4.2.2，“不添加/不使用”及其同义语为禁用表述（2027-03-16 起实施）。`,
      reason: '“不添加/不使用”及其同义语为禁用表述',
      citations: dedupeCitations([...nxt, buildCitation('GB 7718—2025', '4.4.2.2')]),
    }
  } else if (sucroseTerm) {
    next = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：配料含“${sucroseTerm}”，按 GB 7718—2025 4.4.2.1，使用“无/不含”时相应配料含量应为 0。`,
      reason: `配料含“${sucroseTerm}”，使用“无/不含”时相应配料含量应为 0`,
      citations: nxt,
    }
  } else if (labeled === 0) {
    next = {
      status: 'meets',
      sentence: `按标签标示值，满足『${rule.label}』的条件（标示蔗糖 0 g/${per100Text(product)}，配料中无蔗糖类配料）。`,
      reason: `标示蔗糖 0 g/${per100Text(product)}，配料中无蔗糖类配料`,
      citations: nxt,
    }
  } else if (otherSugar) {
    next = {
      status: 'insufficient_evidence',
      sentence: `无法判断。配料含“${otherSugar}”，它不等于蔗糖，无法据此判断蔗糖含量。可以补充蔗糖含量标示后再核验。`,
      reason: `配料含“${otherSugar}”，果葡糖浆、果糖、葡萄糖不等于蔗糖`,
      missing: ['蔗糖含量标示'],
      citations: nxt,
    }
  } else {
    next = {
      status: 'insufficient_evidence',
      sentence: '无法判断。配料中未见蔗糖类配料，但未标示蔗糖含量。可以补充蔗糖含量标示后再核验。',
      reason: '未标示蔗糖含量',
      missing: ['蔗糖含量标示'],
      citations: nxt,
    }
  }

  return { current, next, notes }
}

function findAdditiveConflict(ing: string, objectText: string): { term: string; isAdditive: boolean } | null {
  if (!objectText) return null
  const groups = ADDITIVE_OBJECT_MAP[objectText]
  if (groups) {
    for (const t of ADDITIVE_TERMS) {
      if (t.additive.functions.some((f) => groups.includes(f)) && ing.includes(t.term)) {
        return { term: t.term, isAdditive: true }
      }
    }
    if (objectText === '香精' || objectText === '香料') {
      return ing.includes('食用香精') ? { term: '食用香精', isAdditive: true } : null
    }
    return null
  }
  if (objectText.includes('蔗糖')) {
    const t = hasAny(ing, SUCROSE_TERMS)
    return t ? { term: t, isAdditive: false } : null
  }
  if (objectText.includes('糖')) {
    const t = hasAny(ing, [...SUCROSE_TERMS, ...OTHER_SUGAR_TERMS])
    return t ? { term: t, isAdditive: false } : null
  }
  if (objectText.includes('盐')) return ing.includes('食用盐') ? { term: '食用盐', isAdditive: false } : null
  if (objectText.includes('油') || objectText.includes('脂肪')) {
    const t = hasAny(ing, ['植物油', '棕榈油', '大豆油', '菜籽油', '氢化植物油', '花生油', '葵花籽油'])
    return t ? { term: t, isAdditive: false } : null
  }
  return null
}

function evaluateNoAdded(rule: ClaimRule, product: ProductData, claimText: string): { current: LayerResult; next: LayerResult; notes: string[] } {
  const notes: string[] = []
  const ing = product.ingredientsText || ''
  const cur = citationsFor(rule, 'current')
  const nxt = citationsFor(rule, 'next')
  const objectText = extractAddedObject(claimText)

  if (!ing.trim()) {
    const base: Omit<LayerResult, 'citations'> = {
      status: 'insufficient_evidence',
      sentence: '无法判断。配料表未提供，无法核对是否添加。可以补充配料表后再核验。',
      reason: '配料表未提供',
      missing: ['配料表'],
    }
    return { current: { ...base, citations: cur }, next: { ...base, citations: nxt }, notes }
  }

  const conflict = findAdditiveConflict(ing, objectText)
  let current: LayerResult
  let next: LayerResult

  if (conflict && conflict.isAdditive) {
    // 添加剂类：配料里确实有该类添加剂，与“不添加”表述直接冲突
    current = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：配料表含“${conflict.term}”，与“不添加${objectText}”的表述不一致。`,
      reason: `配料表含“${conflict.term}”，与“不添加${objectText}”的表述不一致`,
      citations: cur,
    }
    next = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：配料表含“${conflict.term}”；按 GB 7718—2025 4.4.2.2，“不添加/不使用”及其同义语为禁用表述（2027-03-16 起实施）。`,
      reason: `配料表含“${conflict.term}”；“不添加/不使用”为禁用表述`,
      citations: dedupeCitations([...nxt, buildCitation('GB 7718—2025', '4.4.2.2')]),
    }
    notes.push('这是措辞与定量标示问题，按配料强调规则核对。')
  } else if (conflict) {
    // 配料类（糖、盐、油）：现行版未直接禁止，但属特别强调，需定量标示
    current = {
      status: 'needs_check',
      sentence: `『${claimText}』按现行标准未直接禁止，但配料含“${conflict.term}”且未定量标示，依 GB 7718—2011 4.1.4.2 需标示所强调配料在成品中的含量，建议核对。`,
      reason: `配料含“${conflict.term}”且未定量标示，依 4.1.4.2 需标示所强调配料在成品中的含量`,
      citations: cur,
    }
    next = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：配料含“${conflict.term}”；按 GB 7718—2025 4.4.2.2，“不添加/不使用”及其同义语为禁用表述（2027-03-16 起实施）。`,
      reason: `配料含“${conflict.term}”；“不添加/不使用”为禁用表述`,
      citations: [...nxt, buildCitation('GB 7718—2025', '4.4.2.2')],
    }
    notes.push('这是措辞与定量标示问题。')
  } else {
    current = {
      status: 'needs_check',
      sentence: `『${claimText}』按现行标准未直接禁止，但属特别强调，需按 GB 7718—2011 4.1.4.2 定量标示并可验证，建议核对。`,
      reason: '现行版未直接禁用，但属特别强调，需按 4.1.4.2 定量标示',
      citations: cur,
    }
    next = {
      status: 'not_meets',
      sentence: `『${claimText}』与标签信息冲突：按 GB 7718—2025 4.4.2.2，“不添加/不使用”及其同义语为禁用表述（2027-03-16 起实施）。`,
      reason: '“不添加/不使用”及其同义语为禁用表述',
      citations: dedupeCitations([...nxt, buildCitation('GB 7718—2025', '4.4.2.2')]),
    }
  }

  return { current, next, notes }
}

function evaluateNonFried(rule: ClaimRule): { current: LayerResult; next: LayerResult; notes: string[] } {
  const cur = citationsFor(rule, 'current')
  const nxt = citationsFor(rule, 'next')
  const base: Omit<LayerResult, 'citations'> = {
    status: 'insufficient_evidence',
    sentence: '无法判断。“非油炸”不属于 GB 28050 含量声称体系，标签无法证明工艺。可以核对厂家工艺说明或改看配料表中的油脂。',
    reason: '“非油炸”不属于 GB 28050 含量声称体系，标签无法证明工艺',
    missing: ['工艺说明'],
  }
  return { current: { ...base, citations: cur }, next: { ...base, citations: nxt }, notes: ['固定输出证据不足：该表述属于工艺描述，需要核对工艺事实。'] }
}

/* ============ 主入口 ============ */

export function evaluateClaim(product: ProductData, claimText: string, ruleId?: string): ClaimEvaluation {
  const rule = (ruleId && claimById.get(ruleId)) || matchClaimRule(claimText)
  const liquid = isLiquid(product)

  if (!rule) {
    const empty: LayerResult = {
      status: 'insufficient_evidence',
      sentence: `无法判断。“${claimText}”不在已收录规则内。可以换一句标准里有明确条件的表述，或直接核对包装原文。`,
      reason: '该表述不在已收录规则内',
      missing: ['对应的标准条件'],
      citations: [],
    }
    return {
      claimText,
      ruleId: null,
      label: claimText,
      current: empty,
      next: empty,
      notes: ['未收录的表述一律不判对错。'],
      extraConditions: [],
    }
  }

  if (rule.id === 'sucrose.free') {
    const r = evaluateSucroseFree(rule, product, claimText)
    return {
      claimText,
      ruleId: rule.id,
      label: rule.label,
      current: r.current,
      next: r.next,
      notes: dedupeNotes([...r.notes, rule.note]),
      extraConditions: rule.extraConditions,
    }
  }

  if (rule.id === 'no_added') {
    const r = evaluateNoAdded(rule, product, claimText)
    return {
      claimText,
      ruleId: rule.id,
      label: rule.label,
      current: r.current,
      next: r.next,
      notes: dedupeNotes([...r.notes, rule.note]),
      extraConditions: rule.extraConditions,
    }
  }

  if (rule.id === 'nonfried') {
    const r = evaluateNonFried(rule)
    return {
      claimText,
      ruleId: rule.id,
      label: rule.label,
      current: r.current,
      next: r.next,
      notes: dedupeNotes([...r.notes, rule.note]),
      extraConditions: rule.extraConditions,
    }
  }

  const current = evaluateNumeric(rule, { product, liquid })
  // 两版标准的数值判定相同，只有引注不同，复用一次计算即可
  const next: LayerResult = { ...current, citations: citationsFor(rule, 'next') }
  const notes: string[] = []
  if (basisType(product) === 'serving') {
    notes.push('按“份”标示时，也必须同时满足每 100 g(mL) 的含量要求（GB 28050—2011 附录 C 脚注 a）。')
    notes.push('按 GB 28050—2025，用“份”标示时还需符合每 100 g(mL) 或 420 kJ 的含量要求。')
  }
  if (rule.note) notes.push(rule.note)

  return {
    claimText,
    ruleId: rule.id,
    label: rule.label,
    nutrientLabel: rule.nutrient ? NUTRIENT_LABEL[rule.nutrient] : undefined,
    valueText: rule.nutrient ? valueText(product, rule.nutrient) : undefined,
    conversionText: basisType(product) === 'serving' ? conversionText(product, rule.nutrient ?? '') : undefined,
    current,
    next,
    notes: dedupeNotes(notes),
    extraConditions: rule.extraConditions,
  }
}

export function conversionText(product: ProductData, key: string): string | undefined {
  const raw = rawNutrient(product, key)
  const per100 = per100Nutrient(product, key)
  if (raw === null || per100 === null) return undefined
  const digits = key === 'sodium' || key === 'cholesterol' || key === 'energy' ? 0 : 1
  return `按每份 ${product.basis.servingSize} ${product.basis.servingUnit === 'ml' ? 'mL' : 'g'} 标示 ${fmtNum(raw, digits)} ${NUTRIENT_UNIT[key]}，折算为每 ${per100Text(product)} ${fmtNum(per100, digits)} ${NUTRIENT_UNIT[key]}`
}

const PRIORITY: Outcome[] = ['not_meets', 'needs_check', 'insufficient_evidence', 'meets', 'not_applicable']

export function worstOutcome(list: Outcome[]): Outcome {
  for (const o of PRIORITY) {
    if (list.includes(o)) return o
  }
  return 'meets'
}

/** 把声称拆成“已收录规则、可进入四态判定”和“未收录规则、只记录原文”两组 */
export function splitClaimsByRule(claims: ClaimEvaluation[]): {
  ruled: ClaimEvaluation[]
  unruled: ClaimEvaluation[]
} {
  const ruled: ClaimEvaluation[] = []
  const unruled: ClaimEvaluation[] = []
  for (const c of claims) (c.ruleId ? ruled : unruled).push(c)
  return { ruled, unruled }
}

export function hasRuledClaim(claims: ClaimEvaluation[]): boolean {
  return claims.some((c) => Boolean(c.ruleId))
}

export function evaluateProduct(product: ProductData): ProductEvaluation {
  const claimsOut = (product.claims ?? []).map((c) => evaluateClaim(product, c.text, c.id))
  const nodes = parseIngredients(product.ingredientsText)
  const allergenHits: AllergenHit[] = []
  for (const n of nodes) {
    for (const h of n.allergenHits) {
      if (!allergenHits.some((x) => x.classId === h.classId && x.term === h.term)) allergenHits.push(h)
    }
  }

  const counts: Record<Outcome, number> = {
    meets: 0,
    not_meets: 0,
    insufficient_evidence: 0,
    needs_check: 0,
    not_applicable: 0,
  }
  // 未收录规则的宣传语只记录原文，不纳入四态计数，避免结果页全是“证据不足”
  const { ruled: ruledClaims } = splitClaimsByRule(claimsOut)
  for (const c of ruledClaims) counts[c.current.status] += 1

  const statuses = ruledClaims.map((c) => c.current.status)
  const summaryStatus = ruledClaims.length ? worstOutcome(statuses) : 'not_applicable'
  let summarySentence = '未标示含量声称；已按配料表与营养成分表生成逐条解读。'
  if (claimsOut.length && !ruledClaims.length) {
    summarySentence = `包装上的 ${claimsOut.length} 条说法暂未收录到核对规则；已按配料表与营养成分表生成逐条解读。`
  } else if (ruledClaims.length) {
    const parts = PRIORITY.filter((p) => counts[p] > 0).map((p) => `${counts[p]} 条${OUTCOME_WORD[p]}`)
    const extra = claimsOut.length - ruledClaims.length
    summarySentence = `共 ${ruledClaims.length} 条可核对声称：${parts.join('、')}。${extra > 0 ? `另有 ${extra} 条宣传语未收录规则。` : ''}`
  }

  const tips: string[] = []
  const energyCheck = checkEnergy(product)
  if (energyCheck.tip) tips.push(energyCheck.tip)

  // 配料降序只出提示：标签不标加入量，无法排除“≤2% 可不按顺序”的例外
  const names = nodes.map((n) => n.name)
  const dup = names.find((n, i) => names.indexOf(n) !== i)
  if (dup) tips.push(`配料表中“${dup}”重复出现，建议核对是否需要合并或说明。`)
  const firstAdditive = nodes[0]?.kind === 'additive'
  if (firstAdditive) tips.push('配料表第一位是食品添加剂，建议核对加入量顺序（加入量不超过 2% 的配料可不按递减顺序排列）。')

  if (basisType(product) === 'serving' && !product.basis.servingSize) {
    tips.push('按份标示但缺每份的量，营养类声称无法折算到每 100 g(mL)。')
  }

  const nrvKeys = ['energy', 'protein', 'fat', 'saturatedFat', 'carb', 'sugar', 'fiber', 'sodium']
  const nrv = nrvKeys.map((key) => {
    const v = per100Nutrient(product, key)
    const ref = NRV[key]
    return {
      key,
      label: NUTRIENT_LABEL[key],
      value: v,
      unit: NUTRIENT_UNIT[key],
      nrv: ref,
      percent: v !== null && ref ? Math.round((v / ref) * 100) : null,
    }
  })

  const sourceMap: Record<string, string> = {
    demo: '示例数据（合成，非真实商品）',
    provided: '社区上传的商品图与标签图（按图转录）',
    photo: '本次拍照或手动录入',
    off: 'Open Food Facts',
    crowd: '众包上传，尚未复核',
    merchant: '商家公示载荷',
    scan: '扫码载荷',
  }

  return {
    product,
    claims: claimsOut,
    summary: { status: summaryStatus, sentence: summarySentence, counts },
    ingredients: nodes,
    allergens: allergenHits,
    tips,
    nrv,
    energyCheck,
    judgeDate: JUDGE_DATE,
    ruleVersion: RULE_VERSION,
    dataSource: sourceMap[product.source] ?? '来源不明',
  }
}

export const OUTCOME_WORD: Record<Outcome, string> = {
  meets: '符合',
  not_meets: '不满足',
  insufficient_evidence: '证据不足',
  needs_check: '需核对其他条件',
  not_applicable: '不适用',
}

export function checkEnergy(product: ProductData): NonNullable<ProductEvaluation['energyCheck']> {
  const n = product.nutrition
  const labeled = n.energyKcal ?? null
  const p = n.protein ?? null
  const f = n.fat ?? null
  const c = n.carb ?? null
  const fiber = n.fiber ?? 0
  if (labeled === null || p === null || f === null || c === null) {
    return { labeledKcal: labeled, calculatedKcal: null, deviation: null }
  }
  const kj = p * 17 + f * 37 + c * 17 + (fiber || 0) * 8
  const calculated = kj / KCAL_TO_KJ
  const deviation = labeled > 0 ? Math.abs(calculated - labeled) / labeled : null
  const ing = product.ingredientsText || ''
  const alcohol = hasAny(ing, SUGAR_ALCOHOL_TERMS)
  let tip: string | undefined
  if (deviation !== null && deviation > 0.2) {
    if (alcohol) {
      tip = `配料含“${alcohol}”，糖醇供能低于碳水理论值，能量算术校验不适用（仅提示）。`
    } else {
      tip = `能量与供能成分可能不一致：按蛋白质、脂肪、碳水折算约 ${calculated.toFixed(0)} kcal，标示 ${labeled} kcal，偏差 ${(deviation * 100).toFixed(0)}%（仅提示，不作判定）。`
    }
  }
  return { labeledKcal: labeled, calculatedKcal: calculated, deviation, tip }
}

/** 配料中是否含氢化油（反式脂肪标示义务的依据） */
export function hasHydrogenatedOil(product: ProductData): string | null {
  return hasAny(product.ingredientsText || '', HYDROGENATED_TERMS)
}

export const RULE_STATUS_NOTE = claims.some((c) => c.status !== 'active')
  ? `规则库状态：核对中（核对日期 ${claimsUpdatedAt}）。`
  : `规则库共 ${claims.length} 条，均已逐条对照标准原文核对（核对日期 ${claimsUpdatedAt}）。`
