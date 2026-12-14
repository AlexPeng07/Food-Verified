import { describe, expect, it } from 'vitest'
import { activeClaimCount, claims, draftClaimCount, hasDraftRules, JUDGE_DATE, RULE_VERSION } from '../src/lib/seed'
import { RULE_STATUS_NOTE } from '../src/lib/engine'

/**
 * 规则复核回归：19 条声称规则逐条对照 data/standards/ 原文（GB 28050—2011/2025 表C.1、GB 7718—2011 4.1.4.2、GB 7718—2025 4.4.2.1/4.4.2.2）后标为 active。
 * 断言阈值与附加条件不漂移；若以后改回 draft 或改数值，测试会挡住。
 */

const byId = new Map(claims.map((c) => [c.id, c]))

function rule(id: string) {
  const r = byId.get(id)
  if (!r) throw new Error(`缺少规则 ${id}`)
  return r
}

describe('声称规则复核状态', () => {
  it('19 条规则 id 唯一、均已按标准原文核对为 active 并带核对日期', () => {
    expect(claims.length).toBe(19)
    expect(new Set(claims.map((c) => c.id)).size).toBe(19)
    for (const c of claims) {
      expect(['active', 'draft']).toContain(c.status)
      expect(c.status).toBe('active')
      expect(c.reviewedAt).toBe('2026-12-14')
      // “非油炸”确认不属于 GB 28050 体系、无条款可引，在下一项单独断言
      if (c.id !== 'nonfried') expect(c.standards.length).toBeGreaterThan(0)
    }
  })

  it('“非油炸”确认不属于 GB 28050 含量声称体系：不引造条款，固定输出证据不足', () => {
    const c = rule('nonfried')
    expect(c.standards.length).toBe(0)
    expect(c.condition).toBeNull()
    expect(c.extraConditions.join('')).toContain('不属于 GB 28050 含量声称体系')
    expect(c.missingDataOutcome).toBe('insufficient_evidence')
    // 除它以外每条规则都有标准条款出处
    for (const r of claims) {
      if (r.id === 'nonfried') continue
      expect(r.standards.length).toBeGreaterThan(0)
    }
  })

  it('无 draft 规则，版本号与判定基准日更新到 2026-12-14', () => {
    expect(hasDraftRules).toBe(false)
    expect(activeClaimCount).toBe(19)
    expect(draftClaimCount).toBe(0)
    expect(RULE_VERSION).toBe('rules-2026.12.14')
    expect(RULE_VERSION).not.toContain('draft')
    expect(JUDGE_DATE).toBe('2026-12-14')
    expect(RULE_STATUS_NOTE).toContain('均已逐条对照标准原文核对')
    expect(RULE_STATUS_NOTE).toContain('2026-12-14')
    expect(RULE_STATUS_NOTE).not.toContain('draft')
  })
})

