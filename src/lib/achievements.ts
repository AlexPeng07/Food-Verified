/**
 * 成就徽章 —— 全部由真实使用记录推导，用户端与目标挑战页共用同一套判定。
 * 记录项：
 * - 核验历史（第一次核验）
 * - 饮食日记连续天数（连续 3/7 天记录）
 * - 查看过的成分/添加剂词条（词条探索者）
 * - 查看配料表/商品报告的次数（配料表读者）
 * - 保存的分享卡次数（分享一张卡）
 * - 商家端完成过产品与自查/版本留痕（第一次自查）
 * - 挑战窗口内每天都有饮食记录或已记录满 7 天（挑战完成）
 */
import {
  getDiary,
  listClaimKeeps,
  listDiaryDates,
  listGoals,
  listHistory,
  listProducts,
  listVersions,
} from './models'
import { badges, challenges } from './seed'
import { readKV, writeKV } from './store'

export type BadgeState = 'lit' | 'off'

export interface BadgeInput {
  historyCount: number
  diaryStreak: number
  termCount: number
  labelViews: number
  shareCount: number
  merchantChecked: boolean
  goalDone: boolean
}

const TERMS_KEY = 'progress:terms'
const LABEL_VIEWS_KEY = 'progress:labelViews'
const SHARE_CARDS_KEY = 'progress:shareCards'

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  const next = new Date(y, m - 1, d + delta)
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`
}

function longestStreak(dates: string[]): number {
  const set = new Set(dates)
  let best = 0
  for (const d of set) {
    if (set.has(addDays(d, -1))) continue
    let len = 0
    let cur = d
    while (set.has(cur)) {
      len += 1
      cur = addDays(cur, 1)
    }
    if (len > best) best = len
  }
  return best
}

function hasDiaryItems(date: string): boolean {
  return getDiary(date).meals.some((m) => m.items.length > 0)
}

function goalCompleted(): boolean {
  const goals = listGoals()
  return goals.some((g) => {
    const ch = challenges.find((c) => c.id === g.goalId)
    if (!ch) return false
    if (g.days.length >= ch.days) return true
    return Array.from({ length: ch.days }, (_, i) => addDays(g.startedAt, i)).every(hasDiaryItems)
  })
}

/** 纯函数判定，便于测试与复用 */
export function evaluateBadges(input: BadgeInput): Record<string, boolean> {
  return {
    'b-first-scan': input.historyCount >= 1,
    'b-3days': input.diaryStreak >= 3,
    'b-7days': input.diaryStreak >= 7,
    'b-10terms': input.termCount >= 10,
    'b-first-audit': input.merchantChecked,
    'b-share': input.shareCount >= 1,
    'b-goal': input.goalDone,
    'b-20labels': input.labelViews >= 20,
  }
}

export function readBadgeInput(): BadgeInput {
  const terms = readKV<string[]>(TERMS_KEY, [])
  const labelViews = Number(readKV<number>(LABEL_VIEWS_KEY, 0))
  const shareCount = Number(readKV<number>(SHARE_CARDS_KEY, 0))
  const products = listProducts()
  return {
    historyCount: listHistory().length,
    diaryStreak: longestStreak(listDiaryDates()),
    termCount: Array.isArray(terms) ? terms.length : 0,
    labelViews: Number.isFinite(labelViews) ? labelViews : 0,
    shareCount: Number.isFinite(shareCount) ? shareCount : 0,
    merchantChecked: products.length > 0 && (products.some((p) => Boolean(p.public)) || listVersions().length > 0 || listClaimKeeps().length > 0),
    goalDone: goalCompleted(),
  }
}

export function getBadgeStates(): Record<string, BadgeState> {
  const raw = evaluateBadges(readBadgeInput())
  const out: Record<string, BadgeState> = {}
  for (const b of badges) out[b.id] = raw[b.id] ? 'lit' : 'off'
  return out
}

/** 打开配料表 / 商品报告时计数（每进入一次记录一次） */
export function recordLabelView(_productId: string): void {
  const current = Number(readKV<number>(LABEL_VIEWS_KEY, 0))
  writeKV(LABEL_VIEWS_KEY, (Number.isFinite(current) ? current : 0) + 1)
}

/** 查看成分或添加剂词条：同一条词条只记一次 */
export function recordTermView(term: string): void {
  const name = term.trim()
  if (!name) return
  const list = readKV<string[]>(TERMS_KEY, [])
  const safe = Array.isArray(list) ? list : []
  if (safe.includes(name)) return
  writeKV(TERMS_KEY, [name, ...safe].slice(0, 200))
}

/** 生成结论分享卡时计数 */
export function recordShareCard(): void {
  const current = Number(readKV<number>(SHARE_CARDS_KEY, 0))
  writeKV(SHARE_CARDS_KEY, (Number.isFinite(current) ? current : 0) + 1)
}
