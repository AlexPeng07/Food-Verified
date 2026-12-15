import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { __test__ } from '../server/ingredient.mjs'
import { archiveProducts } from '../src/lib/seed'
import { evaluateProduct } from '../src/lib/engine'
import { makeLocalIngredientRoles, parseIngredientRolesResult } from '../src/lib/ingredientRoles'

const FORBIDDEN = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
const NEGATING = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|无法对比|暂无数据|暂无记录|暂无|不负责任|不补\s*0/

function assertClean(text: string) {
  for (const w of FORBIDDEN) expect(text).not.toContain(w)
  expect(NEGATING.test(text)).toBe(false)
}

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

function mockReq(method: string, body?: unknown) {
  const req = new EventEmitter() as EventEmitter & Record<string, unknown>
  req.method = method
  req.url = '/api/ingredient'
  req.headers = { 'content-type': 'application/json' }
  req.socket = {}
  req.resume = () => undefined
  if (body !== undefined) {
    process.nextTick(() => {
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
    })
  } else if (method === 'POST') {
    process.nextTick(() => req.emit('end'))
  }
  return req
}

const JUICE_BODY = {
  product: {
    name: '美汁源 果粒橙 橙汁饮料',
    category: '橙汁饮料',
    spec: '450 mL',
    basis: { type: '100ml' },
    ingredientsText: '水、果葡糖浆、橙肉、白砂糖、浓缩橙汁、食品添加剂（柠檬酸、柠檬酸钠、β-胡萝卜素）、食用香精、维生素C',
    nutrition: { energyKcal: 39.9, protein: 0, fat: 0, carb: 9.4, sugar: 9.4, sodium: 22 },
    claims: [{ text: '含维生素C' }],
  },
}

