import { describe, expect, it } from 'vitest'
import { __test__ } from '../server/barcode.mjs'
import { extractMerchantCode } from '../src/lib/barcode'

function mockRes() {
  return {
    statusCode: 0,
    writableEnded: false,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(k: string, v: string) {
      this.headers[k] = v
    },
    end(s: string) {
      this.body = s
      this.writableEnded = true
    },
  }
}

describe('服务端 /api/barcode 纯函数与契约（不发起真实网络请求）', () => {
  it('条码格式：只接受 8–14 位纯数字', () => {
    expect(__test__.normalizeBarcode('3017620422003')).toBe('3017620422003')
    expect(__test__.normalizeBarcode(' 69012345 ')).toBe('69012345')
    expect(__test__.normalizeBarcode('1234567')).toBeNull()
    expect(__test__.normalizeBarcode('123456789012345')).toBeNull()
    expect(__test__.normalizeBarcode('69012345abc')).toBeNull()
    expect(__test__.normalizeBarcode(null)).toBeNull()
  })

  it('本地用户提供档案：barcode 字段存在时精确匹配并标记来源', () => {
    const products = [
      { id: 'arch-01', name: '甲', barcode: '6900000000001' },
      { id: 'arch-02', name: '乙', barcode: '6900000000002' },
      { id: 'arch-03', name: '丙' },
    ]
    const hit = __test__.matchLocalProduct(products, '6900000000002')
    expect(hit?.id).toBe('arch-02')
    expect(hit?.source).toBe('provided')
    expect(hit?.reviewed).toBe(false)
    expect(__test__.matchLocalProduct(products, '6900000000009')).toBeNull()
    expect(__test__.matchLocalProduct(products, '')).toBeNull()
  })

  it('OFF 营养字段映射：单位换算、缺失不补 0、显式 0 保留', () => {
    const out = __test__.mapOffNutriments({
      'energy-kcal_100g': 539,
      proteins_100g: 6.3,
      fat_100g: 30.9,
      'saturated-fat_100g': 10.6,
      carbohydrates_100g: 57.5,
      sugars_100g: 56.3,
      fiber_100g: 0,
      sodium_100g: 0.0428,
    })
    expect(out.energyKcal).toBe(539)
    expect(out.protein).toBe(6.3)
    expect(out.fat).toBe(30.9)
    expect(out.saturatedFat).toBe(10.6)
    expect(out.carb).toBe(57.5)
    expect(out.sugar).toBe(56.3)
    expect(out.fiber).toBe(0)
    expect(out.sodium).toBe(42.8)
    expect('transFat' in out).toBe(false)
    expect('cholesterol' in out).toBe(false)

    const chol = __test__.mapOffNutriments({ 'cholesterol_100g': 0.012, sodium_100g: 0, 'trans-fat_100g': 0.2 })
    expect(chol.cholesterol).toBe(12)
    expect(chol.sodium).toBe(0)
    expect(chol.transFat).toBe(0.2)

    expect(__test__.mapOffNutriments(null)).toEqual({})
    expect(__test__.mapOffNutriments({ proteins_100g: 'abc', fat_100g: -1 })).toEqual({})
  })

  it('OFF 产品映射：中文名优先、缺省不编造、来源与许可说明齐全', () => {
    const mapped = __test__.mapOffProduct(
      {
        product_name: 'Nutella',
        product_name_zh: '能多益榛果可可酱',
        brands: 'Ferrero, Nutella',
        quantity: '400 g',
        ingredients_text: 'Sugar, palm oil, hazelnuts',
        ingredients_text_zh: '白砂糖、棕榈油、榛子',
        nutriments: { 'energy-kcal_100g': 539, sodium_100g: 0.0428 },
        image_front_url: 'https://images.openfoodfacts.org/front.jpg',
      },
      '3017620422003',
    )
    expect(mapped.product.id).toBe('off-3017620422003')
    expect(mapped.product.name).toBe('能多益榛果可可酱')
    expect(mapped.product.brand).toBe('Ferrero, Nutella')
    expect(mapped.product.spec).toBe('400 g')
    expect(mapped.product.ingredientsText).toBe('白砂糖、棕榈油、榛子')
    expect(mapped.product.basis).toEqual({ type: '100g' })
    expect(mapped.product.source).toBe('off')
    expect(mapped.product.reviewed).toBe(false)
    expect(mapped.product.synthetic).toBe(false)
    expect(mapped.product.claims).toEqual([])
    expect(mapped.product.barcode).toBe('3017620422003')
    expect(mapped.product.note).toContain('Open Food Facts')
    expect(mapped.product.note).toContain('ODbL')
    expect(mapped.product.note).toContain('以包装实物为准')
    expect(mapped.product.nutrition).toEqual({ energyKcal: 539, sodium: 42.8 })
    expect(mapped.image).toBe('https://images.openfoodfacts.org/front.jpg')

    const bare = __test__.mapOffProduct({}, '6901234567892')
    expect(bare.product.name).toBe('条码 6901234567892')
    expect(bare.product.ingredientsText).toBe('')
    expect(bare.product.nutrition).toEqual({})
    expect(bare.image).toBeUndefined()
    expect('brand' in bare.product).toBe(false)
  })

  it('HTTP 契约：非法条码 400、非 GET 405，且不触网', async () => {
    const badReq = { method: 'GET', url: '/api/barcode?code=abc', headers: {}, socket: {} }
    const badRes = mockRes()
    await __test__.handleBarcode(badReq, badRes, {})
    expect(badRes.statusCode).toBe(400)
    expect(JSON.parse(badRes.body)).toEqual({ ok: false, error: 'bad_code' })

    const postReq = { method: 'POST', url: '/api/barcode?code=3017620422003', headers: {}, socket: {}, resume() {} }
    const postRes = mockRes()
    await __test__.handleBarcode(postReq, postRes, {})
    expect(postRes.statusCode).toBe(405)
    expect(JSON.parse(postRes.body)).toEqual({ ok: false, error: 'method_not_allowed' })
  })
})

describe('商家公示码解析（/scan 拍商家码 → /m?d=）', () => {
  it('支持完整链接、站内路径与 d= 参数', () => {
    expect(extractMerchantCode('https://food-verified.traesite.cn/m?d=abc_123-XYZ')).toBe('abc_123-XYZ')
    expect(extractMerchantCode('/m?d=demo-1')).toBe('demo-1')
    expect(extractMerchantCode('m?d=demo-2')).toBe('demo-2')
    expect(extractMerchantCode('d=demo-3')).toBe('demo-3')
    expect(extractMerchantCode('?d=demo-4&x=1')).toBe('demo-4')
  })

  it('普通条码与无关链接不误判为商家码', () => {
    expect(extractMerchantCode('6901234567892')).toBeNull()
    expect(extractMerchantCode('https://food-verified.traesite.cn/products')).toBeNull()
    expect(extractMerchantCode('https://food-verified.traesite.cn/m')).toBeNull()
    expect(extractMerchantCode('')).toBeNull()
  })
})
