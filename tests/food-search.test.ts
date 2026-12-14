import { describe, expect, it } from 'vitest'
import { foodReference, giFoods, purineFoods } from '../src/lib/seed'
import {
  baseFoodName,
  canonicalFood,
  extractBracketAliases,
  foodProfiles,
  matchCompositionName,
  normalizeFoodText,
  unifiedFoodSearch,
} from '../src/lib/foodSearch'

describe('食物数据库增强', () => {
  it('GI 116 条全部带品类、子类；品类计数与指南表一致', () => {
    expect(giFoods).toHaveLength(116)
    for (const it of giFoods) {
      expect(it.category).toBeTruthy()
      expect(it.subgroup).toBeTruthy()
      expect(['低', '中', '高']).toContain(it.giLevel)
    }
    const counts = giFoods.reduce<Record<string, number>>((acc, it) => {
      const c = it.category ?? '未分类'
      acc[c] = (acc[c] ?? 0) + 1
      return acc
    }, {})
    expect(counts['谷类及制品']).toBe(37)
    expect(counts['方便食品']).toBe(15)
    expect(counts['薯类、淀粉及制品']).toBe(12)
    expect(counts['豆类及制品']).toBe(9)
    expect(counts['蔬菜']).toBe(13)
    expect(counts['水果及制品']).toBe(17)
    expect(counts['乳及乳制品']).toBe(4)
    expect(counts['坚果、种子']).toBe(2)
    expect(counts['糖果类']).toBe(7)
  })

  it('嘌呤 398 条分级与阈值一致，并补充了常用别名', () => {
    expect(purineFoods).toHaveLength(398)
    for (const p of purineFoods) {
      const should = p.mgPer100g < 30 ? '低' : p.mgPer100g < 75 ? '较低' : p.mgPer100g < 150 ? '较高' : '高'
      expect(p.level).toBe(should)
    }
    expect(purineFoods.some((p) => p.aliases?.includes('番茄'))).toBe(true)
    expect(purineFoods.filter((p) => (p.aliases?.length ?? 0) > 0).length).toBeGreaterThanOrEqual(30)
  })
})

describe('同义名与食物统一检索', () => {
  it('基础名与括号别名解析', () => {
    expect(baseFoodName('番茄[西红柿]')).toBe('番茄')
    expect(baseFoodName('鸡蛋(熟)')).toBe('鸡蛋')
    expect(baseFoodName('米饭（蒸，代表值）')).toBe('米饭')
    expect(extractBracketAliases('马铃薯[土豆，洋芋]')).toEqual(['土豆', '洋芋'])
    expect(normalizeFoodText(' 番茄 ')).toBe('番茄')
    expect(canonicalFood('西红柿').key).toBe(canonicalFood('番茄').key)
    expect(canonicalFood('土豆').key).toBe(canonicalFood('马铃薯').key)
  })

  it('搜一次合并成分 / GI / 嘌呤；番茄与西红柿结果一致', () => {
    const tomato = unifiedFoodSearch('番茄')
    const tomatoHit = tomato.find((h) => h.key === canonicalFood('番茄').key)
    expect(tomatoHit).toBeTruthy()
    expect(tomatoHit?.comp.length).toBeGreaterThan(0)
    expect(tomatoHit?.gi.some((g) => g.name === '西红柿' && g.giLevel === '低')).toBe(true)
    expect(tomatoHit?.purine.some((p) => p.name.includes('番茄') && p.mgPer100g === 17)).toBe(true)

    const tomato2 = unifiedFoodSearch('西红柿')
    expect(tomato2[0]?.key).toBe(canonicalFood('番茄').key)
  })

  it('土豆命中合并条目与相关制品；牛奶/纯牛奶/牛乳互通', () => {
    const potato = unifiedFoodSearch('土豆')
    const main = potato.find((h) => h.key === canonicalFood('马铃薯').key)
    expect(main?.comp.some((c) => c.name.includes('马铃薯'))).toBe(true)
    expect(main?.gi.some((g) => g.name.includes('土豆'))).toBe(true)
    expect(potato.some((h) => h.gi.some((g) => g.name === '土豆片（油炸）'))).toBe(true)

    const milk = unifiedFoodSearch('牛乳')
    expect(milk[0]?.key).toBe(canonicalFood('牛奶').key)
    expect(milk[0]?.comp.some((c) => c.name.includes('纯牛奶'))).toBe(true)
  })

  it('全量成分表匹配支持别名与同义名', () => {
    expect(matchCompositionName('番茄[西红柿]', '西红柿')).toBe(true)
    expect(matchCompositionName('马铃薯[土豆，洋芋]', '土豆')).toBe(true)
    expect(matchCompositionName('米饭（蒸，代表值）', '米饭')).toBe(true)
    expect(matchCompositionName('草莓[洋莓，凤阳草莓]', '苹果')).toBe(false)
    expect(foodProfiles().length).toBeGreaterThan(200)
    expect(foodReference.length).toBe(53)
  })
})
