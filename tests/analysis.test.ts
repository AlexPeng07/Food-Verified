import { describe, expect, it } from 'vitest'
import type { DiaryEntry } from '../src/lib/models'
import { foodReference } from '../src/lib/seed'
import {
  buildAnalyzePayload,
  buildGapSuggestions,
  buildRows,
  buildWeekStats,
  localAnalysis,
  matchReferenceFood,
  summarizeDay,
  type AnalysisProfile,
} from '../src/lib/analysis'

const FORBIDDEN = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
const NEGATING = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|不负责任|不补\s*0/

function assertClean(text: string) {
  for (const w of FORBIDDEN) expect(text).not.toContain(w)
  expect(NEGATING.test(text)).toBe(false)
}

function refItem(query: string) {
  const hit = foodReference.find((f) => f.query === query)
  if (!hit) throw new Error(`missing food reference: ${query}`)
  return hit
}

function mk(query: string, grams: number) {
  const f = refItem(query)
  return { name: f.name, grams, kcal: Math.round((f.energyKcal * grams) / 100) }
}

const PROFILE: AnalysisProfile = {
  stage: 'adult',
  bmi: 21.5,
  bmiBand: '正常',
  goal: '维持体重',
  activity: '轻度活动（每周 1–3 次）',
  energy: 1800,
  protein: [54, 90],
  fat: [40, 60],
  carb: [225, 293],
  fiber: 25,
  sodiumMax: 2000,
  isMinor: false,
  special: false,
}

const DAY: DiaryEntry = {
  date: '2026-12-14',
  meals: [
    { slot: '早餐', items: [mk('鸡蛋', 100), mk('牛奶', 200)] },
    { slot: '午餐', items: [mk('米饭', 200), mk('方便面', 200)] },
    { slot: '晚餐', items: [mk('燕麦片', 100)] },
    { slot: '加餐', items: [] },
  ],
}

const LOW_DAY: DiaryEntry = {
  date: '2026-12-14',
  meals: [
    { slot: '早餐', items: [mk('鸡蛋', 50), mk('牛奶', 100)] },
    { slot: '午餐', items: [mk('米饭', 100)] },
    { slot: '晚餐', items: [mk('燕麦片', 50)] },
    { slot: '加餐', items: [] },
  ],
}

