/**
 * 成分与作用解读：
 * - 本机确定性说明：按成分词典、添加剂功能类别与配料顺序生成，首屏与离线时立即可用；
 * - 服务端 AI 结果（/api/ingredient）结构相同，返回后替换本机说明并缓存。
 */
import type { IngredientNode, ProductData } from './types'
import { basisText } from './engine'

export interface IngredientRoleItem {
  name: string
  what: string
  role: string
}

export interface IngredientRolesResult {
  overview: string
  items: IngredientRoleItem[]
  source: 'ai' | 'local'
  model?: string
  cached?: boolean
  generatedAt: string
}

export interface IngredientRolesPayload {
  name: string
  category?: string
  spec?: string
  basis: { type: '100g' | '100ml' | 'serving'; servingSize?: number | null; servingUnit?: 'g' | 'ml' }
  ingredientsText: string
  nutrition: Record<string, number>
  claims: { text: string }[]
}

const NUTRIENT_KEYS = ['energyKcal', 'protein', 'fat', 'saturatedFat', 'transFat', 'carb', 'sugar', 'fiber', 'sodium', 'cholesterol'] as const

const FUNCTION_ROLE: Record<string, string> = {
  酸度调节剂: '调节食品酸度，帮助形成清爽口感',
  甜味剂: '提供甜味',
  着色剂: '赋予或调整食品颜色',
  增味剂: '增强或补充鲜味',
  防腐剂: '抑制微生物生长，帮助延长保存时间',
  抗氧化剂: '延缓氧化，帮助保持风味和色泽',
  乳化剂: '帮助水油均匀混合，稳定质地',
  增稠剂: '增加稠度，改善口感',
  稳定剂: '帮助保持食品质地稳定',
  膨松剂: '帮助食品膨松',
  食用香精: '赋予或补充香气',
  香精: '赋予或补充香气',
}

const CATEGORY_ROLE: Record<string, string> = {
  谷物: '提供谷物基底、碳水化合物与口感',
  糖与甜味: '提供甜味，是配料中的糖来源之一',
  乳制品: '提供乳香、乳固体与顺滑口感',
  油脂: '提供油脂口感与香气',
  果蔬: '提供果蔬风味、色泽或膳食纤维',
  肉类: '提供肉质口感与蛋白质',
  水产: '提供水产风味与蛋白质',
  蛋类: '提供蛋香与蛋白质',
  豆类: '提供植物蛋白与豆香',
  食品添加剂: '帮助补充香气或改善口感',
}

function withPeriod(text: string): string {
  const t = text.trim().replace(/[。.]$/, '')
  return t ? `${t}。` : ''
}

