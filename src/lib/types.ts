import type { Outcome } from '../components/Icons'

export type { Outcome }

export interface Standard {
  code: string
  name: string
  status: 'current' | 'published_not_effective'
  published: string
  effective: string
  localFile: string | null
  source: string
}

export interface Clause {
  id: string
  standard: string
  clause: string
  effectiveFrom: string
  text: string
  topics: string[]
}

export interface ClaimStandardRef {
  code: string
  clause: string
  sub?: string
}

export interface ClaimEvaluationRef {
  standardVersion: string
  outcome: Outcome
  reason: string
}

export interface ClaimRule {
  id: string
  label: string
  aliases: string[]
  nutrient: string | null
  condition: { op: '<=' | '>='; value: number; unit: string; basis: string } | null
  extraConditions: string[]
  standards: ClaimStandardRef[]
  evaluations?: ClaimEvaluationRef[]
  examples?: { positive: string; negative: string }
  missingDataOutcome: Outcome
  note: string
  /** 规则复核状态：active 已逐条对照标准原文；draft 仍待核验 */
  status?: 'active' | 'draft'
  reviewedAt?: string
}

export interface Additive {
  id: string
  name: string
  nameEn: string
  cns: string
  ins: string
  functions: string[]
  page: number
  status: string
  needsReview: boolean
  displayable: boolean
}

export interface Ingredient {
  id: string
  name: string
  aliases: string[]
  category: string
  summary: string
  allergens: string[]
  additive: string | null
  status: string
  allergenNote?: string
}

export interface AllergenHidden {
  term: string
  confidence: 'high' | 'check'
  note?: string
}

export interface AllergenClass {
  id: string
  bit: number
  name: string
  clause: string
  examples: string[]
  hidden: AllergenHidden[]
}

export interface CategoryMedian {
  code: number
  name: string
  n: number
  energyKcal: number
  protein: number
  fat: number
  carb: number
  sodium: number
  sodiumZeroRate: number
}

export interface Nutrition {
  energyKcal?: number | null
  protein?: number | null
  fat?: number | null
  saturatedFat?: number | null
  transFat?: number | null
  carb?: number | null
  sugar?: number | null
  sodium?: number | null
  fiber?: number | null
  cholesterol?: number | null
  sucrose?: number | null
}

export interface Basis {
  type: '100g' | '100ml' | 'serving'
  servingSize?: number | null
  servingUnit?: 'g' | 'ml'
  netContent?: number | null
  netUnit?: 'g' | 'ml'
}

export interface ProductClaim {
  id?: string
  text: string
}

export type ProductSource = 'demo' | 'provided' | 'photo' | 'off' | 'crowd' | 'merchant' | 'scan'

/** 标签原始营养表（多表 / 0 表商品完整保留，供详情页只读展示） */
export interface RawNutritionTable {
  表名?: string
  基准?: string
  项目?: { 项目?: string; 含量?: string; 'NRV%'?: string }[]
}

export interface ProductData {
  id: string
  name: string
  brand?: string
  spec?: string
  category?: string
  basis: Basis
  nutrition: Nutrition
  ingredientsText: string
  claims: ProductClaim[]
  allergens?: string[]
  source: ProductSource
  synthetic?: boolean
  /** 已复核档案（仅种子档案为 true；本次核验、扫码载荷都不是） */
  reviewed?: boolean
  reviewedAt?: string
  note?: string
  expected?: Record<string, { current: string; new: string; reason: string }>
  images?: { front?: string; back?: string }
  /** 标签上其他原文信息（社区上传档案保留） */
  labelNotes?: string
  /** 标签原始营养表（全部表） */
  nutritionTables?: RawNutritionTable[]
  /** 商品条码（如有） */
  barcode?: string
  /** 档案编号（社区上传档案使用 A-01…） */
  no?: string
  /** 上传者昵称（社区上传档案） */
  uploaderName?: string
  /** 商家自述字段 */
  shopName?: string
  shopAddress?: string
  scCode?: string
  generatedAt?: string
  version?: number
  payloadHashOk?: boolean
}

export interface Citation {
  standardCode: string
  standardName: string
  clause: string
  sub?: string
  text?: string
  status: 'current' | 'published_not_effective'
  effectiveFrom: string
  source: string
  sourceUrl: string
  localFile?: string | null
  verifiedAt: string
}

export interface LayerResult {
  status: Outcome
  /** 结论句（固定句式，见 15 §7） */
  sentence: string
  /** 依据 / 冲突点 / 缺什么 */
  reason: string
  missing?: string[]
  citations: Citation[]
  conditionText?: string
}

export interface ClaimEvaluation {
  claimText: string
  ruleId: string | null
  label: string
  nutrientLabel?: string
  valueText?: string
  conversionText?: string
  current: LayerResult
  next: LayerResult
  notes: string[]
  extraConditions: string[]
}

export interface AllergenHit {
  classId: string
  className: string
  term: string
  confidence: 'high' | 'check'
  note?: string
  position: number
}

export interface IngredientNode {
  index: number
  raw: string
  name: string
  kind: 'ingredient' | 'additive' | 'unknown'
  additive?: Additive
  ingredient?: Ingredient
  allergenHits: AllergenHit[]
  /** 从“食品添加剂（…）”等分组标签展开时的所属分组 */
  group?: string
}

export interface ProductEvaluation {
  product: ProductData
  claims: ClaimEvaluation[]
  summary: {
    status: Outcome
    sentence: string
    counts: Record<Outcome, number>
  }
  ingredients: IngredientNode[]
  allergens: AllergenHit[]
  tips: string[]
  nrv: { key: string; label: string; value: number | null; unit: string; nrv: number | null; percent: number | null }[]
  energyCheck?: { labeledKcal: number | null; calculatedKcal: number | null; deviation: number | null; tip?: string }
  judgeDate: string
  ruleVersion: string
  dataSource: string
}
