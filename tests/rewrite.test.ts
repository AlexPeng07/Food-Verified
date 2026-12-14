import { describe, expect, it } from 'vitest'
import { claims, demoProducts } from '../src/lib/seed'
import { evaluateClaim } from '../src/lib/engine'
import { suggestClaimAlternatives } from '../src/lib/rewrite'
import { FORBIDDEN_WORDS } from '../src/lib/copy'
import type { ProductData } from '../src/lib/types'

function product(over: Partial<ProductData> = {}): ProductData {
  return {
    id: 'rw',
    name: '测试饮品',
    spec: '500 mL',
    category: '碳酸饮料',
    basis: { type: '100ml' },
    nutrition: { sugar: 4.2, energyKcal: 18 },
    ingredientsText: '水、赤藓糖醇、柠檬酸',
    claims: [],
    source: 'photo',
    ...over,
  }
}

function texts(p: ProductData, claimText: string): string[] {
  return suggestClaimAlternatives(evaluateClaim(p, claimText), p).map((r) => r.text)
}

describe('声称改写建议（09 §3.6）', () => {
  it('每条声称固定给 3 种替代表述，且不为空', () => {
    const p = product()
    const ev = evaluateClaim(p, '无糖')
    const out = suggestClaimAlternatives(ev, p)
    expect(out).toHaveLength(3)
    expect(out.map((x) => x.key)).toEqual(['quant', 'pack', 'wrong'])
    for (const item of out) {
      expect(item.title.length).toBeGreaterThan(0)
      expect(item.text.length).toBeGreaterThan(0)
    }
  })

  it('数值只取自标签：每 100 mL 糖 4.2 g 不会被改成别的数字', () => {
    const out = texts(product(), '无糖')
    expect(out[0]).toBe('糖 4.2 g/100 mL')
    expect(out[1]).toBe('整包（500 mL）含糖 21 g')
    expect(out[2]).toContain('撤掉「无糖」')
    expect(out[2]).toContain('糖 4.2 g/100 mL')
  })

  it('符合条件时保留原词并附上标示值', () => {
    const p = product({ nutrition: { sugar: 0.3, energyKcal: 10 } })
    const ev = evaluateClaim(p, '无糖')
    const out = suggestClaimAlternatives(ev, p)
    expect(ev.current.status).toBe('meets')
    expect(out[2].text).toBe('无糖（糖 0.3 g/100 mL）')
  })

  it('按份标示时给出每份与整包两种口径', () => {
    const p = product({
      spec: '500 g',
      basis: { type: 'serving', servingSize: 10, servingUnit: 'g' },
      nutrition: { sugar: 0.3 },
    })
    const out = texts(p, '无糖')
    expect(out[1]).toContain('每份（10 g）含糖 0.3 g')
  })

  it('缺标示值时提示先补数据，不编造数值', () => {
    const p = product({ nutrition: { energyKcal: 10 } })
    const out = texts(p, '无糖')
    expect(out).toHaveLength(3)
    expect(out.join('')).not.toMatch(/\d+(\.\d+)?\s*g\/100/)
    expect(out[0]).toContain('先补充标示糖含量')
  })

  it('0 蔗糖给出蔗糖/配料表两种替代', () => {
    const out = texts(product({ ingredientsText: '水、赤藓糖醇、柠檬酸' }), '0 蔗糖')
    expect(out).toHaveLength(3)
    expect(out[1]).toContain('配料表：水、赤藓糖醇、柠檬酸')
    expect(out.join('')).not.toContain('蔗糖 0 g')
  })

  it('不添加在新标下明确提示 2027-03-16 起不得使用', () => {
    const out = texts(product(), '0 添加')
    expect(out[2]).toContain('2027-03-16')
  })

  it('未收录表述也固定给 3 条，并写清不在规则内', () => {
    const out = texts(product(), '超级好喝')
    expect(out).toHaveLength(3)
    expect(out[2]).toContain('不在已核对规则内')
  })

  it('全部已收录声称 × 示例商品：均为 3 条且不含禁用词', () => {
    const p = demoProducts[0]
    for (const c of claims) {
      const alias = c.aliases[0]
      const ev = evaluateClaim(p, alias)
      const out = suggestClaimAlternatives(ev, p)
      expect(out, `${alias} 应有 3 条`).toHaveLength(3)
      for (const item of out) {
        expect(item.text.trim().length, `${alias} 替代表述不能为空`).toBeGreaterThan(0)
        for (const w of FORBIDDEN_WORDS) {
          expect(item.text.includes(w), `${alias} 的替代表述出现禁用词 ${w}`).toBe(false)
        }
      }
    }
  })
})
