/**
 * 体重趋势的纯计算：按成员筛选、按日期排序、同日覆盖、汇总变化。
 * 只做记录整理与算术差值，不做身体评价。
 */
import { uid } from './store'
import type { WeightRecord } from './models'

export interface WeightInput {
  memberId: string
  date: string
  weightKg: number
  waistCm: number | null
}

export interface WeightSummary {
  count: number
  latest: WeightRecord | null
  previous: WeightRecord | null
  first: WeightRecord | null
  /** 最新一次相对上一次的变化（kg） */
  delta: number | null
  /** 最新一次相对最早一次的变化（kg） */
  spanDelta: number | null
  min: number | null
  max: number | null
  avg: number | null
  waistLatest: number | null
  waistDelta: number | null
}

const round1 = (n: number): number => Number(n.toFixed(1))

/** 某成员的记录，按日期从早到晚 */
export function memberWeightRecords(records: WeightRecord[], memberId: string): WeightRecord[] {
  return records
    .filter((r) => r.memberId === memberId)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** 同成员同日期覆盖为一条；没有该日期就新增 */
export function upsertWeightRecord(
  records: WeightRecord[],
  input: WeightInput,
): { records: WeightRecord[]; updated: boolean } {
  const existing = records.find((r) => r.memberId === input.memberId && r.date === input.date)
  if (existing) {
    return {
      records: records.map((r) =>
        r.id === existing.id ? { ...r, weightKg: round1(input.weightKg), waistCm: input.waistCm === null ? null : round1(input.waistCm) } : r,
      ),
      updated: true,
    }
  }
  const next: WeightRecord = {
    id: uid(),
    memberId: input.memberId,
    date: input.date,
    weightKg: round1(input.weightKg),
    waistCm: input.waistCm === null ? null : round1(input.waistCm),
  }
  return { records: [...records, next], updated: false }
}

export function removeWeightRecord(records: WeightRecord[], id: string): WeightRecord[] {
  return records.filter((r) => r.id !== id)
}

export function summarizeWeights(records: WeightRecord[], memberId: string): WeightSummary {
  const list = memberWeightRecords(records, memberId)
  if (!list.length) {
    return {
      count: 0,
      latest: null,
      previous: null,
      first: null,
      delta: null,
      spanDelta: null,
      min: null,
      max: null,
      avg: null,
      waistLatest: null,
      waistDelta: null,
    }
  }
  const latest = list[list.length - 1]
  const previous = list.length > 1 ? list[list.length - 2] : null
  const first = list[0]
  const weights = list.map((r) => r.weightKg)
  const waistList = list.filter((r) => typeof r.waistCm === 'number' && Number.isFinite(r.waistCm))
  const waistLatestRecord = waistList[waistList.length - 1]
  const waistPrevRecord = waistList.length > 1 ? waistList[waistList.length - 2] : null
  return {
    count: list.length,
    latest,
    previous,
    first,
    delta: previous ? round1(latest.weightKg - previous.weightKg) : null,
    spanDelta: list.length > 1 ? round1(latest.weightKg - first.weightKg) : null,
    min: Math.min(...weights),
    max: Math.max(...weights),
    avg: round1(weights.reduce((a, b) => a + b, 0) / weights.length),
    waistLatest: waistLatestRecord?.waistCm ?? null,
    waistDelta:
      waistLatestRecord && waistPrevRecord && waistLatestRecord.waistCm !== null && waistPrevRecord.waistCm !== null
        ? round1(waistLatestRecord.waistCm - waistPrevRecord.waistCm)
        : null,
  }
}

/** 变化值文案：正负号用中文减号，0 附近显示持平 */
export function formatDelta(delta: number | null, unit = 'kg'): string {
  if (delta === null || !Number.isFinite(delta)) return '—'
  if (Math.abs(delta) < 0.05) return '持平'
  return `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)} ${unit}`
}
