/**
 * 个性化分析计算与本地解读（纯函数，无网络依赖）。
 * - 把饮食日记条目按食物成分表汇总为能量、蛋白质、脂肪、碳水、膳食纤维与钠；
 * - 生成餐次分布、主要能量/钠来源、每周小结与缺口清单（含可执行的克数参考）；
 * - 生成请求 /api/analyze 的汇总载荷（只带汇总数字，不含姓名等个人信息）；
 * - 生成即时的本机解读，网络可用时由 DeepSeek 实时解读替换。
 */
import type { DiaryEntry } from './models'
import { baseFoodName } from './foodSearch'
import { foodCategories, foodReference, profileTargets } from './seed'

export type AnalysisNutrient = 'energy' | 'protein' | 'fat' | 'carb' | 'fiber'

export const ANALYSIS_NUTRIENT_NAME: Record<AnalysisNutrient, string> = {
  energy: '能量',
  protein: '蛋白质',
  fat: '脂肪',
  carb: '碳水化合物',
  fiber: '膳食纤维',
}

export const ANALYSIS_NUTRIENT_UNIT: Record<AnalysisNutrient, string> = {
  energy: 'kcal',
  protein: 'g',
  fat: 'g',
  carb: 'g',
  fiber: 'g',
}

export type FoodRefItem = (typeof foodReference)[number]

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return String(Number(v.toFixed(digits)))
}

/* ============ 食物匹配（与来做菜 / 饮食日记同一套规则） ============ */

function aliasTokens(full: string): string[] {
  const out: string[] = []
  const re = /[（[]([^）\]]*)[）\]]/g
  let m = re.exec(full)
  while (m) {
    out.push(...m[1].split(/[，,、]/).map((s) => s.trim()).filter(Boolean))
    m = re.exec(full)
  }
  return out
}

