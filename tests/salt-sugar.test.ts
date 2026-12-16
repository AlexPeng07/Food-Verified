import { describe, expect, it } from 'vitest'
import {
  cubesToSugar,
  saltToSodium,
  scaleByPortion,
  sodiumToSalt,
  sugarEnergyKcal,
  sugarToCubes,
} from '../src/lib/saltSugar'

describe('盐糖换算', () => {
  it('钠与食盐双向换算（1 g 食盐约 393 mg 钠）', () => {
    expect(sodiumToSalt(393)).toBeCloseTo(1, 5)
    expect(sodiumToSalt(2000)).toBeCloseTo(5.089, 2)
    expect(saltToSodium(5)).toBeCloseTo(1965, 5)
    expect(sodiumToSalt(saltToSodium(2.5))).toBeCloseTo(2.5, 5)
  })

  it('糖与方糖双向换算（1 块约 4.5 g 糖）', () => {
    expect(sugarToCubes(9)).toBeCloseTo(2, 5)
    expect(cubesToSugar(2)).toBeCloseTo(9, 5)
    expect(cubesToSugar(sugarToCubes(15))).toBeCloseTo(15, 5)
  })

  it('糖供能与份量折算', () => {
    expect(sugarEnergyKcal(10)).toBe(40)
    expect(scaleByPortion(480, 150)).toBeCloseTo(720, 5)
    expect(scaleByPortion(10.5, 330)).toBeCloseTo(34.65, 5)
  })
})