describe('阈值与限制性条件对照标准原文', () => {
  const EXPECTED: Record<string, { op: string; value: number; unit: string }> = {
    'sugar.free': { op: '<=', value: 0.5, unit: 'g/100g(mL)' },
    'sugar.low': { op: '<=', value: 5, unit: 'g/100g(mL)' },
    'sodium.free': { op: '<=', value: 5, unit: 'mg/100g(mL)' },
    'sodium.verylow': { op: '<=', value: 40, unit: 'mg/100g(mL)' },
    'sodium.low': { op: '<=', value: 120, unit: 'mg/100g(mL)' },
    'fat.free': { op: '<=', value: 0.5, unit: 'g/100g(mL)' },
    'fat.low': { op: '<=', value: 3, unit: 'g/100g' },
    'fat.nonfat': { op: '<=', value: 0.5, unit: 'g/100g' },
    'satfat.free': { op: '<=', value: 0.1, unit: 'g/100g(mL)' },
    'satfat.low': { op: '<=', value: 1.5, unit: 'g/100g' },
    'transfat.free': { op: '<=', value: 0.3, unit: 'g/100g(mL)' },
    'cholesterol.free': { op: '<=', value: 5, unit: 'mg/100g(mL)' },
    'cholesterol.low': { op: '<=', value: 20, unit: 'mg/100g' },
    'protein.high': { op: '>=', value: 12, unit: 'g/100g' },
    'fiber.high': { op: '>=', value: 6, unit: 'g/100g' },
    'energy.free': { op: '<=', value: 17, unit: 'kJ/100g(mL)' },
    'sucrose.free': { op: '<=', value: 0, unit: 'g/100g(mL)' },
  }

  it('17 条含量/配料规则的数值条件与标准一致', () => {
    for (const [id, exp] of Object.entries(EXPECTED)) {
      const c = rule(id)
      expect(c.condition, id).not.toBeNull()
      expect(c.condition?.op, id).toBe(exp.op)
      expect(c.condition?.value, id).toBe(exp.value)
      expect(c.condition?.unit, id).toBe(exp.unit)
    }
  })

  it('附加条件与基准要点一致（液体/固体分档、供能比、低饱和脂肪前提等）', () => {
    expect(rule('fat.low').condition?.basis).toBe('solid_3_liquid_1.5')
    expect(rule('fat.low').extraConditions.join('')).toContain('≤1.5 g/100 mL')
    expect(rule('fat.nonfat').condition?.basis).toBe('dairy_only')
    expect(rule('fat.nonfat').extraConditions.join('')).toContain('仅指乳品类')
    expect(rule('satfat.free').extraConditions.join('')).toContain('饱和脂肪与反式脂肪的总和')
    expect(rule('satfat.low').extraConditions.join('')).toContain('≤0.75 g/100 mL')
    expect(rule('satfat.low').extraConditions.join('')).toContain('≤10%')
    expect(rule('cholesterol.free').extraConditions.join('')).toContain('低饱和脂肪')
    expect(rule('cholesterol.low').extraConditions.join('')).toContain('≤10 mg/100 mL')
    expect(rule('cholesterol.low').extraConditions.join('')).toContain('低饱和脂肪')
    expect(rule('protein.high').extraConditions.join('')).toContain('≥6 g/100 mL')
    expect(rule('fiber.high').extraConditions.join('')).toContain('≥3 g/100 mL')
    expect(rule('energy.free').extraConditions.join('')).toContain('脂肪供能')
    expect(rule('sodium.free').extraConditions.join('')).toContain('盐')
  })

  it('GB 28050 规则的条款都指向附录C 表C.1，且覆盖 2011 / 2025 两版', () => {
    const gb28050Ids = Object.keys(EXPECTED).filter((id) => id !== 'sucrose.free')
    for (const id of gb28050Ids) {
      const c = rule(id)
      for (const code of ['GB 28050—2011', 'GB 28050—2025']) {
        const hit = c.standards.find((s) => s.code === code)
        expect(hit, `${id} ${code}`).toBeTruthy()
        expect(hit?.clause).toBe('附录C 表C.1')
      }
    }
  })

  it('0 蔗糖 / 不添加 / 非油炸按 GB 7718 与标准体系边界核对', () => {
    const sucrose = rule('sucrose.free')
    expect(sucrose.condition?.value).toBe(0)
    expect(sucrose.extraConditions.join('')).toContain('定量标示')
    expect(sucrose.standards.some((s) => s.code === 'GB 7718—2011' && s.clause === '4.1.4.2')).toBe(true)
    expect(sucrose.standards.some((s) => s.code === 'GB 7718—2025' && s.clause === '4.4.2.1')).toBe(true)

    const noAdded = rule('no_added')
    expect(noAdded.condition).toBeNull()
    expect(noAdded.extraConditions.join('')).toContain('2025 版起为禁用表述')
    expect(noAdded.standards.some((s) => s.code === 'GB 7718—2025' && s.clause === '4.4.2.2')).toBe(true)
    expect(noAdded.standards.some((s) => s.code === 'GB 7718—2011' && s.clause === '4.1.4.2')).toBe(true)

    const nonfried = rule('nonfried')
    expect(nonfried.condition).toBeNull()
    expect(nonfried.missingDataOutcome).toBe('insufficient_evidence')
  })
})
