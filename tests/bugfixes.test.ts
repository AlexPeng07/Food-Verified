import { describe, expect, it } from 'vitest'
import { evaluateClaim } from '../src/lib/engine'
import { localDateKey } from '../src/lib/models'
import type { ProductData } from '../src/lib/types'

function product(over: Partial<ProductData> = {}): ProductData {
  return {
    id: 't',
    name: '测试商品',
    category: '碳酸饮料',
    basis: { type: '100ml' },
    nutrition: {},
    ingredientsText: '水',
    claims: [],
    source: 'photo',
    ...over,
  }
}

describe('localDateKey：按设备本地日期分组', () => {
  it('凌晨保存的版本仍归到本地当天', () => {
    const earlyMorning = new Date(2026, 0, 2, 0, 30)
    expect(localDateKey(earlyMorning.toISOString())).toBe('2026-01-02')
  })

  it('非法时间回退为原字符串前 10 位', () => {
    expect(localDateKey('not-a-date')).toBe('not-a-date')
    expect(localDateKey('2026-01-02-bad')).toBe('2026-01-02')
  })
})

describe('脱脂声称仅适用于乳品类', () => {
  it('含乳饮料不算乳品类，返回 insufficient_evidence', () => {
    const p = product({ category: '含乳饮料', basis: { type: '100ml' }, nutrition: { fat: 0.3 } })
    const r = evaluateClaim(p, '脱脂')
    expect(r.current.status).toBe('insufficient_evidence')
    expect(r.current.sentence).toContain('仅适用于乳品类')
  })

  it('酸奶按乳品类判定，脂肪达标返回 meets', () => {
    const p = product({ category: '酸奶', basis: { type: '100g' }, nutrition: { fat: 0.4 } })
    const r = evaluateClaim(p, '脱脂')
    expect(r.current.status).toBe('meets')
  })
})
