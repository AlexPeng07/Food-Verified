/**
 * 种子数据接入 —— 只读 data/seed/ 下的 JSON（先读 manifest.json）。
 * 小文件静态打包；两份全量成分表体积大，按需 fetch，不进首屏包。
 */
import manifestJson from '../../data/seed/manifest.json'
import standardsJson from '../../data/seed/standards.json'
import claimsJson from '../../data/seed/claims.json'
import additivesJson from '../../data/seed/additives.json'
import ingredientsJson from '../../data/seed/ingredients.json'
import allergensJson from '../../data/seed/allergens.json'
import mediansJson from '../../data/seed/category-medians.json'
import demoProductsJson from '../../data/seed/demo-products.json'
import archiveProductsJson from '../../data/seed/archive-products.json'
import topicsJson from '../../data/seed/topics.json'
import faqJson from '../../data/seed/faq.json'
import engagementJson from '../../data/seed/engagement.json'
import glossaryJson from '../../data/seed/glossary.json'
import mythsJson from '../../data/seed/myths.json'
import storageJson from '../../data/seed/storage-guide.json'
import recipesJson from '../../data/seed/recipes.json'
import foodReferenceJson from '../../data/seed/food-reference.json'
import giJson from '../../data/seed/gi-foods.json'
import purineJson from '../../data/seed/purine-foods.json'
import growthBmiJson from '../../data/seed/growth-bmi.json'
import profileTargetsJson from '../../data/seed/profile-targets.json'
import foodCategoriesJson from '../../data/seed/food-categories.json'
import fixturesJson from '../../data/fixtures/synthetic-labels/manifest.json'

import compositionUrl from '../../data/seed/food-composition.json?url'
import compositionMiscUrl from '../../data/seed/food-composition-misc.json?url'

import type {
  Additive,
  AllergenClass,
  CategoryMedian,
  ClaimRule,
  Clause,
  Ingredient,
  ProductData,
  Standard,
} from './types'

export const manifest = manifestJson
export const standards = standardsJson.standards as Standard[]
export const clauses = standardsJson.clauses as Clause[]
export const claims = claimsJson.claims as ClaimRule[]
export const claimsUpdatedAt: string = claimsJson.updatedAt
export const standardsUpdatedAt: string = standardsJson.updatedAt

export const additives = additivesJson.items as Additive[]
export const additiveFunctionGroups = additivesJson.functionGroups as Record<string, number>
export const additivesNote: string = additivesJson.note

export const ingredients = ingredientsJson.items as Ingredient[]
export const allergenClasses = allergensJson.classes as AllergenClass[]
export const allergenStandard: string = allergensJson.standard
export const medians = mediansJson.categories as CategoryMedian[]
export const mediansNote: string = mediansJson.note
/** 展示用：把数据说明里的内部字段名换成中文，别把键名露给用户 */
export const mediansNoteText: string = mediansNote.replace(/sodiumZeroRate/g, '钠标示为 0 的比例')
export const mediansLicense: string = mediansJson.license

/** 合成示例商品：种子文件里没有 source / reviewed 字段，这里统一补上，页面必须带“示例”角标 */
export const demoProducts: ProductData[] = (demoProductsJson.products as unknown as ProductData[]).map((p) => ({
  ...p,
  source: 'demo' as const,
  reviewed: false,
}))

/** 社区用户上传的商品档案（食品分组.zip → scripts/import-food-groups.mjs，按图转录） */
export const archiveProducts = (archiveProductsJson.products as unknown as ProductData[]).map((p) => ({
  ...p,
  source: 'provided' as const,
  synthetic: false,
  reviewed: false,
}))
export const archiveProductsNote: string = archiveProductsJson.sourceNote
export const archiveSourceLabel: string = archiveProductsJson.source
export const allProducts: ProductData[] = [...archiveProducts, ...demoProducts]
export const archiveProductById = new Map(archiveProducts.map((p) => [p.id, p]))
export const allProductById = new Map(allProducts.map((p) => [p.id, p]))

