/**
 * 右下角主动建议气泡的展示判定与每页建议牌堆：
 * - 只在明显竖屏的手机式窗口里保持安静；
 * - 只要不是竖屏且放得下气泡（放宽阈值，照顾小窗口/横屏小窗），就主动弹出；
 * - 竖屏但宽度足够（平板竖屏、桌面窄高窗）同样展示，避免本来能展示却不展示；
 * - 每个页面最多生成九条建议，之后不再生成，改为按已生成内容循环展示；跨页面重新开始。
 */
import type { TipPayload } from './tipService'

export interface BubbleViewport {
  w: number
  h: number
}

export const PAGE_TIP_LIMIT = 9

export interface PageTipDeck {
  key: string
  pool: TipPayload[]
  cursor: number
  nextVariant: number
}

export interface AdvancePageTipResult {
  tip: TipPayload
  /** 本次是否新生成了一条；false 表示已满九条，正在循环展示已生成内容 */
  created: boolean
  /** 当前展示条目在 pool 中的下标 */
  index: number
}

/** 进入新页面时创建全新牌堆，首条为页面主建议 */
export function createPageTipDeck(key: string, first: TipPayload): PageTipDeck {
  return { key, pool: [first], cursor: 0, nextVariant: 0 }
}

/**
 * 取当前页面的下一条建议：
 * - 未满九条：按 variant 生成一条新建议加入牌堆并展示；
 * - 已满九条（或本地已无新内容）：不再生成，按已生成内容顺序循环；
 * - 生成器重复返回已有文案时会继续尝试，尽量保证九条各不相同。
 */
export function advancePageTip(
  deck: PageTipDeck,
  generate: (variant: number) => TipPayload,
  limit = PAGE_TIP_LIMIT,
): AdvancePageTipResult {
  if (!deck.pool.length) {
    throw new Error('page tip deck is empty')
  }
  if (deck.pool.length < limit) {
    const seen = new Set(deck.pool.map((t) => t.text))
    for (let tries = 0; tries < 24; tries += 1) {
      deck.nextVariant += 1
      const candidate = generate(deck.nextVariant)
      if (!seen.has(candidate.text)) {
        deck.pool.push(candidate)
        deck.cursor = deck.pool.length - 1
        return { tip: candidate, created: true, index: deck.cursor }
      }
    }
  }
  deck.cursor = (deck.cursor + 1) % deck.pool.length
  return { tip: deck.pool[deck.cursor], created: false, index: deck.cursor }
}

/** 用实时生成结果替换牌堆中指定条目（例如 AI 补全后） */
export function replacePageTip(deck: PageTipDeck, index: number, tip: TipPayload): void {
  if (index >= 0 && index < deck.pool.length) deck.pool[index] = tip
}

const MIN_W = 300
const MIN_H = 300
const PORTRAIT_RATIO = 1.15
const WIDE_ENOUGH_FOR_PORTRAIT = 700

export function canAutoShowBubble(vp: BubbleViewport): boolean {
  if (!vp || !Number.isFinite(vp.w) || !Number.isFinite(vp.h)) return false
  if (vp.w < MIN_W || vp.h < MIN_H) return false
  const clearlyPortrait = vp.h > vp.w * PORTRAIT_RATIO
  if (!clearlyPortrait) return true
  return vp.w >= WIDE_ENOUGH_FOR_PORTRAIT
}

/** 估算气泡在悬浮球上方还是下方更不容易被视口裁掉 */
export function chooseBubbleSide(orbTop: number, orbSize: number, viewportH: number, bubbleH = 190): 'above' | 'below' {
  const spaceAbove = orbTop
  const spaceBelow = viewportH - (orbTop + orbSize)
  if (spaceAbove < bubbleH + 12 && spaceBelow > spaceAbove) return 'below'
  return 'above'
}
