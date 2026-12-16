import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { archiveProducts, archiveComparisonGroups, allProducts, archiveProductsNote, claims, comparisonGroups } from '../src/lib/seed'
import { evaluateProduct, parseIngredients } from '../src/lib/engine'
import { GROUP_CATEGORIES, buildArchiveSeed, extractAllergens, matchClaims, parseBasis, parseEnergyKcal, parseNutritionItems } from '../scripts/import-food-groups.mjs'

describe('食品分组导入解析', () => {
  it('基准解析：100g / 100ml / 每份（各种写法）', () => {
    expect(parseBasis('每100克(g)')).toEqual({ type: '100g' })
    expect(parseBasis('每100g')).toEqual({ type: '100g' })
    expect(parseBasis('每100毫升')).toEqual({ type: '100ml' })
    expect(parseBasis('每100mL')).toEqual({ type: '100ml' })
    expect(parseBasis('每份30克')).toEqual({ type: 'serving', servingSize: 30, servingUnit: 'g' })
    expect(parseBasis('每份（1袋30克）')).toEqual({ type: 'serving', servingSize: 30, servingUnit: 'g' })
    expect(parseBasis('每份43.5克（约5片饼干）')).toEqual({ type: 'serving', servingSize: 43.5, servingUnit: 'g' })
    expect(parseBasis('每份(30)克')).toEqual({ type: 'serving', servingSize: 30, servingUnit: 'g' })
    expect(parseBasis('每30g')).toEqual({ type: 'serving', servingSize: 30, servingUnit: 'g' })
  })

  it('能量换算：kJ→kcal 保留 1 位；千卡直接取', () => {
    expect(parseEnergyKcal('1918 千焦(kJ)')).toBe(458.4)
    expect(parseEnergyKcal('0千焦')).toBe(0)
    expect(parseEnergyKcal('665kJ')).toBe(158.9)
    expect(parseEnergyKcal('120 千卡')).toBe(120)
  })

  it('营养项目解析：mg/g/克换算、带 - 前缀子项、未知项忽略', () => {
    const nut = parseNutritionItems([
      { 项目: '能量', 含量: '665kJ' },
      { 项目: '蛋白质', 含量: '1.5g' },
      { 项目: '脂肪', 含量: '9.0g' },
      { 项目: '-饱和脂肪', 含量: '4.5g' },
      { 项目: '-反式脂肪酸', 含量: '0g' },
      { 项目: '碳水化合物', 含量: '18.0g' },
      { 项目: '-糖', 含量: '1.7g' },
      { 项目: '钠', 含量: '198mg' },
      { 项目: '钠', 含量: '0.5克' },
      { 项目: '钙', 含量: '750毫克' },
    ])
    expect(nut.energyKcal).toBe(158.9)
    expect(nut.protein).toBe(1.5)
    expect(nut.fat).toBe(9)
    expect(nut.saturatedFat).toBe(4.5)
    expect(nut.transFat).toBe(0)
    expect(nut.carb).toBe(18)
    expect(nut.sugar).toBe(1.7)
    // 同「钠」出现两次时以后者覆盖（真实数据不会重复；仅验证单位换算）
    expect(nut.sodium).toBe(500)
    expect('calcium' in nut).toBe(false)
  })

  it('缺失项目不补 0：没有的项目不写入键', () => {
    const nut = parseNutritionItems([{ 项目: '能量', 含量: '0千焦' }])
    expect(nut).toEqual({ energyKcal: 0 })
    expect('protein' in nut).toBe(false)
    expect('sugar' in nut).toBe(false)
  })

  it('声称只从明确文本匹配，保留原文片段', () => {
    const sprite = matchClaims('雪碧 零卡柠檬味汽水（无糖清爽柠檬味）', '「雪碧」零卡柠檬味汽水', claims)
    expect(sprite.map((c) => c.id).sort()).toEqual(['energy.free', 'sugar.free'])
    const copico = matchClaims('可比克 香辣味薯片', '0反式脂肪酸', claims)
    expect(copico).toEqual([{ id: 'transfat.free', text: '0反式脂肪酸' }])
    expect(matchClaims('某普通饼干', '配料：小麦粉、白砂糖', claims)).toEqual([])
  })

  it('致敏只取明确「含有」，排除「可能含有/也加工」', () => {
    expect(extractAllergens('致敏原信息:本产品含小麦制品、乳制品、大豆制品、蛋类制品、芝麻、贝类制品,可能含虾、蟹类制品、鱼类制品、花生制品')).toEqual(['gluten', 'egg', 'soy', 'milk'])
    expect(extractAllergens('致敏物质提示：含有乳制品。')).toEqual(['milk'])
    expect(extractAllergens('可能含有花生、坚果')).toEqual([])
    expect(extractAllergens('该生产设备也加工过含有花生、鸡蛋的产品')).toEqual([])
  })

  it('构造档案：0 表商品不补 0，多表保留原始表', () => {
    const raw = {
      产品名: '测试饮品',
      品牌: '测试',
      净含量: '净含量:500毫升',
      配料表: '水、白砂糖\r\n食用香精',
      营养成分表: [],
      其他标签信息: '致敏物质提示：含有乳制品。',
      数据说明: '标签图中未见营养表',
    }
    const p = buildArchiveSeed(2, raw, claims)
    expect(p.id).toBe('arch-02')
    expect(p.spec).toBe('500毫升')
    expect(p.category).toBe('碳酸饮料')
    expect(p.basis).toEqual({ type: '100ml' })
    expect(p.nutrition).toEqual({})
    expect(p.ingredientsText).toBe('水、白砂糖；食用香精')
    expect(p.note).toContain('未见完整营养成分表')
    expect(p.nutritionTables).toEqual([])
  })
})