/** 社区上传档案的同品类对比组（同品类 ≥2 件才生成） */
const archiveGroupsMap = new Map<string, string[]>()
for (const p of archiveProducts) {
  if (!p.category) continue
  const list = archiveGroupsMap.get(p.category) ?? []
  list.push(p.id)
  archiveGroupsMap.set(p.category, list)
}
export const archiveComparisonGroups = [...archiveGroupsMap.entries()]
  .filter(([, ids]) => ids.length >= 2)
  .map(([category, productIds]) => ({ category, productIds }))

/** 示例商品组与社区档案组同类合并，避免同名品类重复出现（也避免列表 key 冲突） */
const comparisonGroupsMap = new Map<string, string[]>()
for (const g of [
  ...(demoProductsJson.comparisonGroups as { category: string; productIds: string[] }[]),
  ...archiveComparisonGroups,
]) {
  const list = comparisonGroupsMap.get(g.category) ?? []
  for (const id of g.productIds) if (!list.includes(id)) list.push(id)
  comparisonGroupsMap.set(g.category, list)
}
export const comparisonGroups = [...comparisonGroupsMap.entries()]
  .filter(([, productIds]) => productIds.length >= 2)
  .map(([category, productIds]) => ({ category, productIds }))
export const demoProductsNote: string = demoProductsJson.note

export const topics = topicsJson.items as {
  id: string
  title: string
  summary: string
  body: string
  standards: string[]
  relatedClaims: string[]
}[]

export const faqs = faqJson.items as { id: string; audience: 'merchant' | 'user'; q: string; a: string; standards: string[] }[]

export const quiz = engagementJson.quiz.items as {
  id: string
  q: string
  options: string[]
  answer: number
  explain: string
  refs: string[]
}[]

export const challenges = engagementJson.goals.items as {
  id: string
  name: string
  days: number
  metric: string
  rule: string
  unit: string
  target: number | null
}[]

export const badges = engagementJson.badges.items as { id: string; name: string; rule: string }[]

export const glossary = glossaryJson.items as {
  term: string
  aliases: string
  category: string
  plain: string
  watch: string
}[]

export const myths = mythsJson.items as {
  id: string
  phrase: string
  literal: string
  reality: string
  check: string
}[]

export const storageGuide = storageJson.items as {
  category: string
  room: string
  fridge: string
  freezer: string
  afterOpen: string
  tips: string
}[]

export const recipes = recipesJson.items as {
  id: string
  name: string
  tags: string[]
  ingredients: { name: string; g: number }[]
  steps: string
}[]

export const foodReference = foodReferenceJson.items as {
  id: string
  query: string
  name: string
  category: string
  basis: string
  energyKcal: number
  protein: number
  fat: number
  carb: number
  fiber: number
  sodium: number
  vitaminC: number
  vitaminB2: number
  exchange90g: number
}[]
export const foodReferenceLicense: string = foodReferenceJson.license
export const foodReferenceSource: string = foodReferenceJson.source

export const giFoods = giJson.items as {
  name: string
  giLevel: '低' | '中' | '高'
  category?: string
  subgroup?: string
  aliases?: string[]
}[]
export const giLevels = giJson.levels as Record<string, string>
export const giSource: string = giJson.source
export const giCategoryCounts = (giJson as { categoryCounts?: Record<string, number> }).categoryCounts ?? {}

export const purineFoods = purineJson.items as {
  name: string
  mgPer100g: number
  level: string
  category: string
  aliases?: string[]
}[]
export const purineLevels = purineJson.levels as Record<string, string>
export const purineSource: string = purineJson.source

export const growthBmi = growthBmiJson.items as {
  age: number
  male: { overweight: number; obese: number }
  female: { overweight: number; obese: number }
}[]
export const growthBmiSource: string = growthBmiJson.source

export const profileTargets = profileTargetsJson
export const foodCategories = foodCategoriesJson.items as { code: string; parent: string | null; name: string }[]

export const labelFixtures = fixturesJson.items as {
  productId: string
  name: string
  front: string
  back: string
  basis: string
  claims: string[]
  groundTruth: {
    productName: string
    brand: string
    spec: string
    claims: string[]
    ingredientsText: string
    nutrition: Record<string, number>
    allergens: string[]
  }
}[]

