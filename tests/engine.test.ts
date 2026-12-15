import { describe, expect, it } from 'vitest'
import { demoProducts } from '../src/lib/seed'
import { evaluateClaim, evaluateProduct, matchClaimRule, parseIngredients, per100Nutrient } from '../src/lib/engine'
import { decodePayload, encodePayload } from '../src/lib/payload'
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

describe('种子示例商品：引擎结论与种子预期一致', () => {
  for (const p of demoProducts) {
    const expected = p.expected ?? {}
    for (const claim of p.claims) {
      const exp = expected[claim.id ?? '']
      if (!exp) continue
      it(`${p.name} · ${claim.text}`, () => {
        const r = evaluateClaim(p, claim.text, claim.id)
        expect(r.current.status).toBe(exp.current)
        expect(r.next.status).toBe(exp.new)
      })
    }
  }
})

describe('阈值边界（07 §5.1）', () => {
  const cases: { label: string; claim: string; nutrient: string; value: number; expect: string; basis?: '100g' | '100ml' }[] = [
    { label: '无糖 0.49', claim: '无糖', nutrient: 'sugar', value: 0.49, expect: 'meets' },
    { label: '无糖 0.50', claim: '无糖', nutrient: 'sugar', value: 0.5, expect: 'meets' },
    { label: '无糖 0.51', claim: '无糖', nutrient: 'sugar', value: 0.51, expect: 'not_meets' },
    { label: '低糖 5.00', claim: '低糖', nutrient: 'sugar', value: 5, expect: 'meets' },
    { label: '低糖 5.01', claim: '低糖', nutrient: 'sugar', value: 5.01, expect: 'not_meets' },
    { label: '无钠 5', claim: '无钠', nutrient: 'sodium', value: 5, expect: 'meets', basis: '100g' },
    { label: '无钠 6', claim: '无钠', nutrient: 'sodium', value: 6, expect: 'not_meets', basis: '100g' },
    { label: '低钠 120', claim: '低钠', nutrient: 'sodium', value: 120, expect: 'meets', basis: '100g' },
    { label: '低钠 121', claim: '低钠', nutrient: 'sodium', value: 121, expect: 'not_meets', basis: '100g' },
    { label: '无反式脂肪 0.30', claim: '0反式脂肪', nutrient: 'transFat', value: 0.3, expect: 'meets', basis: '100g' },
    { label: '无反式脂肪 0.31', claim: '0反式脂肪', nutrient: 'transFat', value: 0.31, expect: 'not_meets', basis: '100g' },
    { label: '无能量 17 kJ', claim: '无能量', nutrient: 'energyKcal', value: 17 / 4.184, expect: 'meets' },
    { label: '无能量 18 kJ', claim: '无能量', nutrient: 'energyKcal', value: 18 / 4.184, expect: 'not_meets' },
  ]

  for (const c of cases) {
    it(c.label, () => {
      const p = product({
        basis: { type: c.basis ?? '100ml' },
        nutrition: { [c.nutrient]: c.value, fat: 0, energyKcal: c.nutrient === 'energyKcal' ? c.value : 100 },
      })
      const r = evaluateClaim(p, c.claim)
      expect(r.current.status).toBe(c.expect)
    })
  }
})

