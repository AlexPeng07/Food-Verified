/**
 * 盐糖换算纯计算：钠 ↔ 食盐、糖 ↔ 方糖块数、按份量折算。
 * 换算系数取食盐（NaCl）中钠的质量分数约 39.34%，即 1 g 食盐 ≈ 393 mg 钠；
 * 方糖按常见规格约 4.5 g / 块；糖的供能按 4 kcal/g 折算。均为估算。
 */

export const SODIUM_MG_PER_SALT_G = 393

export const SUGAR_CUBE_G = 4.5

export const KCAL_PER_G_SUGAR = 4

/** 钠（mg）→ 食盐（g） */
export function sodiumToSalt(sodiumMg: number): number {
  return sodiumMg / SODIUM_MG_PER_SALT_G
}

/** 食盐（g）→ 钠（mg） */
export function saltToSodium(saltG: number): number {
  return saltG * SODIUM_MG_PER_SALT_G
}

/** 糖（g）→ 方糖（块） */
export function sugarToCubes(sugarG: number): number {
  return sugarG / SUGAR_CUBE_G
}

/** 方糖（块）→ 糖（g） */
export function cubesToSugar(cubes: number): number {
  return cubes * SUGAR_CUBE_G
}

/** 糖（g）→ 能量（kcal） */
export function sugarEnergyKcal(sugarG: number): number {
  return sugarG * KCAL_PER_G_SUGAR
}

/** 按每 100 g(mL) 的标示值折算到实际份量 */
export function scaleByPortion(per100: number, amount: number): number {
  return (per100 * amount) / 100
}
