/**
 * 小据对话上下文（按需动态加载，避免把种子与规则引擎打进首屏包）。
 * 只汇总身体参考与当天/近 7 天饮食数字（不含姓名等个人信息），供 /api/chat 回答个人问题与给出建议。
 */
import { getDiary, todayStr } from './models'
import { buildAnalyzePayload, buildWeekStats, summarizeDay, type AnalysisProfile, type AnalyzePayload } from './analysis'
import { profileTargets } from './seed'
import { calcProfile, currentMember, EMPTY_EXTRA, readExtra } from '../pages/user/ProfilePage'

function shiftDate(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export function buildMascotContext(): AnalyzePayload | null {
  try {
    const member = currentMember()
    if (!member) return null
    const extra = readExtra(member.id)
    const calc = calcProfile(member, extra || EMPTY_EXTRA)
    if (!calc) return null
    const profile: AnalysisProfile = {
      stage: calc.isMinor ? 'minor' : (extra || EMPTY_EXTRA).special.length > 0 ? 'special' : 'adult',
      bmi: calc.bmi,
      bmiBand: calc.band?.label ?? null,
      goal: calc.goalLabel,
      activity: calc.activityLabel,
      energy: calc.energy,
      protein: calc.protein,
      fat: calc.fat,
      carb: calc.carb,
      fiber: profileTargets.macros.fiberG,
      sodiumMax: profileTargets.macros.sodiumMg,
      isMinor: calc.isMinor,
      special: (extra || EMPTY_EXTRA).special.length > 0,
    }
    const date = todayStr()
    const day = summarizeDay(getDiary(date))
    const weekDays = Array.from({ length: 7 }, (_, i) => summarizeDay(getDiary(shiftDate(date, i - 6))))
    const week = buildWeekStats(weekDays, profile.sodiumMax)
    return buildAnalyzePayload(profile, day, week)
  } catch {
    return null
  }
}
