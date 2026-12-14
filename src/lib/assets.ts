/**
 * 设计素材接入 —— 只用 design/mascot/v2 与 design/theme/v2 的定稿素材；
 * v1 素材、带印章的图一律不接入。
 */
import paperPatternUrl from '../../design/theme/v2/paper-pattern.jpg'
import clayRenderUrl from '../../design/mascot/v2/clay-render.jpg'

export const ASSETS = {
  paperPattern: paperPatternUrl,
  /** 3D 黏土小据：只用于入口主视觉、分享卡封面，不做 24px 以下图标 */
  clay: clayRenderUrl,
}

export function installPaperPattern(): void {
  document.documentElement.style.setProperty('--paper-pattern', `url("${paperPatternUrl}")`)
}
