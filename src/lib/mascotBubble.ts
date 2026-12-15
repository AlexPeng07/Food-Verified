/**
 * 右下角主动建议气泡的展示判定与每页建议状态：
 * - 只在明显竖屏的手机式窗口里保持安静；
 * - 只要不是竖屏且放得下气泡（放宽阈值，照顾小窗口/横屏小窗），就主动弹出；
 * - 竖屏但宽度足够（平板竖屏、桌面窄高窗）同样展示，避免本来能展示却不展示；
 * - 本地建议不消耗 token，保持无限轮换；只有消耗 token 的 AI 建议才设每页上限，
 *   达到上限后不再生成，改为循环展示此前已生成的 AI 建议；跨页面重新开始计算。
 */
import type { TipPayload } from './tipService'

export interface BubbleViewport {
  w: number
  h: number
}

const MIN_W = 300
const MIN_H = 300
const PORTRAIT_RATIO = 1.15
const WIDE_ENOUGH_FOR_PORTRAIT = 700

/** 每页最多消耗 token 生成的 AI 建议条数（本地建议不受此限制） */
export const PAGE_AI_TIP_LIMIT = 9

export interface PageTipSession {
  key: string
  /** 本地建议轮换序号：无限递增，由 localTip 按本地建议池循环 */
  localVariant: number
  /** 已消耗 token 生成的 AI 建议（按生成顺序去重保存） */
  aiPool: TipPayload[]
  /** 本页已消耗 token 的 AI 建议条数（含首屏实时建议） */
  aiUsed: number
  /** 达到上限后循环展示已生成 AI 建议的游标，-1 表示尚未开始循环 */
  aiCursor: number
}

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

/** 进入新页面时重置本页建议状态，跨页面重新开始计算 */
export function createPageTipSession(key: string): PageTipSession {
  return { key, localVariant: 0, aiPool: [], aiUsed: 0, aiCursor: -1 }
}

/** 本地建议轮换：不消耗 token、不限条数，可一直循环下去 */
export function nextLocalVariant(session: PageTipSession): number {
  session.localVariant += 1
  return session.localVariant
}

export function canGenerateAiTip(session: PageTipSession): boolean {
  return session.aiUsed < PAGE_AI_TIP_LIMIT
}

/** 记录一条消耗 token 生成的 AI 建议；达到每页上限后返回 false，不再生成 */
export function recordAiTip(session: PageTipSession, tip: TipPayload): boolean {
  if (!canGenerateAiTip(session)) return false
  session.aiUsed += 1
  const existing = session.aiPool.findIndex((t) => t.text === tip.text)
  if (existing >= 0) session.aiPool[existing] = tip
  else session.aiPool.push(tip)
  return true
}

/** 达到每页上限后，不再生成新 AI 建议，按已生成内容顺序循环展示 */
export function replayAiTip(session: PageTipSession, fallback: TipPayload): TipPayload {
  if (!session.aiPool.length) return fallback
  session.aiCursor = (session.aiCursor + 1) % session.aiPool.length
  return session.aiPool[session.aiCursor]
}
