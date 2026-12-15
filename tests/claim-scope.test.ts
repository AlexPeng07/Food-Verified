import { describe, expect, it } from 'vitest'
import { evaluateProduct, splitClaimsByRule, hasRuledClaim } from '../src/lib/engine'
import { archiveProducts } from '../src/lib/seed'
import { DEMO_MERCHANT_PRODUCT_SEEDS } from '../src/lib/demoData'
import { runSelfCheck } from '../src/lib/selfcheck'
import { withLiveHistory, type HistoryRecord, type MerchantProduct } from '../src/lib/models'

describe('未收录规则宣传语的全站口径统一', () => {
  const base = archiveProducts.find((p) => p.claims.length === 0)!
  const unruledOnly = {
    ...base,
    claims: [{ text: '真实果粒' }, { text: '全家好安心' }],
  }

  it('splitClaimsByRule 拆分已收录与未收录声称，摘要不把它们计为证据不足', () => {
    const ev = evaluateProduct(unruledOnly)
    const { ruled, unruled } = splitClaimsByRule(ev.claims)
    expect(ruled).toHaveLength(0)
    expect(unruled).toHaveLength(2)
    expect(hasRuledClaim(ev.claims)).toBe(false)
    expect(ev.summary.status).toBe('not_applicable')
    expect(ev.summary.sentence).toContain('暂未收录')
    expect(ev.summary.sentence).toContain('逐条解读')
    expect(ev.summary.counts.insufficient_evidence).toBe(0)
  })

  it('已收录声称与未收录宣传语混合时，只对已收录声称做四态计数', () => {
    const mixed = { ...base, claims: [{ text: '无糖' }, { text: '真实果粒' }] }
    const ev = evaluateProduct(mixed)
    const { ruled, unruled } = splitClaimsByRule(ev.claims)
    expect(ruled).toHaveLength(1)
    expect(unruled).toHaveLength(1)
    expect(ev.summary.sentence).toContain('1 条可核对声称')
    expect(ev.summary.sentence).toContain('另有 1 条宣传语未收录规则')
  })

  it('商家自查不对未收录规则的宣传语生成“缺数据/建议改”修正项', () => {
    const seed = DEMO_MERCHANT_PRODUCT_SEEDS[0]
    const product: MerchantProduct = {
      ...seed,
      version: 1,
      updatedAt: new Date().toISOString(),
      claims: [{ text: '真实果粒' }, { text: '家里人都安心' }],
    }
    const check = runSelfCheck(product)
    expect(check.evaluation.claims).toHaveLength(2)
    expect(check.fixes.filter((f) => f.area === 'claim')).toHaveLength(0)
  })

  it('历史旧记录按当前规则重算：未收录宣传语不再显示为证据不足或不适用', () => {
    const old: HistoryRecord = {
      id: 'old-1',
      at: new Date().toISOString(),
      name: unruledOnly.name,
      category: unruledOnly.category,
      source: unruledOnly.source,
      claimCount: 2,
      status: 'insufficient_evidence',
      sentence: '共 2 条声称：2 条证据不足。',
      product: unruledOnly,
    }
    const live = withLiveHistory(old)
    expect(live.ruledCount).toBe(0)
    expect(live.unruledCount).toBe(2)
    expect(live.liveStatus).toBe('not_applicable')
    expect(live.liveSentence).toContain('暂未收录')
    expect(live.liveSentence).not.toContain('证据不足')
  })
})