describe('成分与作用解读（点击成分看它是什么、起什么作用）', () => {
  it('本机说明覆盖每个配料节点，且不含禁用词与否定措辞', () => {
    const ev = evaluateProduct({
      id: 'juice',
      name: JUICE_BODY.product.name,
      category: JUICE_BODY.product.category,
      spec: JUICE_BODY.product.spec,
      basis: { type: '100ml' },
      nutrition: { ...JUICE_BODY.product.nutrition },
      ingredientsText: JUICE_BODY.product.ingredientsText,
      claims: [],
      source: 'photo',
    })
    const out = makeLocalIngredientRoles(ev.product, ev.ingredients)
    expect(out.source).toBe('local')
    expect(out.items.length).toBeGreaterThanOrEqual(8)
    expect(out.overview.length).toBeGreaterThan(10)
    assertClean(out.overview)
    for (const node of ev.ingredients) {
      const hit = out.items.find((it) => node.name.includes(it.name) || it.name.includes(node.name) || node.raw.includes(it.name))
      expect(hit).toBeTruthy()
      assertClean(hit!.what)
      assertClean(hit!.role)
      expect(hit!.role.length).toBeGreaterThan(4)
    }
    // 添加剂或常见配料应给出功能说明
    expect(out.items.some((it) => it.name.includes('柠檬酸'))).toBe(true)
    expect(out.items.some((it) => it.name.includes('维生素C'))).toBe(true)
  })

  it('历史档案商品也能生成本机说明', () => {
    const product = archiveProducts[0]
    const ev = evaluateProduct(product)
    const out = makeLocalIngredientRoles(product, ev.ingredients)
    assertClean(out.overview)
    expect(out.items.length).toBeGreaterThanOrEqual(2)
  })

  it('服务端请求体校验：净化字段并拒绝缺名称或缺配料表', () => {
    expect(__test__.validateIngredientBody(null).error).toBe('bad_request')
    expect(__test__.validateIngredientBody({ product: {} }).error).toBe('bad_name')
    expect(__test__.validateIngredientBody({ product: { name: '测试', ingredientsText: '' } }).error).toBe('bad_ingredients')
    const ok = __test__.validateIngredientBody(JUICE_BODY)
    expect(ok.error).toBeUndefined()
    expect(ok.name).toBe('美汁源 果粒橙 橙汁饮料')
    expect(ok.basisLabel).toBe('每 100 mL')
    expect(ok.nutrition.sugar).toBe(9.4)
  })

  it('配料原文拆分保留括号内容', () => {
    const list = __test__.splitIngredients(JUICE_BODY.product.ingredientsText)
    expect(list[0]).toBe('水')
    expect(list.some((x: string) => x.includes('食品添加剂（柠檬酸、柠檬酸钠、β-胡萝卜素）'))).toBe(true)
    expect(list.includes('食用香精')).toBe(true)
    expect(list.includes('维生素C')).toBe(true)
  })

  it('服务端本地回退稳定可用，未配置 AI 时不发起网络请求', async () => {
    const facts = __test__.validateIngredientBody(JUICE_BODY)
    const out = __test__.localIngredientExplain(facts)
    expect(out.overview.length).toBeGreaterThan(10)
    expect(out.items.length).toBeGreaterThanOrEqual(2)
    assertClean(out.overview)
    for (const it of out.items) {
      assertClean(it.what)
      assertClean(it.role)
    }

    const realFetch = globalThis.fetch
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as unknown as typeof fetch
    try {
      const env = { DEEPSEEK_API_KEY: '' }
      const getRes = mockRes()
      await __test__.handleIngredient(mockReq('GET'), getRes, env)
      expect(JSON.parse(getRes.body).configured).toBe(false)
      const postRes = mockRes()
      await __test__.handleIngredient(mockReq('POST', JUICE_BODY), postRes, env)
      const json = JSON.parse(postRes.body)
      expect(json.ok).toBe(true)
      expect(json.source).toBe('local')
      expect(json.result.items.length).toBeGreaterThanOrEqual(2)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('AI 输出校验：配料名必须来自原文、禁用词与不足两项回落本地', () => {
    const facts = __test__.validateIngredientBody(JUICE_BODY)
    const fallback = __test__.localIngredientExplain(facts)
    const good = {
      overview: '橙汁饮料，配料以水、果葡糖浆、橙肉为主，每 100 mL 糖 9.4 g。',
      items: [
        { name: '水', what: '饮料的基础原料。', role: '作为主要基底，溶解并承载其他配料。' },
        { name: '果葡糖浆', what: '由果糖和葡萄糖组成的淀粉糖浆。', role: '提供甜味，是糖的主要来源之一。' },
        { name: '维生素C', what: '水溶性维生素，也用作营养强化剂。', role: '补充维生素C，对应包装上的含维生素C。' },
      ],
    }
    const accepted = __test__.validateIngredientOutput(good, fallback, facts.ingredientsText)
    expect(accepted).not.toBe(fallback)
    expect(accepted.items).toHaveLength(3)

    // 编造的配料被过滤，只剩不足两项时回落
    const invented = {
      ...good,
      items: [{ name: '不存在的配料', what: '编造内容', role: '编造用途' }, ...good.items.slice(0, 1)],
    }
    expect(__test__.validateIngredientOutput(invented, fallback, facts.ingredientsText)).toBe(fallback)
    // 禁用词回落
    expect(
      __test__.validateIngredientOutput(
        { ...good, items: [{ ...good.items[0], role: '很健康，推荐购买。' }, ...good.items.slice(1)] },
        fallback,
        facts.ingredientsText,
      ),
    ).toBe(fallback)
    expect(__test__.validateIngredientOutput(null, fallback, facts.ingredientsText)).toBe(fallback)
  })

  it('客户端解析服务端结构，异常结构返回 null', () => {
    const ok = parseIngredientRolesResult(
      {
        overview: '橙汁饮料整体说明。',
        items: [{ name: '水', what: '基础原料。', role: '作为基底。' }],
      },
      'ai',
      'deepseek-flash',
    )
    expect(ok?.source).toBe('ai')
    expect(ok?.items).toHaveLength(1)
    expect(parseIngredientRolesResult({ overview: '', items: [] }, 'ai')).toBeNull()
  })
})
