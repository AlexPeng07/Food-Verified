import { describe, expect, it } from 'vitest'
import type { WeightRecord } from '../src/lib/models'
import {
  formatDelta,
  memberWeightRecords,
  removeWeightRecord,
  summarizeWeights,
  upsertWeightRecord,
} from '../src/lib/weightTrend'

const base: WeightRecord[] = [
  { id: 'a', memberId: 'me', date: '2026-12-01', weightKg: 57.2, waistCm: 70.5 },
  { id: 'b', memberId: 'me', date: '2026-12-08', weightKg: 56.8, waistCm: 70 },
  { id: 'c', memberId: 'me', date: '2026-12-15', weightKg: 56.1, waistCm: 69 },
  { id: 'd', memberId: 'other', date: '2026-12-10', weightKg: 70, waistCm: null },
]

describe('体重趋势：记录整理与汇总', () => {
  it('按成员过滤并按日期从早到晚排序', () => {
    const list = memberWeightRecords([base[2], base[0], base[3], base[1]], 'me')
    expect(list.map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })

  it('同成员同一日期覆盖旧值，没有该日期就新增', () => {
    const updated = upsertWeightRecord(base, { memberId: 'me', date: '2026-12-08', weightKg: 56.83, waistCm: 69.76 })
    expect(updated.updated).toBe(true)
    expect(updated.records).toHaveLength(base.length)
    const hit = updated.records.find((r) => r.memberId === 'me' && r.date === '2026-12-08')
    expect(hit?.weightKg).toBe(56.8)
    expect(hit?.waistCm).toBe(69.8)

    const added = upsertWeightRecord(base, { memberId: 'me', date: '2026-12-16', weightKg: 55.6, waistCm: null })
    expect(added.updated).toBe(false)
    expect(added.records).toHaveLength(base.length + 1)
    expect(added.records[added.records.length - 1].waistCm).toBeNull()
  })

  it('删除记录只移除指定 id', () => {
    expect(removeWeightRecord(base, 'b').map((r) => r.id)).toEqual(['a', 'c', 'd'])
  })

  it('汇总最新、较上次、区间变化、平均、极值与腰围变化', () => {
    const s = summarizeWeights(base, 'me')
    expect(s.count).toBe(3)
    expect(s.latest?.id).toBe('c')
    expect(s.previous?.id).toBe('b')
    expect(s.delta).toBe(-0.7)
    expect(s.spanDelta).toBe(-1.1)
    expect(s.min).toBe(56.1)
    expect(s.max).toBe(57.2)
    expect(s.avg).toBe(56.7)
    expect(s.waistLatest).toBe(69)
    expect(s.waistDelta).toBe(-1)
  })

  it('只有一条记录时没有较上次与区间变化', () => {
    const s = summarizeWeights([base[0]], 'me')
    expect(s.count).toBe(1)
    expect(s.delta).toBeNull()
    expect(s.spanDelta).toBeNull()
    expect(s.waistLatest).toBe(70.5)
    expect(s.waistDelta).toBeNull()
  })

  it('没有记录时汇总全为空', () => {
    const s = summarizeWeights([], 'me')
    expect(s.count).toBe(0)
    expect(s.latest).toBeNull()
    expect(s.delta).toBeNull()
    expect(s.avg).toBeNull()
  })

  it('变化文案带符号，接近零显示持平', () => {
    expect(formatDelta(-0.7)).toBe('−0.7 kg')
    expect(formatDelta(0.4)).toBe('+0.4 kg')
    expect(formatDelta(0)).toBe('持平')
    expect(formatDelta(null)).toBe('—')
    expect(formatDelta(-1, 'cm')).toBe('−1.0 cm')
  })
})