function numOrUndef(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

export function buildIngredientRolesPayload(product: ProductData): IngredientRolesPayload {
  const nutrition: Record<string, number> = {}
  const src = product.nutrition as Record<string, number | null | undefined>
  for (const key of NUTRIENT_KEYS) {
    const v = numOrUndef(src[key])
    if (v !== undefined) nutrition[key] = v
  }
  return {
    name: product.name,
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
  }
}

function hashString(str: string): string {
  let h = 5381
  for (let i = 0; i < str.length; i += 1) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return String(h >>> 0)
}

export function ingredientRolesCacheKey(product: ProductData): string {
  return `ingredient-roles:v1:${hashString(JSON.stringify(buildIngredientRolesPayload(product)))}`
}

function localWhatAndRole(node: IngredientNode, idx: number): { what: string; role: string } {
  if (node.additive) {
    const funcs = node.additive.functions ?? []
    const what = `${node.group ? `${node.group} · ` : '食品添加剂 · '}功能类别：${funcs.join('、') || '未列明'}${node.additive.cns ? ` · CNS ${node.additive.cns}` : ''}`
    const roles = funcs.map((f) => FUNCTION_ROLE[f]).filter(Boolean)
    const role = roles.length ? roles.join('；') : '作为食品添加剂使用，帮助改善食品的工艺或口感'
    return { what: withPeriod(what), role: withPeriod(role) }
  }
  if (node.ingredient) {
    const fromCategory = CATEGORY_ROLE[node.ingredient.category]
    return {
      what: withPeriod(node.ingredient.summary || `${node.ingredient.name}是配料表中的原料`),
      role: withPeriod(fromCategory ?? '按配料表原文使用'),
    }
  }
  const name = node.name || node.raw
  if (/胡萝卜素/.test(name)) return { what: '着色剂或营养素来源，可帮助形成橙黄色。', role: '帮助调整或保持食品的橙黄色泽。' }
  if (/维生素|抗坏血酸|钙|铁|锌/.test(name)) return { what: '营养强化剂或营养素来源。', role: '补充相应营养素，也可能帮助保持风味和色泽。' }
  if (/糖|糖浆|蜂蜜/.test(name)) return { what: '提供甜味的糖类原料。', role: '提供甜味，是配料中的糖来源之一。' }
  if (/汁/.test(name)) return { what: '果汁或浓缩果汁类原料。', role: '提供果汁风味与相应果汁含量。' }
  if (/肉|果粒|果肉|果块/.test(name)) return { what: '果肉或果粒类原料。', role: '提供果肉口感与相应风味。' }
  if (/香精|香料/.test(name)) return { what: '食用香精或香料类配料。', role: '补充或稳定香气。' }
  if (/酸/.test(name)) return { what: '酸度调节或风味调节类配料。', role: '调节酸度与风味。' }
  return {
    what: '配料表原文列出的原料或辅料。',
    role: idx < 3 ? '排在配料表前列，通常加入量较高，是主要原料之一。' : '排在配料表后段，用于补充风味、口感或加工特性。',
  }
}

/** 本机确定性成分说明（首屏与离线兜底） */
export function makeLocalIngredientRoles(product: ProductData, nodes: IngredientNode[]): IngredientRolesResult {
  const basis = basisText(product)
  const n = product.nutrition as Record<string, number | null | undefined>
  const top = nodes.slice(0, 3).map((x) => x.raw)
  const pieces: string[] = []
  pieces.push(`${product.name}${product.category ? `，属于${product.category}` : ''}${product.spec ? `，规格 ${product.spec}` : ''}。`)
  if (top.length) pieces.push(`配料表前几位是${top.join('、')}。`)
  const nutBits: string[] = []
  const sugar = numOrUndef(n.sugar)
  const energy = numOrUndef(n.energyKcal)
  const sodium = numOrUndef(n.sodium)
  const protein = numOrUndef(n.protein)
  if (energy !== undefined) nutBits.push(`能量 ${energy} kcal`)
  if (protein !== undefined) nutBits.push(`蛋白质 ${protein} g`)
  if (sugar !== undefined) nutBits.push(`糖 ${sugar} g`)
  if (sodium !== undefined) nutBits.push(`钠 ${sodium} mg`)
  if (nutBits.length) pieces.push(`每 ${basis} 标示 ${nutBits.join('、')}。`)

  const items: IngredientRoleItem[] = nodes.slice(0, 10).map((node, idx) => {
    const info = localWhatAndRole(node, idx)
    return { name: node.name || node.raw, what: info.what, role: info.role }
  })
  return {
    overview: pieces.join(''),
    items,
    source: 'local',
    generatedAt: new Date().toISOString(),
  }
}

export function parseIngredientRolesResult(
  value: unknown,
  source: 'ai' | 'local',
  model?: string,
  cached?: boolean,
): IngredientRolesResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.overview !== 'string' || !v.overview.trim()) return null
  if (!Array.isArray(v.items) || v.items.length < 1) return null
  const items: IngredientRoleItem[] = []
  for (const raw of v.items.slice(0, 12)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const it = raw as Record<string, unknown>
    if (typeof it.name !== 'string' || typeof it.what !== 'string' || typeof it.role !== 'string') continue
    if (!it.name.trim() || !it.what.trim() || !it.role.trim()) continue
    items.push({ name: it.name.trim(), what: it.what.trim(), role: it.role.trim() })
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
