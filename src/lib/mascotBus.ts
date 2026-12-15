/**
 * 小据全站互动反馈总线：
 * 任何保存 / 收藏 / 发布 / 报错 / 跳转等操作都可以通知悬浮小据做出姿态与短句反馈。
 */
import type { MascotFace, MascotPose } from '../components/Mascot'
import { uid } from './store'

export type MascotReactionTone = 'success' | 'info' | 'alert' | 'note'

export interface MascotReaction {
  id: string
  pose: MascotPose
  face?: MascotFace
  message: string
  tone: MascotReactionTone
}

const REACTION_EVENT = 'fv:mascot-react'

export function mascotReact(input: Omit<MascotReaction, 'id'>): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<MascotReaction>(REACTION_EVENT, { detail: { ...input, id: uid() } }))
}

export function subscribeMascotReaction(handler: (reaction: MascotReaction) => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<MascotReaction>).detail
    if (detail && typeof detail.message === 'string') handler(detail)
  }
  window.addEventListener(REACTION_EVENT, listener)
  return () => window.removeEventListener(REACTION_EVENT, listener)
}

/** 根据轻提示内容推断小据的反馈姿态与短句，让全站每个 toast 都有吉祥物回应 */
export function mascotReactionForToast(text: string, toastTone: 'moss' | 'ochre' | 'sand' = 'moss'): Omit<MascotReaction, 'id'> {
  const t = text.trim()
  if (toastTone === 'ochre' || /失败|错误|不可用|损坏|打不开|不存在/.test(t)) {
    return { pose: 'alert', face: 'alert', message: '这里有点卡住，我帮你标出来啦。', tone: 'alert' }
  }
  if (/已取消收藏|已移除|已删除|已清空|已退出/.test(t)) {
    return { pose: 'think', face: 'think', message: '已经更新好了，随时可以再来。', tone: 'note' }
  }
  if (/正在打开/.test(t)) {
    return { pose: 'wave', face: 'happy', message: '跟我来，我陪你过去。', tone: 'info' }
  }
  if (/已收藏/.test(t)) {
    return { pose: 'star', face: 'happy', message: '收进收藏夹啦，想再看随时叫我。', tone: 'success' }
  }
  if (/已发布|已保存笔记/.test(t)) {
    return { pose: 'write', face: 'happy', message: '写完啦，这条会挂在商品下面。', tone: 'success' }
  }
  if (/已导入|已导出|备份/.test(t)) {
    return { pose: 'card', face: 'happy', message: '数据整理好了，我替你收着。', tone: 'success' }
  }
  if (/已加入.*清单|已加入清单/.test(t)) {
    return { pose: 'card', face: 'happy', message: '写进清单啦，买的时候记得勾一下。', tone: 'success' }
  }
  if (/已生成/.test(t)) {
    return { pose: 'idea', face: 'happy', message: '做好啦，看看合不合心意。', tone: 'success' }
  }
  if (/已记入|已记下|已保存|已添加|已新建|已完成|已更新|已压缩/.test(t)) {
    return { pose: 'thumb', face: 'happy', message: '记下来了，这一步完成！', tone: 'success' }
  }
  if (toastTone === 'sand') {
    return { pose: 'point', face: 'wink', message: '看这里，我带你继续。', tone: 'info' }
  }
  return { pose: 'wave', face: 'happy', message: '收到，我在这里陪着你。', tone: 'info' }
}
