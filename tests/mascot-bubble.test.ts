import { describe, expect, it } from 'vitest'
import {
  advancePageTip,
  canAutoShowBubble,
  chooseBubbleSide,
  createPageTipDeck,
  PAGE_TIP_LIMIT,
  replacePageTip,
} from '../src/lib/mascotBubble'
import { localTip } from '../src/lib/tipService'

describe('主动建议气泡展示判定', () => {
  it('手机竖屏不自动弹出，横屏与非竖屏窗口放得下就展示', () => {
    expect(canAutoShowBubble({ w: 390, h: 844 })).toBe(false)
    expect(canAutoShowBubble({ w: 375, h: 667 })).toBe(false)
    expect(canAutoShowBubble({ w: 480, h: 800 })).toBe(false)
    expect(canAutoShowBubble({ w: 667, h: 375 })).toBe(true)
    expect(canAutoShowBubble({ w: 640, h: 360 })).toBe(true)
    expect(canAutoShowBubble({ w: 800, h: 600 })).toBe(true)
    expect(canAutoShowBubble({ w: 500, h: 560 })).toBe(true)
  })

  it('小窗口判定放宽：接近方形或宽度足够的竖屏窗口也展示', () => {
    expect(canAutoShowBubble({ w: 320, h: 320 })).toBe(true)
    expect(canAutoShowBubble({ w: 500, h: 560 })).toBe(true)
    expect(canAutoShowBubble({ w: 768, h: 1024 })).toBe(true)
    expect(canAutoShowBubble({ w: 1024, h: 1366 })).toBe(true)
    expect(canAutoShowBubble({ w: 260, h: 200 })).toBe(false)
    expect(canAutoShowBubble({ w: 320, h: 480 })).toBe(false)
  })

  it('气泡按上下可用空间选择方向，避免小窗口裁切', () => {
    expect(chooseBubbleSide(40, 68, 800)).toBe('below')
    expect(chooseBubbleSide(500, 68, 600)).toBe('above')
    expect(chooseBubbleSide(300, 68, 400)).toBe('above')
  })
})

describe('本地建议轮换', () => {
  it('variant=0 保持页面主建议，variant>0 能轮换出不同的跨页面建议', () => {
    const base = localTip('user', '/home', '已填身高体重；核验记录 10 条；今日已记 5 条')
    expect(localTip('user', '/home', '已填身高体重；核验记录 10 条；今日已记 5 条', 0)).toEqual(base)
    const variants = Array.from({ length: 6 }, (_, i) => localTip('user', '/home', '已填身高体重；核验记录 10 条；今日已记 5 条', i + 1))
    expect(new Set(variants.map((v) => v.text)).size).toBeGreaterThanOrEqual(4)
    expect(variants.every((v) => v.to.startsWith('/') && v.to !== '/home')).toBe(true)
    expect(variants.every((v) => !/合格|达标|认证|安全|健康|放心吃|已核验|推荐购买|最优/.test(v.text))).toBe(true)
  })

  it('商家端也能轮换出不同建议且路径合法', () => {
    const facts = '已选业态；产品 5 件；已公示 5 件'
    const list = Array.from({ length: 7 }, (_, i) => localTip('merchant', '/merchant', facts, i + 1))
    expect(new Set(list.map((v) => v.text)).size).toBeGreaterThanOrEqual(4)
    expect(list.every((v) => v.to.startsWith('/merchant'))).toBe(true)
  })
})

describe('每页建议牌堆：九条后循环与跨页面重置', () => {
  it('同一页面生成九条不同建议后停止生成，并循环展示已生成内容', () => {
    const facts = '已填身高体重；核验记录 10 条；今日已记 5 条'
    const first = localTip('user', '/home', facts, 0)
    const deck = createPageTipDeck('user|/home', first)
    let calls = 0
    const generate = (variant: number) => {
      calls += 1
      return localTip('user', '/home', facts, variant)
    }
    const shown: string[] = [first.text]
    for (let i = 1; i < PAGE_TIP_LIMIT; i += 1) {
      const res = advancePageTip(deck, generate)
      expect(res.created).toBe(true)
      shown.push(res.tip.text)
    }
    expect(deck.pool).toHaveLength(9)
    expect(new Set(shown).size).toBe(9)
    expect(calls).toBe(8)

    const loop: string[] = []
    for (let i = 0; i < 10; i += 1) {
      const res = advancePageTip(deck, generate)
      expect(res.created).toBe(false)
      loop.push(res.tip.text)
    }
    expect(calls).toBe(8)
    expect(loop.slice(0, 9)).toEqual(shown)
    expect(loop[9]).toBe(shown[0])
  })

  it('商家端同样能凑满九条且不重复', () => {
    const facts = '已选业态；产品 5 件；已公示 5 件'
    const deck = createPageTipDeck('merchant|/merchant', localTip('merchant', '/merchant', facts, 0))
    for (let i = 1; i < PAGE_TIP_LIMIT; i += 1) {
      const res = advancePageTip(deck, (variant) => localTip('merchant', '/merchant', facts, variant))
      expect(res.created).toBe(true)
    }
    expect(new Set(deck.pool.map((t) => t.text)).size).toBe(9)
    expect(deck.pool.every((t) => t.to.startsWith('/merchant'))).toBe(true)
  })

  it('跨页面重新建牌堆，计数与已生成内容不沿用上一页', () => {
    const facts = '未填身高体重；无核验记录；今日无饮食记录'
    const homeDeck = createPageTipDeck('user|/home', localTip('user', '/home', facts, 0))
    for (let i = 1; i < PAGE_TIP_LIMIT; i += 1) {
      advancePageTip(homeDeck, (variant) => localTip('user', '/home', facts, variant))
    }
    expect(homeDeck.pool).toHaveLength(9)

    const diaryFirst = localTip('user', '/diary', facts, 0)
    const diaryDeck = createPageTipDeck('user|/diary', diaryFirst)
    expect(diaryDeck.pool).toHaveLength(1)
    expect(diaryDeck.pool[0].text).toBe(diaryFirst.text)
    const res = advancePageTip(diaryDeck, (variant) => localTip('user', '/diary', facts, variant))
    expect(res.created).toBe(true)
    expect(diaryDeck.pool).toHaveLength(2)
    expect(diaryDeck.pool.every((t) => t.text !== homeDeck.pool[0].text || t.text === diaryFirst.text)).toBe(true)
  })

  it('AI 实时结果可替换牌堆条目，本地无新内容时平稳循环', () => {
    const first = localTip('user', '/home', '已填身高体重')
    const deck = createPageTipDeck('user|/home', first)
    const aiTip = { text: 'AI 实时建议：先拍一张包装，配料和营养表会自动整理。', pose: 'scan', cta: '拍照录入', to: '/scan', source: 'ai' as const }
    replacePageTip(deck, 0, aiTip)
    expect(deck.pool[0]).toEqual(aiTip)

    const stuck = createPageTipDeck('user|/unknown', first)
    let called = 0
    const res = advancePageTip(stuck, () => {
      called += 1
      return first
    })
    expect(res.created).toBe(false)
    expect(res.tip.text).toBe(first.text)
    expect(called).toBeGreaterThan(0)
  })
})
