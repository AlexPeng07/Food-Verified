/**
 * 右下角主动建议气泡的展示判定：
 * - 只在明显竖屏的手机式窗口里保持安静；
 * - 只要不是竖屏且放得下气泡（放宽阈值，照顾小窗口/横屏小窗），就主动弹出；
 * - 竖屏但宽度足够（平板竖屏、桌面窄高窗）同样展示，避免本来能展示却不展示。
 */
export interface BubbleViewport {
  w: number
  h: number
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