describe('按份折算（07 §5.2）', () => {
  it('每份 10 g 含钠 8 mg → 80 mg/100 g，低钠符合', () => {
    const p = product({
      basis: { type: 'serving', servingSize: 10, servingUnit: 'g' },
      nutrition: { sodium: 8 },
      category: '饼干',
    })
    expect(per100Nutrient(p, 'sodium')).toBeCloseTo(80)
    expect(evaluateClaim(p, '低钠').current.status).toBe('meets')
  })

  it('每份 10 g 含钠 15 mg → 150 mg/100 g，低钠不满足', () => {
    const p = product({
      basis: { type: 'serving', servingSize: 10, servingUnit: 'g' },
      nutrition: { sodium: 15 },
      category: '饼干',
    })
    expect(per100Nutrient(p, 'sodium')).toBeCloseTo(150)
    expect(evaluateClaim(p, '低钠').current.status).toBe('not_meets')
  })

  it('每份 250 mL 含糖 0.9 g → 0.36 g/100 mL，无糖符合', () => {
    const p = product({ basis: { type: 'serving', servingSize: 250, servingUnit: 'ml' }, nutrition: { sugar: 0.9 } })
    expect(per100Nutrient(p, 'sugar')).toBeCloseTo(0.36)
    expect(evaluateClaim(p, '无糖').current.status).toBe('meets')
  })

  it('每份 250 mL 含糖 1.5 g → 0.6 g/100 mL，无糖不满足', () => {
    const p = product({ basis: { type: 'serving', servingSize: 250, servingUnit: 'ml' }, nutrition: { sugar: 1.5 } })
    expect(evaluateClaim(p, '无糖').current.status).toBe('not_meets')
  })

  it('缺每份的量 → 证据不足', () => {
    const p = product({ basis: { type: 'serving', servingSize: null, servingUnit: 'g' }, nutrition: { sodium: 8 } })
    expect(evaluateClaim(p, '低钠').current.status).toBe('insufficient_evidence')
  })
})

describe('声称变体（07 §5.3）', () => {
  const map: Record<string, string> = {
    '0 糖': 'sugar.free',
    零糖: 'sugar.free',
    不含蔗糖: 'sucrose.free',
    '0 蔗糖': 'sucrose.free',
    无添加蔗糖: 'no_added',
    '0 脂肪': 'fat.free',
    非油炸: 'nonfried',
  }
  for (const [text, id] of Object.entries(map)) {
    it(`${text} → ${id}`, () => {
      expect(matchClaimRule(text)?.id).toBe(id)
    })
  }

  it('未收录表述不判对错', () => {
    const r = evaluateClaim(product(), '纯天然')
    expect(r.ruleId).toBeNull()
    expect(r.current.status).toBe('insufficient_evidence')
  })
})

describe('配料解析与致敏映射（07 §七）', () => {
  it('括号内容归并到父节点', () => {
    const nodes = parseIngredients('植物油（棕榈油、大豆油）、水')
    expect(nodes).toHaveLength(2)
    expect(nodes[0].raw).toBe('植物油（棕榈油、大豆油）')
    expect(nodes[0].name).toBe('植物油')
  })

  it('食品添加剂分组拆成逐个添加剂节点，各自带功能类别', () => {
    const nodes = parseIngredients('水、食品添加剂(二氧化碳、焦糖色、磷酸、咖啡因)、食用香精')
    const adds = nodes.filter((n) => n.kind === 'additive')
    expect(adds.map((n) => n.name)).toEqual(['二氧化碳', '焦糖色', '磷酸', '咖啡因'])
    expect(adds.every((n) => n.group === '食品添加剂')).toBe(true)
    expect(adds.every((n) => (n.additive?.functions.length ?? 0) > 0)).toBe(true)
    expect(adds.find((n) => n.name === '焦糖色')?.additive?.functions).toContain('着色剂')
  })

  it('括号里的柠檬酸不会把父配料误判成添加剂，句末句号会清理', () => {
    const nodes = parseIngredients('白砂糖、浓缩果蔬汁(红萝卜浓缩汁、苹果浓缩汁、柠檬酸)、甜菜红。')
    const parent = nodes.find((n) => n.name === '浓缩果蔬汁')
    expect(parent?.kind).not.toBe('additive')
    const beet = nodes.find((n) => n.name === '甜菜红')
    expect(beet?.kind).toBe('additive')
  })

  it('带逗号的添加剂名称不会被误切', () => {
    const nodes = parseIngredients('食品添加剂（单,双甘油脂肪酸酯、磷酸）')
    expect(nodes.map((n) => n.name)).toEqual(['单,双甘油脂肪酸酯', '磷酸'])
    expect(nodes.every((n) => n.kind === 'additive')).toBe(true)
  })

  it('子配料分组前缀会被拆出，普通配料不会被当成未收录词', () => {
    const nodes = parseIngredients('面饼: 小麦粉, 调味粉包: 白砂糖, 食用盐')
    expect(nodes.map((n) => n.raw)).toEqual(['小麦粉', '白砂糖', '食用盐'])
    expect(nodes[0].kind).toBe('ingredient')
    expect(nodes[1].kind).toBe('ingredient')
    expect(nodes[0].allergenHits.some((h) => h.classId === 'gluten')).toBe(true)
  })

  it('小麦粉 → 麸质谷物（高置信）', () => {
    const hits = parseIngredients('小麦粉、白砂糖')[0].allergenHits
    expect(hits.some((h) => h.classId === 'gluten' && h.confidence === 'high')).toBe(true)
  })

  it('卵磷脂 → 需核对来源', () => {
    const hits = parseIngredients('卵磷脂')[0].allergenHits
    expect(hits.some((h) => h.classId === 'soy' && h.confidence === 'check')).toBe(true)
  })

  it('只在配料表文本内匹配', () => {
    const p = product({ name: '牛奶味饼干', ingredientsText: '小麦粉、白砂糖' })
    const r = evaluateProduct(p)
    expect(r.allergens.some((a) => a.classId === 'milk')).toBe(false)
  })
})