/** 精确匹配优先；只接受别名或「名称（…）」前缀匹配，避免把相近食物当成同一食物 */
export function matchReferenceFood(name: string): FoodRefItem | null {
  const n = String(name ?? '').trim()
  if (!n) return null
  const exact = foodReference.find((f) => f.query === n || f.name === n)
  if (exact) return exact
  const alias = foodReference.find((f) => aliasTokens(f.name).includes(n))
  if (alias) return alias
  const prefix = foodReference.find((f) => f.name.startsWith(n) && /^[（[]/.test(f.name.slice(n.length)))
  if (prefix) return prefix
  // 完整名称带括号说明时，用基础名再匹配一次
  const base = baseFoodName(n)
  if (base && base !== n) {
    const byBase = foodReference.find((f) => f.query === base || baseFoodName(f.name) === base)
    if (byBase) return byBase
  }
  return null
}

const catByCode = new Map(foodCategories.map((c) => [c.code, c]))

export function foodRootCode(code: string): string {
  let cur = catByCode.get(code)
  let guard = 0
  while (cur && cur.parent && guard < 10) {
    cur = catByCode.get(cur.parent)
    guard += 1
  }
  return cur?.code ?? ''
}

/* ============ 当日汇总 ============ */

const SLOTS = ['早餐', '午餐', '晚餐', '加餐'] as const

export interface MealShare {
  slot: string
  kcal: number
  items: number
  share: number
}

export interface TopEnergy {
  name: string
  grams: number
  kcal: number
  share: number
}

export interface TopSodium {
  name: string
  grams: number
  mg: number
}

export interface DaySummary {
  date: string
  items: number
  matched: number
  kcal: number
  protein: number | null
  fat: number | null
  carb: number | null
  fiber: number | null
  sodium: number | null
  unmatched: string[]
  meals: MealShare[]
  topEnergy: TopEnergy[]
  topSodium: TopSodium[]
}

export function summarizeDay(entry: DiaryEntry): DaySummary {
  const slotMap = new Map<string, { kcal: number; items: number }>()
  const energySrc: { name: string; grams: number; kcal: number }[] = []
  const sodiumSrc: { name: string; grams: number; mg: number }[] = []
  let kcal = 0
  let protein = 0
  let fat = 0
  let carb = 0
  let fiber = 0
  let sodium = 0
  let matched = 0
  let items = 0
  const unmatched: string[] = []

  for (const meal of entry.meals) {
    for (const it of meal.items) {
      items += 1
      const itemKcal = Number.isFinite(it.kcal) && it.kcal > 0 ? it.kcal : 0
      kcal += itemKcal
      const cur = slotMap.get(meal.slot) ?? { kcal: 0, items: 0 }
      cur.kcal += itemKcal
      cur.items += 1
      slotMap.set(meal.slot, cur)

      const ref = matchReferenceFood(it.name)
      if (!ref) {
        unmatched.push(baseFoodName(it.name))
        continue
      }
      matched += 1
      const grams = Number.isFinite(it.grams) && it.grams > 0 ? it.grams : 0
      const k = grams / 100
      protein += ref.protein * k
      fat += ref.fat * k
      carb += ref.carb * k
      fiber += ref.fiber * k
      sodium += ref.sodium * k
      if (itemKcal > 0) energySrc.push({ name: baseFoodName(ref.name), grams: Math.round(grams), kcal: Math.round(itemKcal) })
      const mg = ref.sodium * k
      if (mg >= 1) sodiumSrc.push({ name: baseFoodName(ref.name), grams: Math.round(grams), mg: Math.round(mg) })
    }
  }

  const round1 = (v: number) => Number(v.toFixed(1))
  const meals: MealShare[] = SLOTS.map((slot) => {
    const v = slotMap.get(slot) ?? { kcal: 0, items: 0 }
    return { slot, kcal: Math.round(v.kcal), items: v.items, share: kcal > 0 ? v.kcal / kcal : 0 }
  })
  const topEnergy: TopEnergy[] = energySrc
    .sort((a, b) => b.kcal - a.kcal)
    .slice(0, 3)
    .map((x) => ({ ...x, share: kcal > 0 ? x.kcal / kcal : 0 }))
  const topSodium: TopSodium[] = sodiumSrc.sort((a, b) => b.mg - a.mg).slice(0, 3)

  return {
    date: entry.date,
    items,
    matched,
    kcal: Math.round(kcal),
    protein: matched ? round1(protein) : null,
    fat: matched ? round1(fat) : null,
    carb: matched ? round1(carb) : null,
    fiber: matched ? round1(fiber) : null,
    sodium: matched ? Math.round(sodium) : null,
    unmatched,
    meals,
    topEnergy,
    topSodium,
  }
}

/* ============ 身体参考上下文 ============ */

export interface AnalysisProfile {
  stage: 'adult' | 'minor' | 'special'
  bmi: number | null
  bmiBand: string | null
  goal: string
  activity: string
  energy: number | null
  protein: [number, number] | null
  fat: [number, number] | null
  carb: [number, number] | null
  fiber: number
  sodiumMax: number
  isMinor: boolean
  special: boolean
}

/* ============ 对照行 ============ */

export type RowStatus = 'below' | 'in' | 'above' | 'none' | 'no_target'

export interface AnalysisRow {
  key: string
  name: string
  unit: string
  targetText: string
  intakeText: string
  gapText: string
  fillPct: number | null
  markPct: number | null
  gap: number | null
  rel: number
  nutrient: AnalysisNutrient | null
  status: RowStatus
}

export function buildRows(day: DaySummary, profile: AnalysisProfile): AnalysisRow[] {
  const out: AnalysisRow[] = []
  const energyTarget = profile.energy

  if (energyTarget === null) {
    out.push({
      key: 'energy',
      name: '能量',
      unit: 'kcal',
      targetText: '通用参考',
      intakeText: `${day.kcal} kcal`,
      gapText: profile.isMinor
        ? '未满 18 岁按通用膳食参考对照。'
        : profile.special
          ? '当前按通用膳食参考对照。'
          : '补充年龄、性别与活动量后生成每日能量参考。',
      fillPct: null,
      markPct: null,
      gap: null,
      rel: 0,
      nutrient: 'energy',
      status: 'no_target',
    })
  } else {
    const gap = energyTarget - day.kcal
    const status: RowStatus = gap > energyTarget * 0.08 ? 'below' : gap < -energyTarget * 0.08 ? 'above' : 'in'
    out.push({
      key: 'energy',
      name: '能量',
      unit: 'kcal',
      targetText: `${energyTarget} kcal`,
      intakeText: `${day.kcal} kcal`,
      gapText: gap >= 0 ? `还可摄入 ${gap} kcal` : `比参考目标多 ${-gap} kcal`,
      fillPct: Math.min(100, (day.kcal / energyTarget) * 100),
      markPct: 100,
      gap,
      rel: gap > 0 ? gap / energyTarget : 0,
      nutrient: 'energy',
      status,
    })
  }

  const macroRow = (key: AnalysisNutrient, intake: number | null, range: [number, number] | null, pctText: string) => {
    const [lo, hi] = range ?? [0, 0]
    let gap: number | null = null
    let gapText: string
    let status: RowStatus
    if (intake === null) {
      gapText = '换用成分表收录的食物后，会自动汇总这一项。'
      status = 'none'
    } else if (!range) {
      gapText = '每日能量参考生成后，会折算成克数区间。'
      status = 'no_target'
    } else if (intake < lo) {
      gap = lo - intake
      gapText = `还差 ${fmtNum(gap)} g`
      status = 'below'
    } else if (intake > hi) {
      gapText = `比参考区间上限多 ${fmtNum(intake - hi)} g`
      status = 'above'
    } else {
      gapText = '在参考区间内'
      status = 'in'
    }
    out.push({
      key,
      name: ANALYSIS_NUTRIENT_NAME[key],
      unit: 'g',
      targetText: range ? `${lo}–${hi} g` : `供能比 ${pctText}`,
      intakeText: intake === null ? '未匹配' : `${fmtNum(intake)} g`,
      gapText,
      fillPct: intake !== null && hi > 0 ? Math.min(100, (intake / hi) * 100) : null,
      markPct: range && hi > 0 ? (lo / hi) * 100 : null,
      gap,
      rel: gap !== null && lo > 0 ? gap / lo : 0,
      nutrient: key,
      status,
    })
  }

  const macros = profileTargets.macros
  macroRow('protein', day.protein, profile.protein, `${macros.proteinPct.join('–')}%`)
  macroRow('fat', day.fat, profile.fat, `${macros.fatPct.join('–')}%`)
  macroRow('carb', day.carb, profile.carb, `${macros.carbPct.join('–')}%`)

  // 膳食纤维：参考值（达到即可）
  let fiberGap: number | null = null
  let fiberGapText: string
  let fiberStatus: RowStatus
  if (day.fiber === null) {
    fiberGapText = '换用成分表收录的食物后，会自动汇总这一项。'
    fiberStatus = 'none'
  } else if (day.fiber < profile.fiber) {
    fiberGap = Number((profile.fiber - day.fiber).toFixed(1))
    fiberGapText = `距参考值还差 ${fmtNum(fiberGap)} g`
    fiberStatus = 'below'
  } else {
    fiberGapText = '已到参考值'
    fiberStatus = 'in'
  }
  out.push({
    key: 'fiber',
    name: '膳食纤维',
    unit: 'g',
    targetText: `参考 ${profile.fiber} g`,
    intakeText: day.fiber === null ? '未匹配' : `${fmtNum(day.fiber)} g`,
    gapText: fiberGapText,
    fillPct: day.fiber === null ? null : Math.min(100, (day.fiber / profile.fiber) * 100),
    markPct: 100,
    gap: fiberGap,
    rel: fiberGap !== null && profile.fiber > 0 ? fiberGap / profile.fiber : 0,
    nutrient: 'fiber',
    status: fiberStatus,
  })

  // 钠：上限
  let sodiumGapText: string
  let sodiumStatus: RowStatus
  if (day.sodium === null) {
    sodiumGapText = '换用成分表收录的食物后，会自动汇总这一项。'
    sodiumStatus = 'none'
  } else if (day.sodium <= profile.sodiumMax) {
    sodiumGapText = `距参考上限还有 ${profile.sodiumMax - day.sodium} mg`
    sodiumStatus = 'in'
  } else {
    sodiumGapText = `比参考上限多 ${day.sodium - profile.sodiumMax} mg`
    sodiumStatus = 'above'
  }
  out.push({
    key: 'sodium',
    name: '钠',
    unit: 'mg',
    targetText: `≤ ${profile.sodiumMax} mg`,
    intakeText: day.sodium === null ? '未匹配' : `${day.sodium} mg`,
    gapText: sodiumGapText,
    fillPct: day.sodium === null ? null : Math.min(100, (day.sodium / profile.sodiumMax) * 100),
    markPct: 100,
    gap: null,
    rel: 0,
    nutrient: null,
    status: sodiumStatus,
  })

  return out
}

export function gapRows(rows: AnalysisRow[]): AnalysisRow[] {
  return rows
    .filter((r) => r.nutrient !== null && r.status === 'below' && r.gap !== null && r.gap > 0)
    .sort((a, b) => b.rel - a.rel)
}

/* ============ 缺口清单的克数参考 ============ */

export interface GapSuggestionItem {
  name: string
  grams: number
  per100: number
  kcal: number
}

export interface GapSuggestion {
  key: AnalysisNutrient
  name: string
  unit: string
  gap: number
  items: GapSuggestionItem[]
}

const SUGGEST_ROOTS: Record<AnalysisNutrient, string[]> = {
  energy: ['1', '2'],
  protein: ['3', '8', '9', '10', '11', '12'],
  fat: ['7', '19'],
  carb: ['1', '2'],
  fiber: [],
}

const NUTRIENT_FIELD: Record<AnalysisNutrient, 'energyKcal' | 'protein' | 'fat' | 'carb' | 'fiber'> = {
  energy: 'energyKcal',
  protein: 'protein',
  fat: 'fat',
  carb: 'carb',
  fiber: 'fiber',
}

function round5(v: number): number {
  return Math.max(5, Math.round(v / 5) * 5)
}

export function buildGapSuggestions(rows: AnalysisRow[]): GapSuggestion[] {
  const out: GapSuggestion[] = []
  for (const row of gapRows(rows)) {
    const n = row.nutrient as AnalysisNutrient
    const field = NUTRIENT_FIELD[n]
    let items: GapSuggestionItem[]
    if (n === 'fiber') {
      // 纤维以常见 100 g 一份给出参考，便于直接落到一餐
      items = foodReference
        .filter((f) => f.fiber >= 1 && f.energyKcal <= 400)
        .sort((a, b) => b.fiber - a.fiber)
        .slice(0, 3)
        .map((f) => ({ name: baseFoodName(f.name), grams: 100, per100: f.fiber, kcal: Math.round(f.energyKcal) }))
    } else {
      const pool = foodReference
        .filter((f) => SUGGEST_ROOTS[n].includes(foodRootCode(f.category)) && (f[field] as number) > 0)
        .sort((a, b) => (b[field] as number) - (a[field] as number))
        .slice(0, 3)
      items = pool.map((f) => {
        const per100 = f[field] as number
        const grams = round5(((row.gap ?? 0) / per100) * 100)
        return { name: baseFoodName(f.name), grams, per100, kcal: Math.round((f.energyKcal * grams) / 100) }
      })
    }
    out.push({
      key: n,
      name: ANALYSIS_NUTRIENT_NAME[n],
      unit: ANALYSIS_NUTRIENT_UNIT[n],
      gap: Math.round(row.gap ?? 0),
      items,
    })
  }
  return out
}

/* ============ 每周小结 ============ */

export interface WeekStats {
  recordedDays: number
  avgKcal: number | null
  avgProtein: number | null
  avgSodium: number | null
  sodiumDays: number
  sodiumInDays: number
}

export function buildWeekStats(days: DaySummary[], sodiumMax: number): WeekStats {
  const recorded = days.filter((d) => d.items > 0)
  const kcalVals = recorded.map((d) => d.kcal)
  const proteinVals = recorded.map((d) => d.protein).filter((v): v is number => v !== null)
  const sodiumVals = recorded.map((d) => d.sodium).filter((v): v is number => v !== null)
  const avgInt = (vals: number[]) => (vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null)
  const avg1 = (vals: number[]) =>
    vals.length ? Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1)) : null
  return {
    recordedDays: recorded.length,
    avgKcal: avgInt(kcalVals),
    avgProtein: avg1(proteinVals),
    avgSodium: avgInt(sodiumVals),
    sodiumDays: sodiumVals.length,
    sodiumInDays: sodiumVals.filter((v) => v <= sodiumMax).length,
  }
}

