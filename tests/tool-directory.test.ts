import { describe, expect, it } from 'vitest'
import {
  CONSUMER_TOOL_GROUPS,
  ENTRY_TOOL_GROUPS,
  MERCHANT_TOOL_GROUPS,
  balancedToolColumns,
  countTools,
} from '../src/lib/toolDirectory'

describe('功能目录（入口页功能台 / 用户页身体与实用工具）', () => {
  it('分组与数量：用户端 6 组 46 项，商家组 6 项，入口页共 52 项', () => {
    expect(CONSUMER_TOOL_GROUPS).toHaveLength(6)
    expect(countTools(CONSUMER_TOOL_GROUPS)).toBe(46)
    expect(MERCHANT_TOOL_GROUPS).toHaveLength(1)
    expect(countTools(MERCHANT_TOOL_GROUPS)).toBe(6)
    expect(ENTRY_TOOL_GROUPS).toHaveLength(7)
    expect(countTools(ENTRY_TOOL_GROUPS)).toBe(52)
    const sizes = Object.fromEntries(CONSUMER_TOOL_GROUPS.map((g) => [g.id, g.items.length]))
    expect(sizes.body).toBe(8)
    expect(sizes.food).toBe(8)
    expect(sizes.tools).toBe(8)
  })

  it('每个入口都有标题、提示与站内路径，且用户端路径不重复', () => {
    const ids = new Set<string>()
    const paths = new Set<string>()
    for (const g of CONSUMER_TOOL_GROUPS) {
      expect(g.id).toBeTruthy()
      expect(g.title).toBeTruthy()
      expect(g.sub).toBeTruthy()
      expect(ids.has(g.id)).toBe(false)
      ids.add(g.id)
      for (const it of g.items) {
        expect(it.title.length).toBeGreaterThanOrEqual(2)
        expect(it.hint?.length ?? 0).toBeGreaterThan(2)
        expect(it.to.startsWith('/')).toBe(true)
        expect(paths.has(it.to)).toBe(false)
        paths.add(it.to)
      }
    }
    for (const key of [
      '/profile',
      '/analysis',
      '/diary',
      '/intake',
      '/weight',
      '/goals',
      '/cook',
      '/lists',
      '/foods',
      '/foods?tab=gi',
      '/foods?tab=purine',
      '/rankings',
      '/energy-ratio',
      '/exchange',
      '/translate',
      '/compare',
      '/tools?tool=energy',
      '/tools?tool=salt',
      '/favorites',
      '/ask',
      '/ai',
      '/search',
      '/shops',
      '/quiz',
      '/me',
    ]) {
      expect(paths.has(key)).toBe(true)
    }
    for (const g of MERCHANT_TOOL_GROUPS) {
      for (const it of g.items) {
        expect(it.to.startsWith('/merchant')).toBe(true)
        expect(it.hint?.length ?? 0).toBeGreaterThan(2)
      }
    }
  })

  it('功能卡网格按宽度与条目数均衡列数，避免落单撑满整行', () => {
    // 桌面常见宽度：6 项排 3 + 3，而不是 5 + 1
    expect(balancedToolColumns(6, 908)).toBe(3)
    expect(balancedToolColumns(6, 730)).toBe(3)
    expect(balancedToolColumns(7, 908)).toBe(4)
    expect(balancedToolColumns(8, 908)).toBe(4)
    expect(balancedToolColumns(12, 908)).toBe(4)
    expect(balancedToolColumns(7, 659)).toBe(4)
    expect(balancedToolColumns(6, 659)).toBe(3)
    // 宽屏放得下 6 列时一行展示
    expect(balancedToolColumns(6, 1090)).toBe(6)
    expect(balancedToolColumns(12, 1090)).toBe(6)
    // 平板与窄屏
    expect(balancedToolColumns(6, 540)).toBe(3)
    expect(balancedToolColumns(7, 540)).toBe(4)
    expect(balancedToolColumns(6, 431)).toBe(3)
    expect(balancedToolColumns(7, 431)).toBe(3)
    expect(balancedToolColumns(6, 322)).toBe(2)
    expect(balancedToolColumns(2, 908)).toBe(2)
    expect(balancedToolColumns(1, 908)).toBe(1)
    expect(balancedToolColumns(6, 0)).toBe(3)
    // 8 项在窄屏放得下 3 列时，优先选能整除的 2 列，排成 2×4 而不是 3+3+2
    expect(balancedToolColumns(8, 431)).toBe(2)
  })

  it('功能台各组在常用宽度下都能排满，不留空格', () => {
    for (const width of [1090, 908, 730, 659, 540, 431, 322]) {
      for (const group of ENTRY_TOOL_GROUPS) {
        const cols = balancedToolColumns(group.items.length, width)
        expect(group.items.length % cols, `${group.id} 在 ${width}px 下 ${group.items.length} 项排 ${cols} 列`).toBe(0)
      }
    }
  })
})
