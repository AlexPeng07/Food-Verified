import { describe, expect, it } from 'vitest'
import {
  canAutoShowBubble,
  canGenerateAiTip,
  chooseBubbleSide,
  createPageTipSession,
  nextLocalVariant,
  PAGE_AI_TIP_LIMIT,
  recordAiTip,
  replayAiTip,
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

  it('本地建议结合记录数量、核验数量、时段与商家公示进度生成更贴合的内容', () => {
    const facts = '未填身高体重；核验记录 12 条；今日已记 3 条、约 620 kcal'
    const userTexts = Array.from({ length: 24 }, (_, i) => localTip('user', '/home', facts, i + 1).text)
    expect(userTexts.some((t) => t.includes('3 条') && t.includes('620 kcal'))).toBe(true)
    expect(userTexts.some((t) => t.includes('12 条核验记录'))).toBe(true)
    expect(userTexts.some((t) => /早上先把第一餐|午饭前后|下午想找点吃的|晚饭前把想买的|把今天的记录补齐/.test(t))).toBe(true)
    expect(userTexts.every((t) => t.length <= 40)).toBe(true)
    expect(userTexts.every((t) => !/合格|达标|认证|安全|健康|放心吃|已核验|推荐购买|最优/.test(t))).toBe(true)

    const merchantFacts = '已选业态；产品 5 件；已公示 2 件'
    const merchantTexts = Array.from({ length: 18 }, (_, i) => localTip('merchant', '/merchant', merchantFacts, i + 1).text)
    expect(merchantTexts.some((t) => t.includes('5 件') && t.includes('2 件'))).toBe(true)
    expect(merchantTexts.every((t) => t.length <= 40)).toBe(true)
    expect(merchantTexts.every((t) => !/合格|达标|认证|安全|健康|放心吃|已核验|推荐购买|最优/.test(t))).toBe(true)
  })
})

describe('本地建议无限轮换与 AI 建议每页限额', () => {
  it('本地建议不消耗 token、不设条数上限，按本地建议池持续轮换', () => {
    const facts = '已填身高体重；核验记录 10 条；今日已记 5 条'
    const session = createPageTipSession('user|/home')
    const seen: string[] = []
    for (let i = 0; i < 48; i += 1) {
      const variant = nextLocalVariant(session)
      expect(variant).toBe(i + 1)
      seen.push(localTip('user', '/home', facts, variant).text)
    }
    expect(session.localVariant).toBe(48)
    // 超过九条后仍继续轮换：先跑完整个本地建议池（大于九条），再从头循环
    const cycleStart = seen.indexOf(seen[0], 1)
    expect(cycleStart).toBeGreaterThan(9)
    expect(new Set(seen.slice(0, cycleStart)).size).toBe(cycleStart)
    for (let i = 0; i < seen.length - cycleStart; i += 1) {
      expect(seen[cycleStart + i]).toBe(seen[i])
    }
  })

  it('消耗 token 的 AI 建议每页最多九条，满额后按已生成内容循环', () => {
    const session = createPageTipSession('user|/home')
    const makeAi = (i: number) => ({
      text: `AI 实时建议 ${i}：去今日分析看看今天的营养分布。`,
      pose: 'think',
      cta: '看今日分析',
      to: '/analysis',
      source: 'ai' as const,
    })
    expect(canGenerateAiTip(session)).toBe(true)
    for (let i = 1; i <= PAGE_AI_TIP_LIMIT; i += 1) {
      expect(recordAiTip(session, makeAi(i))).toBe(true)
    }
    expect(session.aiUsed).toBe(9)
    expect(session.aiPool).toHaveLength(9)
    expect(canGenerateAiTip(session)).toBe(false)
    expect(recordAiTip(session, makeAi(10))).toBe(false)
    expect(session.aiUsed).toBe(9)

    const fallback = localTip('user', '/home', '已填身高体重', 0)
    const loop: string[] = []
    for (let i = 0; i < 10; i += 1) {
      loop.push(replayAiTip(session, fallback).text)
    }
    expect(loop.slice(0, 9)).toEqual(Array.from({ length: 9 }, (_, i) => makeAi(i + 1).text))
    expect(loop[9]).toBe(makeAi(1).text)
  })

  it('跨页面重新开始计算，AI 额度与已生成内容不沿用上一页', () => {
    const home = createPageTipSession('user|/home')
    for (let i = 0; i < PAGE_AI_TIP_LIMIT; i += 1) {
      recordAiTip(home, { text: `首页 AI 建议 ${i}`, pose: 'wave', cta: '去用户页', to: '/home', source: 'ai' })
    }
    expect(canGenerateAiTip(home)).toBe(false)
    nextLocalVariant(home)
    nextLocalVariant(home)

    const diary = createPageTipSession('user|/diary')
    expect(diary.aiUsed).toBe(0)
    expect(diary.aiPool).toHaveLength(0)
    expect(diary.localVariant).toBe(0)
    expect(canGenerateAiTip(diary)).toBe(true)
  })

  it('AI 文案重复时不重复堆积但计入额度；没有 AI 记录时平稳回落本地', () => {
    const session = createPageTipSession('user|/home')
    const dup = { text: '去今日分析看看营养分布。', pose: 'think', cta: '看今日分析', to: '/analysis', source: 'ai' as const }
    recordAiTip(session, dup)
    recordAiTip(session, dup)
    expect(session.aiPool).toHaveLength(1)
    expect(session.aiUsed).toBe(2)
    const fallback = localTip('user', '/home', '已填身高体重', 0)
    expect(replayAiTip(session, fallback).text).toBe(dup.text)
    expect(replayAiTip(session, fallback).text).toBe(dup.text)

    const empty = createPageTipSession('user|/home')
    expect(replayAiTip(empty, fallback).text).toBe(fallback.text)
  })
})
