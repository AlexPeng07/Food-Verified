import { describe, expect, it } from 'vitest'
import { canAutoShowBubble, chooseBubbleSide } from '../src/lib/mascotBubble'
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
