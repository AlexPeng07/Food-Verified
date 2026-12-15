import { describe, expect, it } from 'vitest'
import {
  CONSUMER_TOOL_GROUPS,
  ENTRY_TOOL_GROUPS,
  MERCHANT_TOOL_GROUPS,
  countTools,
} from '../src/lib/toolDirectory'

describe('功能目录（入口页功能台 / 用户页身体与实用工具）', () => {
  it('分组与数量：用户端 6 组 43 项，商家组 6 项，入口页共 49 项', () => {
    expect(CONSUMER_TOOL_GROUPS).toHaveLength(6)
    expect(countTools(CONSUMER_TOOL_GROUPS)).toBe(43)
    expect(MERCHANT_TOOL_GROUPS).toHaveLength(1)
    expect(countTools(MERCHANT_TOOL_GROUPS)).toBe(6)
    expect(ENTRY_TOOL_GROUPS).toHaveLength(7)
    expect(countTools(ENTRY_TOOL_GROUPS)).toBe(49)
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
      '/goals',
      '/cook',
      '/lists',
      '/foods',
      '/foods?tab=gi',
      '/foods?tab=purine',
      '/rankings',
      '/exchange',
      '/translate',
      '/compare',
      '/tools?tool=energy',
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
})
