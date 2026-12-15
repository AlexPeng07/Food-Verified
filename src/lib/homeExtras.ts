/**
 * 主页增强的本地数据与纯逻辑：
 * - 热门搜索词（均来自全站搜索已支持的推荐词）；
 * - 最近使用的工具（本机保存，最多 6 条）；
 * - 基于本机记录的「接着上次」快捷条（按核验历史、今日饮食、身体档案、商家自查顺序生成）。
 */
import type { FeatureIconName } from '../components/Icons'
import { getBusiness, getDiary, getProfile, listHistory, listProducts, todayStr } from './models'
import { isOnboardingDone } from './onboarding'
import { readKV, writeKV } from './store'

export const HOT_SEARCHES = ['无糖', '低钠', '高蛋白', '阿斯巴甜'] as const

export const HOME_RECENT_KEY = 'home:recent-tools'
export const HOME_RECENT_LIMIT = 6

export interface RecentTool {
  to: string
  title: string
  icon: FeatureIconName
  group: string
}

/** 纯函数：把最近使用的工具置顶、按 to 去重并截断到上限 */
export function pushRecentTool(list: RecentTool[], item: RecentTool, limit = HOME_RECENT_LIMIT): RecentTool[] {
  const next = [item, ...list.filter((x) => x.to !== item.to)]
  return next.slice(0, Math.max(1, limit))
}

export function listRecentTools(): RecentTool[] {
  const raw = readKV<unknown>(HOME_RECENT_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x): x is RecentTool => {
      if (!x || typeof x !== 'object') return false
      const t = x as Record<string, unknown>
      return (
        typeof t.to === 'string' &&
        t.to.startsWith('/') &&
        typeof t.title === 'string' &&
        typeof t.icon === 'string' &&
        typeof t.group === 'string'
      )
    })
    .slice(0, HOME_RECENT_LIMIT)
}

export function rememberRecentTool(item: RecentTool): RecentTool[] {
  const next = pushRecentTool(listRecentTools(), item)
  writeKV(HOME_RECENT_KEY, next)
  return next
}

export interface ResumeItem {
  to: string
  icon: FeatureIconName
  kicker: string
  title: string
  meta: string
}

export interface ResumeInput {
  latestHistory?: { id: string; name: string } | null
  todayItems?: { kcal?: number }[]
  hasProfile?: boolean
  profileComplete?: boolean
  productCount?: number
  publicCount?: number
  hasBusiness?: boolean
}

/** 纯函数：按本机汇总数据生成“接着上次”快捷条，无数据时返回空数组 */
export function buildResumeItems(input: ResumeInput): ResumeItem[] {
  const items: ResumeItem[] = []

  if (input.latestHistory) {
    items.push({
      to: `/result/${input.latestHistory.id}`,
      icon: 'history',
      kicker: '接着上次核验',
      title: input.latestHistory.name,
      meta: '回看配料、营养表与逐条结论',
    })
  }

  const todayItems = input.todayItems ?? []
  if (todayItems.length > 0) {
    const kcal = Math.round(
      todayItems.reduce((sum, it) => sum + (typeof it?.kcal === 'number' && Number.isFinite(it.kcal) ? it.kcal : 0), 0),
    )
    items.push({
      to: '/analysis',
      icon: 'notepad',
      kicker: '今日饮食',
      title: `已记 ${todayItems.length} 条 · 约 ${kcal} kcal`,
      meta: '看看今天的能量与营养对照',
    })
  }

  if (input.hasProfile && !input.profileComplete) {
    items.push({
      to: '/profile',
      icon: 'human',
      kicker: '身体档案',
      title: '补全身高体重',
      meta: '填好后搭配参考会更贴合',
    })
  }

  const productCount = input.productCount ?? 0
  if (productCount > 0) {
    items.push({
      to: '/merchant',
      icon: 'shop',
      kicker: '商家自查',
      title: `${productCount} 件产品 · 已公示 ${input.publicCount ?? 0} 件`,
      meta: '继续自查、修正与公示',
    })
  } else if (input.hasBusiness) {
    items.push({
      to: '/merchant/products/new',
      icon: 'shop',
      kicker: '商家自查',
      title: '继续完成产品建档',
      meta: '建档后就能跑三项自查',
    })
  }

  return items.slice(0, 4)
}

export function readResumeItems(): ResumeItem[] {
  const userReady = isOnboardingDone('user')
  const merchantReady = isOnboardingDone('merchant')
  const history = userReady ? listHistory() : []
  const profile = userReady ? getProfile() : null
  const productsRaw = merchantReady ? listProducts() : []
  const products = Array.isArray(productsRaw) ? productsRaw : []
  const members = Array.isArray(profile?.members) ? profile.members : []
  const meals = userReady ? getDiary(todayStr())?.meals : undefined
  const todayItems = Array.isArray(meals)
    ? meals.flatMap((m) => (m && Array.isArray(m.items) ? m.items : []))
    : []
  return buildResumeItems({
    latestHistory: history[0] ? { id: history[0].id, name: history[0].name } : null,
    todayItems,
    hasProfile: members.length > 0,
    profileComplete: members.some((m) => Boolean(m.heightCm && m.weightKg)),
    productCount: products.length,
    publicCount: products.filter((p) => p.public).length,
    hasBusiness: merchantReady && Boolean(getBusiness()),
  })
}
