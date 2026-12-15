import { describe, expect, it } from 'vitest'
import { mascotReactionForToast } from '../src/lib/mascotBus'

describe('小据互动反馈映射', () => {
  it('保存、收藏、发布、清单等正向操作给出对应姿态与正向短句', () => {
    expect(mascotReactionForToast('已收藏：蒙牛 纯牛奶')).toMatchObject({ pose: 'star', tone: 'success' })
    expect(mascotReactionForToast('已发布笔记：Indomie 营多捞面')).toMatchObject({ pose: 'write', tone: 'success' })
    expect(mascotReactionForToast('已加入清单「本周采购」：燕麦片')).toMatchObject({ pose: 'card', tone: 'success' })
    expect(mascotReactionForToast('已记入 今天 午餐：米饭 150 g')).toMatchObject({ pose: 'thumb', tone: 'success' })
    expect(mascotReactionForToast('已生成分享卡')).toMatchObject({ pose: 'idea', tone: 'success' })
  })

  it('报错、取消与导航提示给出合适的安抚或带路反馈', () => {
    expect(mascotReactionForToast('数据存储不可用', 'ochre')).toMatchObject({ pose: 'alert', tone: 'alert' })
    expect(mascotReactionForToast('已取消收藏：蒙牛 纯牛奶')).toMatchObject({ pose: 'think', tone: 'note' })
    expect(mascotReactionForToast('正在打开「商品档案」', 'sand')).toMatchObject({ pose: 'wave', tone: 'info' })
    for (const item of [
      mascotReactionForToast('已收藏：蒙牛 纯牛奶'),
      mascotReactionForToast('已取消收藏：蒙牛 纯牛奶'),
      mascotReactionForToast('数据存储不可用', 'ochre'),
    ]) {
      expect(item.message.length).toBeGreaterThan(4)
      expect(item.message).not.toMatch(/合格|达标|安全|健康|最优|已核验/)
    }
  })
})