/* ============ /api/analyze 载荷 ============ */

export interface AnalyzePayload {
  profile: {
    stage: 'adult' | 'minor' | 'special'
    bmiBand: string
    goal: string
    activity: string
    energy: number | null
    protein: [number, number] | null
    fat: [number, number] | null
    carb: [number, number] | null
    fiberTarget: number
    sodiumMax: number
  }
  day: {
    date: string
    items: number
    kcal: number
    protein: number | null
    fat: number | null
    carb: number | null
    fiber: number | null
    sodium: number | null
    meals: { slot: string; kcal: number }[]
    topEnergy: { name: string; kcal: number }[]
    topSodium: { name: string; mg: number }[]
    gaps: { nutrient: string; gap: number; unit: string; foods: { name: string; grams: number }[] }[]
    unmatched: number
  }
  week: {
    recordedDays: number
    avgKcal: number | null
    avgProtein: number | null
    avgSodium: number | null
    sodiumDays: number
    sodiumInDays: number
  }
  question?: string
}

export function buildAnalyzePayload(
  profile: AnalysisProfile,
  day: DaySummary,
  week: WeekStats,
  question?: string,
): AnalyzePayload {
  const rows = buildRows(day, profile)
  const suggestions = buildGapSuggestions(rows)
  const q = String(question ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const payload: AnalyzePayload = {
    profile: {
      stage: profile.stage,
      bmiBand: profile.bmiBand ?? '未填',
      goal: profile.goal,
      activity: profile.activity,
      energy: profile.energy,
      protein: profile.protein,
      fat: profile.fat,
      carb: profile.carb,
      fiberTarget: profile.fiber,
      sodiumMax: profile.sodiumMax,
    },
    day: {
      date: day.date,
      items: day.items,
      kcal: day.kcal,
      protein: day.protein,
      fat: day.fat,
      carb: day.carb,
      fiber: day.fiber,
      sodium: day.sodium,
      meals: day.meals.map((m) => ({ slot: m.slot, kcal: m.kcal })),
      topEnergy: day.topEnergy.map((t) => ({ name: t.name, kcal: t.kcal })),
      topSodium: day.topSodium.map((t) => ({ name: t.name, mg: t.mg })),
      gaps: suggestions.slice(0, 4).map((s) => ({
        nutrient: s.name,
        gap: s.gap,
        unit: s.unit,
        foods: s.items.slice(0, 2).map((it) => ({ name: it.name, grams: it.grams })),
      })),
      unmatched: day.unmatched.length,
    },
    week: {
      recordedDays: week.recordedDays,
      avgKcal: week.avgKcal,
      avgProtein: week.avgProtein,
      avgSodium: week.avgSodium,
      sodiumDays: week.sodiumDays,
      sodiumInDays: week.sodiumInDays,
    },
  }
  if (q) payload.question = q
  return payload
}

/* ============ 本地即时解读与追问 ============ */

export interface AnalyzeInsight {
  title: string
  text: string
}

export interface AnalyzeAction {
  label: string
  to: string
}

export interface AnalyzeResult {
  headline: string
  summary: string
  insights: AnalyzeInsight[]
  actions: AnalyzeAction[]
  answer?: string
}

export function localAnswer(payload: AnalyzePayload): string {
  const { profile, day } = payload
  const q = String(payload.question ?? '')
  if (day.items === 0) {
    return '今天还没有饮食记录。先在饮食日记记下一餐，小据就能按你的参考目标算出差额和搭配。'
  }
  if (/蛋白/.test(q)) {
    const g = day.gaps.find((x) => x.nutrient === '蛋白质')
    if (g) {
      const food = g.foods[0]
      return food
        ? `今天蛋白质距参考区间下限还差约 ${g.gap} g，按缺口清单加约 ${food.grams} g ${food.name} 就能更接近参考。`
        : `今天蛋白质距参考区间下限还差约 ${g.gap} g，可以在缺口清单里挑一份同类食物。`
    }
    return day.protein !== null
      ? `今天蛋白质约 ${day.protein} g，已在参考区间内或已高于区间下限，可以作为今天的记录参考。`
      : '今天的记录还没有匹配到成分表，换用食物库里的条目就能看到蛋白质汇总。'
  }
  if (/钠|盐/.test(q)) {
    if (day.sodium === null) return '今天的记录还没有匹配到成分表，换用食物库里的条目就能看到钠汇总。'
    const top = day.topSodium[0]
    if (day.sodium > profile.sodiumMax) {
      return `今天钠 ${day.sodium} mg，比参考上限多 ${day.sodium - profile.sodiumMax} mg${top ? `，主要来自 ${top.name}（约 ${top.mg} mg）` : ''}。下一餐可以优先选清淡一些的搭配。`
    }
    return `今天钠 ${day.sodium} mg，距参考上限还有 ${profile.sodiumMax - day.sodium} mg${top ? `；主要来自 ${top.name}（约 ${top.mg} mg）` : ''}。`
  }
  if (/纤维|蔬菜|水果|粗粮/.test(q)) {
    const g = day.gaps.find((x) => x.nutrient === '膳食纤维')
    if (g) {
      const food = g.foods[0]
      return `今天膳食纤维距参考值 ${profile.fiberTarget} g 还差约 ${g.gap} g${food ? `，可以先参考 ${food.grams} g ${food.name}，再搭配全谷、杂豆与蔬果` : '，可以搭配全谷、杂豆与蔬果'}。`
    }
    return day.fiber !== null
      ? `今天膳食纤维约 ${day.fiber} g，已到参考值 ${profile.fiberTarget} g。`
      : '今天的记录还没有匹配到成分表，换用食物库里的条目就能看到膳食纤维汇总。'
  }
  if (/能量|热量|千卡|卡/.test(q)) {
    if (profile.energy === null) return `今天已记录约 ${day.kcal} kcal，当前按通用膳食参考对照。`
    const diff = profile.energy - day.kcal
    return diff >= 0
      ? `今天已记录 ${day.kcal} kcal，距每日参考 ${profile.energy} kcal 还可以摄入约 ${diff} kcal，可以按缺口清单安排下一餐。`
      : `今天已记录 ${day.kcal} kcal，比每日参考 ${profile.energy} kcal 多 ${-diff} kcal，可以作为今天的记录参考。`
  }
  if (/晚餐|午餐|早餐|搭配|怎么吃|吃什么/.test(q)) {
    const gap = day.gaps[0]
    if (gap && gap.foods[0]) {
      return `可以结合缺口清单安排下一餐：先补还差得较多的${gap.nutrient}，参考 ${gap.foods[0].grams} g ${gap.foods[0].name}，再搭配主食与蔬果。`
    }
    return '今天已记录的营养素都在参考区间内，下一餐按平时份量搭配主食、蛋白类食物与蔬果即可。'
  }
  if (/BMI|体重|身高/.test(q)) {
    return profile.energy
      ? `当前参考区间为 ${profile.bmiBand ?? '未填'}，每日能量参考 ${profile.energy} kcal；可以到身体档案调整活动量与目标，参考会同步更新。`
      : '身高体重填好后就能看到 BMI 参考区间；补充年龄、性别与活动量还会生成每日能量参考。'
  }
  return '先看上面的解读和缺口清单；记入新的一餐后，小据会按最新记录重新生成分析。'
}

export function localAnalysis(payload: AnalyzePayload): AnalyzeResult {
  const { profile, day, week } = payload
  const energy = profile.energy
  const items = day.items

  let headline: string
  if (items === 0) {
    headline = energy ? '记下一餐，小据帮你算差额' : '先记一餐，开始今日分析'
  } else if (energy === null) {
    headline = `今天已记录 ${day.kcal} kcal`
  } else {
    const diff = energy - day.kcal
    if (diff > energy * 0.08) headline = `能量还有 ${diff} kcal 空间`
    else if (diff < -energy * 0.08) headline = `今天能量比参考目标多 ${-diff} kcal`
    else headline = '今天的能量接近参考目标'
  }

  let summary: string
  if (items === 0) {
    summary = energy
      ? `你的每日能量参考是 ${energy} kcal。把三餐记进饮食日记，小据会按蛋白质、脂肪、碳水、膳食纤维与钠逐项对照，并给出可以补上的食物与份量。`
      : '把三餐记进饮食日记，小据会按能量、蛋白质、脂肪、碳水、膳食纤维与钠逐项对照，并给出搭配建议。'
  } else if (energy === null) {
    summary = `按 ${items} 条记录汇总，今天摄入约 ${day.kcal} kcal${day.protein !== null ? `、蛋白质 ${day.protein} g` : ''}${day.sodium !== null ? `、钠 ${day.sodium} mg` : ''}，当前按通用膳食参考对照。`
  } else {
    const diff = energy - day.kcal
    const tail = diff > energy * 0.08 ? `距能量参考还有 ${diff} kcal 空间。` : diff < -energy * 0.08 ? `比能量参考多 ${-diff} kcal。` : '能量接近参考目标。'
    summary = `按 ${items} 条记录汇总：能量 ${day.kcal} kcal（参考 ${energy} kcal），蛋白质 ${day.protein ?? '未匹配'} g，钠 ${day.sodium ?? '未匹配'} mg。${tail}`
  }

  const insights: AnalyzeInsight[] = []
  if (items === 0) {
    const targetBits = [
      energy ? `每日能量参考 ${energy} kcal` : '',
      profile.protein ? `蛋白质 ${profile.protein[0]}–${profile.protein[1]} g` : '',
      `钠 ≤ ${profile.sodiumMax} mg`,
      `膳食纤维 ${profile.fiberTarget} g`,
    ].filter(Boolean)
    insights.push({ title: '身体参考已就绪', text: `${targetBits.join('，')}；记一餐后小据会逐项对照。` })
    insights.push({ title: '从一餐开始', text: '在饮食日记选一种食物并填入克数，小据会汇总能量、蛋白质、脂肪、碳水、膳食纤维与钠。' })
  } else {
    const proteinGap = day.gaps.find((g) => g.nutrient === '蛋白质')
    const range = profile.protein
    if (proteinGap) {
      const food = proteinGap.foods[0]
      insights.push({
        title: '蛋白质还可以补一补',
        text: food
          ? `距参考区间下限还差约 ${proteinGap.gap} g，下一餐可参考 ${food.grams} g ${food.name} 或同类食物。`
          : `距参考区间下限还差约 ${proteinGap.gap} g，可以在缺口清单里挑一份同类食物。`,
      })
    } else if (day.protein !== null && range) {
      if (day.protein > range[1]) {
        insights.push({ title: '蛋白质已有记录', text: `今天蛋白质约 ${day.protein} g，比参考区间上限 ${range[1]} g 多 ${fmtNum(day.protein - range[1])} g。` })
      } else {
        insights.push({ title: '蛋白质在参考区间内', text: `今天蛋白质约 ${day.protein} g，处于参考区间 ${range[0]}–${range[1]} g 内。` })
      }
    } else if (day.protein !== null) {
      insights.push({ title: '蛋白质已有记录', text: `今天蛋白质约 ${day.protein} g，补充年龄与活动量后可对照克数区间。` })
    }

    if (day.sodium !== null) {
      const topNa = day.topSodium[0]
      if (day.sodium > profile.sodiumMax) {
        insights.push({
          title: '钠的参考对照',
          text: `今天钠 ${day.sodium} mg，比参考上限多 ${day.sodium - profile.sodiumMax} mg${topNa ? `，主要来自 ${topNa.name}（约 ${topNa.mg} mg）` : ''}；下一餐可以优先选清淡一些的搭配。`,
        })
      } else {
        insights.push({
          title: '钠还有参考空间',
          text: `钠 ${day.sodium} mg，距参考上限还有 ${profile.sodiumMax - day.sodium} mg${topNa ? `；今天主要来自 ${topNa.name}（约 ${topNa.mg} mg）` : '。'}`,
        })
      }
    }

    const fiberGap = day.gaps.find((g) => g.nutrient === '膳食纤维')
    if (fiberGap) {
      const food = fiberGap.foods[0]
      insights.push({
        title: '膳食纤维还差一点',
        text: food
          ? `距参考值 ${profile.fiberTarget} g 还差约 ${fiberGap.gap} g，可以先参考 ${food.grams} g ${food.name}，再搭配全谷、杂豆与蔬果。`
          : `距参考值 ${profile.fiberTarget} g 还差约 ${fiberGap.gap} g，可以搭配全谷、杂豆与蔬果。`,
      })
    } else if (day.fiber !== null) {
      insights.push({ title: '膳食纤维已到参考值', text: `今天膳食纤维约 ${day.fiber} g，已达到参考值 ${profile.fiberTarget} g。` })
    }

    if (day.topEnergy[0]) {
      const top = day.topEnergy[0]
      insights.push({
        title: '今日能量来源',
        text: `今天能量主要来自 ${top.name}（约 ${top.kcal} kcal，占 ${day.kcal > 0 ? Math.round((top.kcal / day.kcal) * 100) : 0}%）；钠来源可在下方饮食结构里查看。`,
      })
    }

    if (week.recordedDays >= 2 && week.avgKcal !== null) {
      insights.push({
        title: '本周小记',
        text: `最近 7 天有 ${week.recordedDays} 天记录，平均每天约 ${week.avgKcal} kcal${energy ? `（参考 ${energy} kcal）` : ''}。`,
      })
    }

    if (!insights.length && day.protein === null) {
      insights.push({ title: '换一种食物再记', text: '今天记录的食物还不在精选成分表里，换用食物库里的条目就能看到营养汇总。' })
    }
  }

  const actions: AnalyzeAction[] = [
    { label: items === 0 ? '去记一餐' : '更新记录', to: '/diary' },
    { label: '去食物库', to: '/foods' },
    energy === null ? { label: '看身体档案', to: '/profile' } : { label: '问小据', to: '/ask' },
  ]

  const result: AnalyzeResult = {
    headline,
    summary,
    insights: insights.slice(0, 4),
    actions,
  }
  if (payload.question) result.answer = localAnswer(payload)
  return result
}
