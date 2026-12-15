import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { __test__ } from '../server/interpret.mjs'
import { archiveProducts } from '../src/lib/seed'
import { evaluateProduct } from '../src/lib/engine'
import { interpretCacheKey, localInterpret, makeLocalResult } from '../src/lib/interpret'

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
  req.url = '/api/interpret'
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

const SAMPLE_BODY = {
  product: {
    name: '测试燕麦脆',
    category: '休闲食品',
    spec: '180g',
    basis: { type: '100g' },
    ingredientsText: '燕麦片、小麦粉、赤藓糖醇、植物油、食用盐、碳酸氢钠',
    nutrition: { energyKcal: 418, protein: 9.8, fat: 11.5, carb: 67.5, sugar: 7.8, fiber: 8.6, sodium: 95 },
    claims: [],
    allergens: ['gluten'],
  },
}

describe('商品逐条解读（无含量声称时不再空白）', () => {
  it('客户端本机解读：无声称商品也生成多条解读，且不含禁用词与否定措辞', () => {
    const product = archiveProducts.find((p) => p.claims.length === 0)!
    expect(product).toBeTruthy()
    const out = localInterpret(product)
    expect(out.overview.length).toBeGreaterThan(8)
    expect(out.items.length).toBeGreaterThanOrEqual(3)
    assertClean(out.overview)
    for (const it of out.items) {
      expect(it.title.length).toBeGreaterThanOrEqual(2)
      expect(it.text.length).toBeGreaterThanOrEqual(8)
      expect(it.basis.length).toBeGreaterThan(0)
      assertClean(it.title)
      assertClean(it.text)
      assertClean(it.basis)
    }
    const result = makeLocalResult(product)
    expect(result.source).toBe('local')
    expect(result.items.length).toBe(out.items.length)
  })

  it('解读缓存键对同一标签稳定，标签或营养表变化时改变', () => {
    const a = archiveProducts[0]
    const b = archiveProducts[1]
    expect(interpretCacheKey(a)).toBe(interpretCacheKey({ ...a }))
    expect(interpretCacheKey(a)).not.toBe(interpretCacheKey(b))
    const changed = { ...a, nutrition: { ...a.nutrition, sodium: (a.nutrition.sodium ?? 0) + 10 } }
    expect(interpretCacheKey(changed)).not.toBe(interpretCacheKey(a))
  })

  it('服务端请求体校验：净化字段、限制长度与数值范围', () => {
    expect(__test__.validateInterpretBody(null).error).toBe('bad_request')
    expect(__test__.validateInterpretBody({ product: {} }).error).toBe('bad_name')
    const ok = __test__.validateInterpretBody({
      product: {
        name: '  测试 商品  ',
        basis: { type: 'serving', servingSize: 30, servingUnit: 'g' },
        ingredientsText: '水、白砂糖',
        nutrition: { sodium: 999999999, protein: -5, carb: 12.3 },
        claims: [],
        allergens: ['milk', 'milk'],
      },
    })
    expect(ok.error).toBeUndefined()
    expect(ok.name).toBe('测试 商品')
    expect(ok.basisLabel).toContain('每份 30 g')
    expect(ok.nutrition.sodium).toBe(100000)
    expect(ok.nutrition.protein).toBe(0)
    expect(ok.allergens).toEqual(['milk'])
  })

  it('服务端本地回退：未配置 AI 时返回稳定解读，覆盖配料、营养与致敏', () => {
    const facts = __test__.validateInterpretBody(SAMPLE_BODY)
    const out = __test__.localInterpret(facts)
    expect(out.items.length).toBeGreaterThanOrEqual(3)
    expect(out.items.some((i) => i.title.includes('配料表'))).toBe(true)
    expect(out.items.some((i) => i.title.includes('能量'))).toBe(true)
    expect(out.items.some((i) => i.title.includes('钠'))).toBe(true)
    expect(out.items.some((i) => i.title.includes('致敏'))).toBe(true)
    assertClean(out.overview)
    for (const it of out.items) {
      assertClean(it.title)
      assertClean(it.text)
    }
  })

  it('AI 输出校验：结构完整才采用；少于 3 条、缺字段或含禁用词时回落本地', () => {
    const facts = __test__.validateInterpretBody(SAMPLE_BODY)
    const fallback = __test__.localInterpret(facts)
    const good = {
      overview: '每 100 g 约 418 kcal，配料以燕麦片为主，已整理 4 条要点。',
      items: [
        { title: '配料表结构', text: '前三位是燕麦片、小麦粉、赤藓糖醇，排在越前加入量通常越高。', basis: '标签配料表原文' },
        { title: '能量与供能成分', text: '每 100 g 能量 418 kcal，蛋白质 9.8 g，脂肪 11.5 g，碳水 67.5 g。', basis: '标签营养成分表' },
        { title: '钠与膳食纤维', text: '每 100 g 钠 95 mg，膳食纤维 8.6 g，糖 7.8 g。', basis: '标签营养成分表' },
      ],
    }
    const goodOut = __test__.validateInterpretOutput(good, fallback)
    expect(goodOut).not.toBe(fallback)
    expect(goodOut.items).toHaveLength(3)

    expect(__test__.validateInterpretOutput({ ...good, items: good.items.slice(0, 2) }, fallback)).toBe(fallback)
    expect(
      __test__.validateInterpretOutput({ ...good, items: [{ ...good.items[0], text: '这款产品很健康，推荐购买。' }, ...good.items.slice(1)] }, fallback),
    ).toBe(fallback)
    expect(__test__.validateInterpretOutput({ ...good, overview: '仅供参考的解读' }, fallback)).toBe(fallback)
    expect(__test__.validateInterpretOutput(null, fallback)).toBe(fallback)
  })

  it('未配置密钥时 POST 返回本地解读，GET 返回配置状态', async () => {
    const realFetch = globalThis.fetch
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as unknown as typeof fetch
    try {
      const env = { DEEPSEEK_API_KEY: '' }
      const getRes = mockRes()
      await __test__.handleInterpret(mockReq('GET'), getRes, env)
      expect(JSON.parse(getRes.body).configured).toBe(false)

      const postRes = mockRes()
      await __test__.handleInterpret(mockReq('POST', SAMPLE_BODY), postRes, env)
      const json = JSON.parse(postRes.body)
      expect(json.ok).toBe(true)
      expect(json.source).toBe('local')
      expect(json.result.items.length).toBeGreaterThanOrEqual(3)
      expect(fetchSpy).not.toHaveBeenCalled()
      assertClean(json.result.overview)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('无声称商品的规则摘要为正向解读提示', () => {
    const product = archiveProducts.find((p) => p.claims.length === 0)!
    const ev = evaluateProduct(product)
    expect(ev.claims).toHaveLength(0)
    expect(ev.summary.sentence).toContain('逐条解读')
    expect(ev.summary.sentence).not.toContain('没有可核验')
  })

  it('只有未收录宣传语时，摘要按配料与营养解读，不把未收录表述计成证据不足', () => {
    const base = archiveProducts.find((p) => p.claims.length === 0)!
    const product = { ...base, claims: [{ text: '真实果粒' }, { text: '全家好安心' }] }
    const ev = evaluateProduct(product)
    expect(ev.claims).toHaveLength(2)
    expect(ev.claims.every((c) => c.ruleId === null)).toBe(true)
    expect(ev.claims.every((c) => c.current.status === 'insufficient_evidence')).toBe(true)
    expect(ev.summary.status).toBe('not_applicable')
    expect(ev.summary.sentence).toContain('暂未收录')
    expect(ev.summary.sentence).toContain('逐条解读')
    expect(ev.summary.counts.insufficient_evidence).toBe(0)
  })
})
