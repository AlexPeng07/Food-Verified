/**
 * 供能比纯计算：按蛋白质 4 kcal/g、脂肪 9 kcal/g、碳水 4 kcal/g 折算三大营养素供能占比。
 * 只做算术换算与参考区间对照，不做食物好坏评价。
 */

export const KCAL_PER_G = { protein: 4, fat: 9, carb: 4 } as const

export interface MacroValues {
  protein: number
  fat: number
  carb: number
}

export interface MacroEnergy {
  proteinKcal: number
  fatKcal: number
  carbKcal: number
  totalKcal: number
  proteinPct: number
  fatPct: number
  carbPct: number
}

export type RatioStatus = 'low' | 'in' | 'high'

export function macroEnergyOf(values: MacroValues): MacroEnergy {
  const proteinKcal = values.protein * KCAL_PER_G.protein
  const fatKcal = values.fat * KCAL_PER_G.fat
  const carbKcal = values.carb * KCAL_PER_G.carb
  const totalKcal = proteinKcal + fatKcal + carbKcal
  const pct = (part: number) => (totalKcal > 0 ? Number(((part / totalKcal) * 100).toFixed(1)) : 0)
  return {
    proteinKcal,
    fatKcal,
    carbKcal,
    totalKcal,
    proteinPct: pct(proteinKcal),
    fatPct: pct(fatKcal),
    carbPct: pct(carbKcal),
  }
}

export function ratioStatus(pct: number, range: [number, number]): RatioStatus {
  if (pct < range[0]) return 'low'
  if (pct > range[1]) return 'high'
  return 'in'
}

export interface PortionNutrition {
  kcal: number
  protein: number
  fat: number
  carb: number
  fiber: number
  sodium: number
}

/** 按每 100 g 的参考值折算到实际克数 */
export function scaleNutrition(
  item: { energyKcal: number; protein: number; fat: number; carb: number; fiber: number; sodium: number },
  grams: number,
): PortionNutrition {
  const k = Math.max(0, grams) / 100
  return {
    kcal: Math.round(item.energyKcal * k),
    protein: Number((item.protein * k).toFixed(1)),
    fat: Number((item.fat * k).toFixed(1)),
    carb: Number((item.carb * k).toFixed(1)),
    fiber: Number((item.fiber * k).toFixed(1)),
    sodium: Math.round(item.sodium * k),
  }
}