/** 合成标签图（示例）：按需加载，不进首屏 */
const labelImages = import.meta.glob('../../data/fixtures/synthetic-labels/*.png')

export async function loadLabelImage(file: string): Promise<string | null> {
  if (file.startsWith('/')) return file
  const loader = labelImages[`../../data/fixtures/synthetic-labels/${file}`]
  if (!loader) return null
  const mod = (await loader()) as { default: string }
  return mod.default
}

/* ============ 全量食物成分表（按需） ============ */

export interface CompositionItem {
  name: string
  energyKcal: number
  protein: number
  fat: number
  carb: number
  fiber: number
  sodium: number
  vitaminC: number
  vitaminB2: number
  source: '中国食物成分表' | '各种食物营养成分表'
}

let compositionCache: CompositionItem[] | null = null
let compositionPromise: Promise<CompositionItem[]> | null = null

export function loadComposition(): Promise<CompositionItem[]> {
  if (compositionCache) return Promise.resolve(compositionCache)
  if (compositionPromise) return compositionPromise
  compositionPromise = Promise.all([
    fetch(compositionUrl).then((r) => r.json()),
    fetch(compositionMiscUrl).then((r) => r.json()),
  ]).then(([a, b]) => {
    const list: CompositionItem[] = []
    for (const it of a.items as Record<string, unknown>[]) {
      list.push({
        name: String(it.name ?? ''),
        energyKcal: Number(it.energyKcal ?? 0),
        protein: Number(it.protein ?? 0),
        fat: Number(it.fat ?? 0),
        carb: Number(it.carb ?? 0),
        fiber: Number(it.fiber ?? 0),
        sodium: Number(it.sodium ?? 0),
        vitaminC: Number(it.vitaminC ?? 0),
        vitaminB2: Number(it.vitaminB2 ?? 0),
        source: '中国食物成分表',
      })
    }
    for (const it of b.items as Record<string, unknown>[]) {
      list.push({
        name: String(it.name ?? ''),
        energyKcal: Number(it.energyKcal ?? 0),
        protein: Number(it.protein ?? 0),
        fat: Number(it.fat ?? 0),
        carb: Number(it.carb ?? 0),
        fiber: Number(it.fiber ?? 0),
        sodium: Number(it.sodium ?? 0),
        vitaminC: Number(it.vitaminC ?? 0),
        vitaminB2: Number(it.vitaminB2 ?? 0),
        source: '各种食物营养成分表',
      })
    }
    compositionCache = list
    return list
  })
  return compositionPromise
}

/* ============ 便捷索引 ============ */

export const standardByCode = new Map(standards.map((s) => [s.code, s]))
export const claimById = new Map(claims.map((c) => [c.id, c]))
export const demoProductById = new Map(demoProducts.map((p) => [p.id, p]))
export const clauseById = new Map(clauses.map((c) => [c.id, c]))

/** 可展示的添加剂词条：消费者端只展示已核对公开词条，needsReview / draft 不展示 */
export const displayableAdditives = additives.filter((a) => a.displayable !== false && !a.needsReview && a.status !== 'draft')
export const ingredientByName = new Map(ingredients.map((i) => [i.name, i]))
export const allergenById = new Map(allergenClasses.map((a) => [a.id, a]))

/** 官方检索渠道（docs/research/02 §六），只给渠道首页，不伪造条款深链 */
export const OFFICIAL_CHANNELS: Record<string, string> = {
  国家卫生健康委: 'https://www.nhc.gov.cn/',
  国家市场监督管理总局: 'https://www.samr.gov.cn/',
  国家标准全文公开系统: 'https://openstd.samr.gov.cn',
  食品安全国家标准数据检索平台: 'https://sppt.cfsa.net.cn:8086/db',
}

export const RULE_VERSION = 'rules-2026.12.14'
export const JUDGE_DATE = '2026-12-14'
/** 是否仍有未核对的 draft 规则（当前 19 条均已按标准原文核对为 active） */
export const hasDraftRules = claims.some((c) => c.status !== 'active')
export const activeClaimCount = claims.filter((c) => c.status === 'active').length
export const draftClaimCount = claims.length - activeClaimCount
