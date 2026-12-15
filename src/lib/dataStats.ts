/**
 * 平台数据规模统计 —— 所有数字从种子数据实时统计，用于搜索页与相关页面的数据覆盖展示。
 */
import {
  allergenClasses,
  allProducts,
  archiveProducts,
  claims,
  clauses,
  demoProducts,
  displayableAdditives,
  faqs,
  foodReference,
  giFoods,
  glossary,
  ingredients,
  manifest,
  myths,
  purineFoods,
  quiz,
  recipes,
  standards,
  storageGuide,
  topics,
} from './seed'

const compositionCount =
  (manifest.counts['food-composition'] ?? 0) + (manifest.counts['food-composition-misc'] ?? 0)

export const DATA_COUNTS = {
  products: allProducts.length,
  archiveProducts: archiveProducts.length,
  demoProducts: demoProducts.length,
  foodReference: foodReference.length,
  composition: compositionCount,
  gi: giFoods.length,
  purine: purineFoods.length,
  foodTotal: foodReference.length + compositionCount + giFoods.length + purineFoods.length,
  claims: claims.length,
  standards: standards.length,
  clauses: clauses.length,
  ingredients: ingredients.length,
  additives: displayableAdditives.length,
  glossary: glossary.length,
  myths: myths.length,
  faqs: faqs.length,
  topics: topics.length,
  recipes: recipes.length,
  storage: storageGuide.length,
  quiz: quiz.length,
  allergens: allergenClasses.length,
} as const

/** 平台已收录的可检索数据总条目数 */
export const TOTAL_DATA_COUNT =
  DATA_COUNTS.products +
  DATA_COUNTS.foodTotal +
  DATA_COUNTS.claims +
  DATA_COUNTS.standards +
  DATA_COUNTS.clauses +
  DATA_COUNTS.ingredients +
  DATA_COUNTS.additives +
  DATA_COUNTS.glossary +
  DATA_COUNTS.myths +
  DATA_COUNTS.faqs +
  DATA_COUNTS.topics +
  DATA_COUNTS.recipes +
  DATA_COUNTS.storage +
  DATA_COUNTS.quiz +
  DATA_COUNTS.allergens