describe('归档种子数据（45 组社区上传商品）', () => {
  it('数量、来源、分类、图片与评估全部合法', () => {
    expect(archiveProducts).toHaveLength(45)
    expect(archiveProductsNote).toContain('社区用户')
    expect(archiveProducts.every((p) => p.uploaderName === '我爱吃吃')).toBe(true)
    const ids = new Set(archiveProducts.map((p) => p.id))
    expect(ids.size).toBe(45)
    expect(Object.keys(GROUP_CATEGORIES)).toHaveLength(30)
    const root = path.resolve(process.cwd(), 'public', 'archive')
    for (const p of archiveProducts) {
      expect(p.source).toBe('provided')
      expect(p.synthetic).toBe(false)
      expect(p.reviewed).toBe(false)
      expect(parseIngredients(p.ingredientsText).length).toBeGreaterThan(0)
      expect(fs.existsSync(path.join(root, p.images!.front!))).toBe(true)
      expect(fs.existsSync(path.join(root, p.images!.back!))).toBe(true)
      expect(() => evaluateProduct(p)).not.toThrow()
    }
    expect(fs.readdirSync(root).filter((f) => f.endsWith('.jpg'))).toHaveLength(90)
  })

  it('食品添加剂按成分逐项拆分并识别功能类别（如雪碧 7 项添加剂）', () => {
    const sprite = archiveProducts.find((p) => p.id === 'arch-02')!
    const adds = parseIngredients(sprite.ingredientsText).filter((n) => n.group === '食品添加剂')
    expect(adds.map((n) => n.name)).toEqual(['二氧化碳', '柠檬酸', '柠檬酸钠', 'L(+)-酒石酸', '阿斯巴甜', '安赛蜜', '苯甲酸钠'])
    expect(adds.every((n) => n.kind === 'additive' && (n.additive?.functions.length ?? 0) > 0)).toBe(true)
    const coke = archiveProducts.find((p) => p.id === 'arch-08')!
    const cokeAdds = parseIngredients(coke.ingredientsText).filter((n) => n.group === '食品添加剂')
    expect(cokeAdds.map((n) => n.name)).toEqual(['二氧化碳', '焦糖色', '磷酸', '咖啡因'])
    expect(cokeAdds.find((n) => n.name === '焦糖色')?.additive?.functions).toContain('着色剂')
    /* 所有导入商品里只要被归入添加剂分组，都必须能识别为添加剂，不能把普通配料混进添加剂 */
    for (const p of archiveProducts) {
      for (const n of parseIngredients(p.ingredientsText)) {
        if (n.group) expect(n.kind === 'additive' || n.ingredient?.category === '食品添加剂').toBe(true)
      }
    }
  })

  it('自动提取的 4 条声称按规则引擎判定结果符合实际数据', () => {
    const sprite = archiveProducts.find((p) => p.id === 'arch-02')!
    const ev = evaluateProduct(sprite)
    expect(ev.claims.find((c) => c.claimText === '零卡')?.ruleId).toBe('energy.free')
    // 能量 0 kJ/100 mL 满足阈值，但标签未标脂肪，需核对「脂肪供能 ≤ 总能量 50%」→ needs_check
    expect(ev.claims.find((c) => c.claimText === '零卡')?.current.status).toBe('needs_check')
    expect(ev.claims.find((c) => c.claimText === '无糖')?.ruleId).toBe('sugar.free')
    expect(ev.claims.find((c) => c.claimText === '无糖')?.current.status).toBe('insufficient_evidence')

    const copico = archiveProducts.find((p) => p.id === 'arch-13')!
    const cev = evaluateProduct(copico)
    expect(cev.claims[0].ruleId).toBe('transfat.free')
    // 每份 30g 标 0g 反式脂肪 → 折算每 100g 为 0，满足声称阈值
    expect(cev.claims[0].current.status).toBe('meets')
  })

  it('allProducts = 45 社区上传 + 12 示例；对比分组含同品类组', () => {
    expect(allProducts).toHaveLength(57)
    expect(allProducts.filter((p) => p.source === 'provided')).toHaveLength(45)
    expect(allProducts.filter((p) => p.source === 'demo')).toHaveLength(12)
    expect(archiveComparisonGroups.length).toBeGreaterThan(0)
    expect(archiveComparisonGroups.every((g) => g.productIds.length >= 2)).toBe(true)
  })

  it('同类对比分组按品类合并，不出现重复品类或重复商品', () => {
    const cats = comparisonGroups.map((g) => g.category)
    expect(new Set(cats).size).toBe(cats.length)
    for (const g of comparisonGroups) {
      expect(new Set(g.productIds).size).toBe(g.productIds.length)
      expect(g.productIds.length).toBeGreaterThanOrEqual(2)
    }
  })
})
