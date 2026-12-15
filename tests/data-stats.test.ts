import { describe, expect, it } from 'vitest'
import { DATA_COUNTS, TOTAL_DATA_COUNT } from '../src/lib/dataStats'
import { DEMO_COMMUNITY_NOTES, DEMO_USER_NOTES } from '../src/lib/demoData'
import { allProductById } from '../src/lib/seed'
import { NOTE_TAGS } from '../src/lib/models'

describe('平台数据覆盖统计', () => {
  it('食物数据为精选、全量成分表、GI 与嘌呤之和', () => {
    expect(DATA_COUNTS.foodTotal).toBe(
      DATA_COUNTS.foodReference + DATA_COUNTS.composition + DATA_COUNTS.gi + DATA_COUNTS.purine,
    )
    expect(DATA_COUNTS.foodReference).toBe(53)
    expect(DATA_COUNTS.composition).toBe(3477)
    expect(DATA_COUNTS.gi).toBe(116)
    expect(DATA_COUNTS.purine).toBe(398)
    expect(DATA_COUNTS.foodTotal).toBe(4044)
  })

  it('平台可检索数据总量覆盖全部展示分类', () => {
    const sum =
      DATA_COUNTS.products +
      DATA_COUNTS.foodTotal +
      DATA_COUNTS.claims +
      DATA_COUNTS.standards +
      DATA_COUNTS.clauses +
      DATA_COUNTS.ingredients +
      DATA_COUNTS.additives +
      DATA_COUNTS.glossary +
      DATA_COUNTS.myths +
      DATA_COUNTS.faqs +
      DATA_COUNTS.topics +
      DATA_COUNTS.recipes +
      DATA_COUNTS.storage +
      DATA_COUNTS.quiz +
      DATA_COUNTS.allergens
    expect(TOTAL_DATA_COUNT).toBe(sum)
    expect(TOTAL_DATA_COUNT).toBeGreaterThan(4000)
  })
})

describe('示例商品笔记数据', () => {
  it('社区动态与示例用户个人笔记都有口语化正文并挂在有效商品下', () => {
    expect(DEMO_COMMUNITY_NOTES.length).toBeGreaterThanOrEqual(10)
    expect(DEMO_USER_NOTES.length).toBe(10)
    for (const n of [...DEMO_COMMUNITY_NOTES, ...DEMO_USER_NOTES]) {
      expect(n.text && n.text.trim().length).toBeGreaterThan(6)
      expect(n.tags.every((t) => NOTE_TAGS.includes(t))).toBe(true)
      expect(allProductById.has(n.productId)).toBe(true)
      expect(n.author).toBeTruthy()
    }
    expect(DEMO_COMMUNITY_NOTES.some((n) => n.text?.includes('这个糖好好吃'))).toBe(true)
  })
})
