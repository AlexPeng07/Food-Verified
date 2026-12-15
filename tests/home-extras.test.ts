import { describe, expect, it } from 'vitest'
import { SEARCH_SUGGESTIONS } from '../src/lib/globalSearch'
import { buildResumeItems, HOME_RECENT_LIMIT, HOT_SEARCHES, pushRecentTool } from '../src/lib/homeExtras'

describe('主页增强数据与纯逻辑', () => {
  it('热门搜索词均来自全站搜索已支持的推荐词', () => {
    for (const term of HOT_SEARCHES) {
      expect(SEARCH_SUGGESTIONS).toContain(term)
    }
  })

  it('最近使用的工具置顶、按路径去重并限制条数', () => {
    const base = Array.from({ length: 6 }, (_, i) => ({
      to: `/tools?tool=t${i}`,
      title: `工具 ${i}`,
      icon: 'wrench' as const,
      group: '实用小工具',
    }))
    const updated = pushRecentTool(base, { to: '/scan', title: '拍照核验', icon: 'camera', group: '核验与档案' })
    expect(updated).toHaveLength(HOME_RECENT_LIMIT)
    expect(updated[0].to).toBe('/scan')

    const moved = pushRecentTool(updated, base[2])
    expect(moved[0].to).toBe(base[2].to)
    expect(moved.filter((x) => x.to === base[2].to)).toHaveLength(1)
    expect(moved).toHaveLength(HOME_RECENT_LIMIT)
  })

  it('接着上次按本机数据顺序生成，商家只有业态时回落到建档入口', () => {
    expect(buildResumeItems({})).toEqual([])

    const items = buildResumeItems({
      latestHistory: { id: 'arch-01', name: '示例商品' },
      todayItems: [{ kcal: 320 }, { kcal: 180.4 }],
      hasProfile: true,
      profileComplete: false,
      productCount: 2,
      publicCount: 1,
    })
    expect(items.map((x) => x.to)).toEqual(['/result/arch-01', '/analysis', '/profile', '/merchant'])
    expect(items[1].title).toContain('已记 2 条')
    expect(items[1].title).toContain('500 kcal')
    expect(items[3].title).toContain('已公示 1 件')
    expect(items.every((x) => x.to.startsWith('/') && x.title && x.meta)).toBe(true)
    expect(items.every((x) => !/合格|达标|认证|安全|健康|放心吃|已核验|推荐购买|最优/.test(`${x.kicker}${x.title}${x.meta}`))).toBe(
      true,
    )

    const merchantOnly = buildResumeItems({ hasBusiness: true })
    expect(merchantOnly).toHaveLength(1)
    expect(merchantOnly[0].to).toBe('/merchant/products/new')
  })
})