describe('公示载荷（12 §三）', () => {
  const src = demoProducts[0]
  const encoded = encodePayload({
    name: src.name,
    spec: src.spec,
    category: src.category,
    shopName: '示例饮品店',
    ingredientsText: src.ingredientsText,
    nutrition: src.nutrition,
    basis: src.basis,
    claims: src.claims,
    allergenIds: src.allergens ?? [],
  })

  it('载荷长度在 A5 容量内', () => {
    expect(encoded.withinA5).toBe(true)
  })

  it('解码后用同一套规则得到同源结论', () => {
    const dec = decodePayload(encoded.d)
    expect(dec.ok).toBe(true)
    expect(dec.hashOk).toBe(true)
    const fromPayload = evaluateProduct(dec.product!)
    const fromSeed = evaluateProduct(src)
    expect(fromPayload.claims.map((c) => c.current.status)).toEqual(fromSeed.claims.map((c) => c.current.status))
  })

  it('载荷里不放结论', () => {
    expect(Object.keys(encoded.payload)).not.toContain('result')
    expect(JSON.stringify(encoded.payload)).not.toContain('meets')
  })

  it('演示别名可解析', () => {
    expect(decodePayload('demo-1').ok).toBe(true)
  })

  it('“0 添加 X”解码后仍是同源结论（配料冲突可被扫码端复核）', () => {
    const sauce = demoProducts.find((p) => p.id === 'demo-sauce-lowsalt')!
    const enc = encodePayload({
      name: sauce.name,
      spec: sauce.spec,
      category: sauce.category,
      ingredientsText: sauce.ingredientsText,
      nutrition: sauce.nutrition,
      basis: sauce.basis,
      claims: sauce.claims,
      allergenIds: sauce.allergens ?? [],
    })
    const dec = decodePayload(enc.d)
    expect(dec.ok).toBe(true)
    const fromPayload = evaluateProduct(dec.product!)
    const fromSeed = evaluateProduct(sauce)
    expect(fromPayload.claims.map((c) => c.current.status)).toEqual(fromSeed.claims.map((c) => c.current.status))
    expect(fromPayload.claims.map((c) => c.ruleId)).toEqual(fromSeed.claims.map((c) => c.ruleId))
    expect(fromPayload.claims[1].claimText).toBe('0 添加防腐剂')
  })

  it('损坏载荷不抛错', () => {
    expect(decodePayload('%%%not-a-payload%%%').ok).toBe(false)
  })
})
