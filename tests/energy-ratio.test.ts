import { describe, expect, it } from 'vitest'
import { macroEnergyOf, ratioStatus, scaleNutrition } from '../src/lib/energyRatio'

describe('供能比计算', () => {
  it('按 4 / 9 / 4 kcal/g 折算三大营养素能量与占比', () => {
    const r = macroEnergyOf({ protein: 10, fat: 5, carb: 20 })
    expect(r.proteinKcal).toBe(40)
    expect(r.fatKcal).toBe(45)
    expect(r.carbKcal).toBe(80)
    expect(r.totalKcal).toBe(165)
    expect(r.proteinPct).toBe(24.2)
    expect(r.fatPct).toBe(27.3)
    expect(r.carbPct).toBe(48.5)
  })

  it('三个都为零时不产生除零结果', () => {
    const r = macroEnergyOf({ protein: 0, fat: 0, carb: 0 })
    expect(r.totalKcal).toBe(0)
    expect(r.proteinPct).toBe(0)
    expect(r.fatPct).toBe(0)
    expect(r.carbPct).toBe(0)
  })

  it('参考区间判定：低于 / 区间内（含边界）/ 高于', () => {
    expect(ratioStatus(9.9, [10, 20])).toBe('low')
    expect(ratioStatus(10, [10, 20])).toBe('in')
    expect(ratioStatus(15, [10, 20])).toBe('in')
    expect(ratioStatus(20, [10, 20])).toBe('in')
    expect(ratioStatus(20.1, [10, 20])).toBe('high')
  })

  it('按克数折算一份的能量与营养素', () => {
    const food = { energyKcal: 116, protein: 2.6, fat: 0.3, carb: 25.9, fiber: 0.3, sodium: 0 }
    expect(scaleNutrition(food, 100)).toEqual({ kcal: 116, protein: 2.6, fat: 0.3, carb: 25.9, fiber: 0.3, sodium: 0 })
    expect(scaleNutrition(food, 200)).toEqual({ kcal: 232, protein: 5.2, fat: 0.6, carb: 51.8, fiber: 0.6, sodium: 0 })
    expect(scaleNutrition(food, 0)).toEqual({ kcal: 0, protein: 0, fat: 0, carb: 0, fiber: 0, sodium: 0 })
  })
})
