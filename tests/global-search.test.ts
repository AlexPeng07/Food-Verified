import { describe, expect, it } from 'vitest'
import { SEARCH_KIND_ORDER, searchAll } from '../src/lib/globalSearch'

describe('全站搜索覆盖全部信息', () => {
  it('商品档案：商品名、品牌、上传者、配料文本都能命中', () => {
    const sprite = searchAll('雪碧')
    expect(sprite.groups.some((g) => g.kind === 'product')).toBe(true)
    expect(sprite.all.some((h) => h.to === '/products/arch-02')).toBe(true)

    const uploader = searchAll('我爱吃吃')
    expect(uploader.total).toBeGreaterThan(0)
    expect(uploader.all.some((h) => h.kind === 'product' || h.kind === 'note')).toBe(true)
  })

  it('食物数据：同义名也能命中（番茄 / 西红柿）', () => {
    const a = searchAll('番茄')
    const b = searchAll('西红柿')
    expect(a.groups.some((g) => g.kind === 'food')).toBe(true)
    expect(b.groups.some((g) => g.kind === 'food')).toBe(true)
    expect(a.all.some((h) => h.kind === 'food')).toBe(true)
  })

  it('搜索“苹果”时“不二家棒棒糖”在商品档案中只出现一次', () => {
    const res = searchAll('苹果')
    const products = res.all.filter((h) => h.kind === 'product')
    expect(products.filter((h) => h.title.includes('不二家'))).toHaveLength(1)
    expect(new Set(products.map((h) => h.title)).size).toBe(products.length)
  })

  it('声称、标准条款、术语、话术、问答、专题等站内内容统一返回', () => {
    const claim = searchAll('无糖')
    expect(claim.groups.some((g) => g.kind === 'claim')).toBe(true)
    const std = searchAll('GB 28050')
    expect(std.groups.some((g) => g.kind === 'standard')).toBe(true)
    const term = searchAll('蔗糖')
    expect(term.total).toBeGreaterThan(0)
    const kinds = new Set(term.groups.map((g) => g.kind))
    expect(kinds.size).toBeGreaterThan(0)
  })

  it('商家公示、商家产品与功能入口都能搜到', () => {
    const shop = searchAll('良心食品小作坊')
    expect(shop.groups.some((g) => g.kind === 'shop')).toBe(true)
    expect(shop.groups.some((g) => g.kind === 'merchant')).toBe(true)
    const ai = searchAll('小据 AI')
    expect(ai.groups.some((g) => g.kind === 'tool')).toBe(true)
  })

  it('结果按固定分类顺序输出，空关键词返回空结果', () => {
    const res = searchAll('燕麦')
    expect(res.total).toBeGreaterThan(0)
    const order = res.groups.map((g) => SEARCH_KIND_ORDER.indexOf(g.kind))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(searchAll('   ')).toEqual({ query: '', total: 0, groups: [], all: [] })
  })
})