describe('个性化分析计算层', () => {
  it('食物匹配覆盖完整名称、别名与不存在项', () => {
    expect(matchReferenceFood('米饭（蒸，代表值）')?.query).toBe('米饭')
    expect(matchReferenceFood('豆腐')?.query).toBe('豆腐')
    expect(matchReferenceFood('番茄')?.query).toBe('番茄')
    expect(matchReferenceFood('红薯')?.query).toBe('红薯')
    expect(matchReferenceFood('不存在的美食')).toBeNull()
  })

  it('汇总能量、蛋白质、纤维、钠，并生成餐次分布与主要来源', () => {
    const day = summarizeDay({
      ...DAY,
      meals: DAY.meals.map((m) =>
        m.slot === '加餐' ? { ...m, items: [{ name: '自制神秘料理', grams: 50, kcal: 120 }] } : m,
      ),
    })
    const rice = refItem('米饭')
    const egg = refItem('鸡蛋')
    const milk = refItem('牛奶')
    const noodle = refItem('方便面')
    const oat = refItem('燕麦片')
    const expectKcal = Math.round(rice.energyKcal * 2 + egg.energyKcal + milk.energyKcal * 2 + noodle.energyKcal * 2 + oat.energyKcal)
    expect(day.items).toBe(6)
    expect(day.matched).toBe(5)
    expect(day.kcal).toBe(expectKcal + 120)
    expect(day.unmatched).toContain('自制神秘料理')
    expect(day.protein).toBeCloseTo(
      rice.protein * 2 + egg.protein + milk.protein * 2 + noodle.protein * 2 + oat.protein,
      0,
    )
    expect(day.fiber).toBeGreaterThan(0)
    expect(day.sodium).toBeGreaterThan(2000)
    expect(day.meals.map((m) => m.slot)).toEqual(['早餐', '午餐', '晚餐', '加餐'])
    expect(day.meals.reduce((s, m) => s + m.share, 0)).toBeCloseTo(1, 2)
    expect(day.topEnergy.length).toBeLessThanOrEqual(3)
    expect(day.topEnergy[0].kcal).toBeGreaterThanOrEqual(day.topEnergy[1]?.kcal ?? 0)
    expect(day.topSodium[0].name).toBe('方便面')
    expect(day.topEnergy.every((x) => x.name && x.kcal > 0 && !x.name.includes('（'))).toBe(true)
  })

  it('对照行包含能量、三大营养素、膳食纤维与钠，且不含已移除的添加糖占位', () => {
    const lowRows = buildRows(summarizeDay(LOW_DAY), PROFILE)
    expect(lowRows.map((r) => r.key)).toEqual(['energy', 'protein', 'fat', 'carb', 'fiber', 'sodium'])
    const low = Object.fromEntries(lowRows.map((r) => [r.key, r]))
    expect(low.energy.status).toBe('below')
    expect(low.protein.status).toBe('below')
    expect(low.fiber.gap).toBeGreaterThan(0)
    expect(low.fiber.gapText).toContain('还差')
    expect(low.sodium.status).toBe('in')
    for (const r of lowRows) {
      assertClean(r.gapText)
      assertClean(r.targetText)
    }

    const rich = Object.fromEntries(buildRows(summarizeDay(DAY), PROFILE).map((r) => [r.key, r]))
    expect(rich.sodium.status).toBe('above')
    expect(rich.sodium.gapText).toContain('比参考上限多')
  })

  it('缺口清单给出可执行食物与克数；纤维按 100 g 一份给出参考', () => {
    const day = summarizeDay(LOW_DAY)
    const rows = buildRows(day, PROFILE)
    const suggestions = buildGapSuggestions(rows)
    const keys = suggestions.map((s) => s.key)
    expect(keys).toContain('protein')
    expect(keys).toContain('fiber')
    const protein = suggestions.find((s) => s.key === 'protein')!
    expect(protein.items.length).toBeGreaterThan(0)
    expect(protein.items[0].grams).toBeGreaterThanOrEqual(5)
    expect(protein.items[0].per100).toBeGreaterThan(0)
    const fiber = suggestions.find((s) => s.key === 'fiber')!
    expect(fiber.items.length).toBeGreaterThan(0)
    for (const it of fiber.items) {
      expect(it.grams).toBe(100)
      expect(it.per100).toBeGreaterThan(0)
    }
    assertClean(JSON.stringify(suggestions))
  })

  it('每周小结只按有记录的天数计算平均值', () => {
    const recorded = summarizeDay(DAY)
    const empty = summarizeDay({ date: '2026-12-13', meals: [] })
    const stats = buildWeekStats([recorded, empty], 2000)
    expect(stats.recordedDays).toBe(1)
    expect(stats.avgKcal).toBe(recorded.kcal)
    expect(stats.avgProtein).toBe(recorded.protein)
    expect(stats.sodiumDays).toBe(1)
    expect(stats.sodiumInDays).toBe(0)
    const none = buildWeekStats([empty, empty], 2000)
    expect(none.recordedDays).toBe(0)
    expect(none.avgKcal).toBeNull()
    expect(none.avgProtein).toBeNull()
  })

  it('请求载荷只含汇总数字，支持可选追问并截断超长文字', () => {
    const day = summarizeDay(DAY)
    const stats = buildWeekStats([day], 2000)
    const payload = buildAnalyzePayload(PROFILE, day, stats)
    const text = JSON.stringify(payload)
    expect(text).not.toContain('我自己')
    expect(text).not.toContain('members')
    expect(payload.profile.energy).toBe(1800)
    expect(payload.day.items).toBe(5)
    expect(payload.day.gaps.length).toBeGreaterThan(0)
    expect(payload.day.gaps[0].foods.length).toBeGreaterThan(0)
    expect('question' in payload).toBe(false)

    const asked = buildAnalyzePayload(PROFILE, day, stats, `  晚餐怎么搭配？ ${'啊'.repeat(200)}`)
    expect(asked.question?.length).toBe(120)
    expect(asked.question?.startsWith('晚餐怎么搭配？')).toBe(true)
  })

  it('本地即时解读：有记录时给出解读与缺口建议，追问能得到对应回答', () => {
    const lowPayload = buildAnalyzePayload(PROFILE, summarizeDay(LOW_DAY), buildWeekStats([summarizeDay(LOW_DAY)], 2000))
    const result = localAnalysis(lowPayload)
    expect(result.headline.length).toBeGreaterThan(3)
    expect(result.summary.length).toBeGreaterThan(10)
    expect(result.insights.length).toBeGreaterThanOrEqual(1)
    expect(result.insights.length).toBeLessThanOrEqual(4)
    expect(result.actions.length).toBeGreaterThanOrEqual(2)
    for (const a of result.actions) expect(a.to.startsWith('/')).toBe(true)
    assertClean(JSON.stringify(result))
    expect(result.answer).toBeUndefined()

    const protein = localAnalysis({ ...lowPayload, question: '蛋白质怎么补？' })
    expect(protein.answer).toContain('蛋白质')
    assertClean(protein.answer ?? '')

    const richPayload = buildAnalyzePayload(PROFILE, summarizeDay(DAY), buildWeekStats([summarizeDay(DAY)], 2000))
    const sodium = localAnalysis({ ...richPayload, question: '钠主要来自哪里？' })
    expect(sodium.answer).toContain('钠')
    expect(sodium.answer).toContain('方便面')
    assertClean(sodium.answer ?? '')
    assertClean(JSON.stringify(localAnalysis(richPayload)))
  })

  it('本地即时解读：空记录时引导先记一餐，不虚构摄入数字', () => {
    const empty = summarizeDay({ date: '2026-12-14', meals: [] })
    const stats = buildWeekStats([empty], 2000)
    const payload = buildAnalyzePayload(PROFILE, empty, stats)
    const result = localAnalysis(payload)
    expect(result.headline).toContain('一餐')
    expect(result.insights.length).toBeGreaterThanOrEqual(2)
    expect(result.actions[0].to).toBe('/diary')
    assertClean(JSON.stringify(result))
    const asked = localAnalysis({ ...payload, question: '晚餐怎么搭配？' })
    expect(asked.answer).toContain('还没有饮食记录')
  })
})
