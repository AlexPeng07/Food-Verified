import { describe, expect, it } from 'vitest'
import { evaluateBadges, type BadgeInput } from '../src/lib/achievements'
import { badges } from '../src/lib/seed'

const EMPTY: BadgeInput = {
  historyCount: 0,
  diaryStreak: 0,
  termCount: 0,
  labelViews: 0,
  shareCount: 0,
  merchantChecked: false,
  goalDone: false,
}

describe('成就徽章判定', () => {
  it('覆盖全部种子徽章且空记录时全部未点亮', () => {
    const states = evaluateBadges(EMPTY)
    expect(Object.keys(states).sort()).toEqual(badges.map((b) => b.id).sort())
    expect(Object.values(states).every((v) => v === false)).toBe(true)
  })

  it('达到阈值边界时正确点亮', () => {
    const states = evaluateBadges({
      historyCount: 1,
      diaryStreak: 7,
      termCount: 10,
      labelViews: 20,
      shareCount: 1,
      merchantChecked: true,
      goalDone: true,
    })
    expect(Object.values(states).every((v) => v === true)).toBe(true)

    const near = evaluateBadges({
      ...EMPTY,
      historyCount: 1,
      diaryStreak: 6,
      termCount: 9,
      labelViews: 19,
      shareCount: 0,
      merchantChecked: false,
      goalDone: false,
    })
    expect(near['b-first-scan']).toBe(true)
    expect(near['b-7days']).toBe(false)
    expect(near['b-3days']).toBe(true)
    expect(near['b-10terms']).toBe(false)
    expect(near['b-20labels']).toBe(false)
    expect(near['b-share']).toBe(false)
    expect(near['b-first-audit']).toBe(false)
    expect(near['b-goal']).toBe(false)
  })
})
