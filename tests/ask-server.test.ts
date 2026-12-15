import { describe, expect, it } from 'vitest'
import { COPY } from '../src/lib/copy'
import { answerQuestion, searchKnowledge as localSearch } from '../src/lib/ask'
import { __test__ } from '../server/ask.mjs'

const S1 = { id: 's1', kind: 'claim', title: '声称：无糖', snippet: '糖 ≤0.5 g/100g', ref: 'GB 28050—2011 附录C 表C.1' }
const S2 = { id: 's2', kind: 'faq', title: '常见问答', snippet: '示例', ref: '常见问答' }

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

describe('服务端 /api/ask 基础契约', () => {
  it('无结果固定话术与 COPY.aiNoResult 逐字一致', () => {
    expect(__test__.NO_RESULT_TEXT).toBe(COPY.aiNoResult)
  })

  it('配置状态：有 key 且未设 manual 才算已配置，模型默认 deepseek-flash', () => {
    const empty = __test__.deepseekStatus({})
    expect(empty.askConfigured).toBe(false)
    expect(empty.provider).toBe('manual')

    const ok = __test__.deepseekStatus({ DEEPSEEK_API_KEY: 'test-key' })
    expect(ok.configured).toBe(true)
    expect(ok.askConfigured).toBe(true)
    expect(ok.provider).toBe('deepseek')
    expect(ok.model).toBe('deepseek-flash')

    const manual = __test__.deepseekStatus({ DEEPSEEK_API_KEY: 'test-key', ASK_PROVIDER: 'manual' })
    expect(manual.askConfigured).toBe(false)
    expect(manual.provider).toBe('manual')

    const custom = __test__.deepseekStatus({ DEEPSEEK_API_KEY: 'test-key', ASK_MODEL: 'deepseek-v4-pro' })
    expect(custom.model).toBe('deepseek-v4-pro')
  })

  it('GET 返回配置状态；未配置 POST 直接 503 且不发起上游请求', async () => {
    const getReq = { method: 'GET', headers: {}, socket: {} }
    const getRes = mockRes()
    await __test__.handleAsk(getReq, getRes, {})
    expect(getRes.statusCode).toBe(200)
    const status = JSON.parse(getRes.body) as { configured: boolean; provider: string; model: string }
    expect(status.configured).toBe(false)
    expect(status.provider).toBe('manual')

    const postReq = { method: 'POST', headers: {}, socket: {}, resume() {} }
    const postRes = mockRes()
    await __test__.handleAsk(postReq, postRes, {})
    expect(postRes.statusCode).toBe(503)
    expect(JSON.parse(postRes.body)).toEqual({ ok: false, error: 'unconfigured' })

    const putReq = { method: 'PUT', headers: {}, socket: {}, resume() {} }
    const putRes = mockRes()
    await __test__.handleAsk(putReq, putRes, {})
    expect(putRes.statusCode).toBe(405)
  })

  it('请求体校验：问题 ≤500 字、图片 dataURL 合法且 ≤1.5M 字符', () => {
    expect(__test__.validateAskBody({})).toEqual({ error: 'empty' })
    expect(__test__.validateAskBody({ question: '   ' })).toEqual({ error: 'empty' })
    expect(__test__.validateAskBody({ question: 'x'.repeat(501) })).toEqual({ error: 'question_too_long' })

    const ok = __test__.validateAskBody({ question: '  无糖的条件是什么  ' })
    expect(ok).toEqual({ question: '无糖的条件是什么', image: null })

    expect(__test__.validateAskBody({ question: 'x', image: 'http://x/a.jpg' })).toEqual({ error: 'bad_image' })
    expect(__test__.validateAskBody({ question: 'x', image: 'data:text/plain;base64,AAAA' })).toEqual({ error: 'bad_image' })
    expect(__test__.validateAskBody({ question: 'x', image: 'data:image/jpeg;base64,' + 'A'.repeat(1_500_001) })).toEqual({
      error: 'image_too_large',
    })
    expect(__test__.validateAskBody({ image: 'data:image/png;base64,AAAA' })).toEqual({
      question: '',
      image: 'data:image/png;base64,AAAA',
    })
  })
})

describe('服务端知识检索与来源约束', () => {
  it('能检索到声称规则、社区用户上传档案与相关条款，无关问题返回空', () => {
    const claimHits = __test__.searchKnowledge('“0 蔗糖”能说成“无糖”吗？')
    expect(claimHits.some((s) => s.id === 'claim-sugar.free')).toBe(true)
    expect(claimHits.length).toBeGreaterThan(0)
    expect(claimHits.length).toBeLessThanOrEqual(8)

    const productHits = __test__.searchKnowledge('雪碧有糖吗')
    const product = productHits.find((s) => s.id === 'product-arch-02')
    expect(product).toBeTruthy()
    expect(product?.kind).toBe('product')
    expect(product?.to).toBe('/products/arch-02')
    expect(product?.ref).toContain('社区用户上传')

    expect(__test__.searchKnowledge('火星殖民天气')).toEqual([])
  })

  it('本机降级检索与服务端检索一致（含 product 类型）', () => {
    const localProduct = localSearch('雪碧有糖吗').find((s) => s.id === 'product-arch-02')
    expect(localProduct).toBeTruthy()
    expect(localProduct?.kind).toBe('product')
    expect(localProduct?.to).toBe('/products/arch-02')

    const localClaim = localSearch('“0 蔗糖”能说成“无糖”吗？')
    expect(localClaim.some((s) => s.id === 'claim-sugar.free')).toBe(true)

    const none = answerQuestion('火星殖民天气')
    expect(none.found).toBe(false)
    expect(none.text).toBe(COPY.aiNoResult)
  })

  it('上下文按 [S1]..[Sn] 编号，提示词强制只用来源与引用格式', () => {
    const ctx = __test__.buildContext([S1, S2])
    expect(ctx).toContain('[S1]（声称规则）声称：无糖')
    expect(ctx).toContain('[S2]（常见问答）常见问答')
    expect(ctx.indexOf('[S1]')).toBeLessThan(ctx.indexOf('[S2]'))

    const prompt = __test__.ASK_SYSTEM_PROMPT
    expect(prompt).toContain('只能依据下面编号为 [S1]..[Sn] 的资料回答')
    expect(prompt).toContain('NO_RESULT')
    expect(prompt).toContain('"used":[1]')
    expect(prompt).toContain('不做疾病诊断或治疗建议')
    expect(prompt).toContain('图片只用于识别问题对象，不独立判定')

    const messages = __test__.buildAskMessages({
      question: '无糖的条件是什么？',
      sources: [S1, S2],
      recognized: { name: '雪碧', claims: [{ text: '无糖' }], ingredientsText: '水、二氧化碳' },
    })
    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain('[S1]（声称规则）声称：无糖')
    expect(messages[1].content).toContain('用户问题：无糖的条件是什么？')
    expect(messages[1].content).toContain('不独立判定')
  })

  it('带图检索词由问题与识别字段拼接，不做判定', () => {
    const q = __test__.buildRetrievalQuery('这个能吃吗', {
      name: '雪碧',
      spec: '500毫升',
      ingredientsText: '水、二氧化碳、柠檬酸',
      claims: [{ text: '无糖' }, '零卡'],
    })
    expect(q).toContain('这个能吃吗')
    expect(q).toContain('雪碧')
    expect(q).toContain('500毫升')
    expect(q).toContain('水、二氧化碳、柠檬酸')
    expect(q).toContain('无糖')
    expect(q).toContain('零卡')
    expect(__test__.buildRetrievalQuery('只有问题', null)).toBe('只有问题')
  })

  it('引用校验：序号必须有效、回答必须带 [S#]、不得出现结论词', () => {
    const good = __test__.validateCitedAnswer({ used: [1], answer: '按标签标示值与条件比对 [S1]。' }, [S1, S2])
    expect(good.ok).toBe(true)
    if (good.ok) {
      expect(good.answer).toBe('按标签标示值与条件比对 [S1]。')
      expect(good.used).toEqual([1])
      expect(good.cited).toEqual([1])
      expect(good.sources.length).toBe(2)
    }

    expect(__test__.validateCitedAnswer({ used: [], answer: '看 [S1]' }, [S1]).ok).toBe(false)
    expect(__test__.validateCitedAnswer({ used: [3], answer: '看 [S3]' }, [S1]).ok).toBe(false)
    const merged = __test__.validateCitedAnswer({ used: [1], answer: '看 [S2]' }, [S1, S2])
    expect(merged.ok).toBe(true)
    if (merged.ok) expect(merged.used).toEqual([1, 2])
    expect(__test__.validateCitedAnswer({ used: [1], answer: '没有任何引用' }, [S1]).ok).toBe(false)
    expect(__test__.validateCitedAnswer({ used: [1], answer: '这款产品合格 [S1]' }, [S1]).ok).toBe(false)
    expect(__test__.validateCitedAnswer({ used: [1], answer: 'NO_RESULT' }, [S1]).ok).toBe(false)
    expect(__test__.validateCitedAnswer({ used: [1], answer: 'x'.repeat(1201) + ' [S1]' }, [S1]).ok).toBe(false)
    expect(__test__.validateCitedAnswer(null, [S1]).ok).toBe(false)

    const standardName = __test__.validateCitedAnswer(
      { used: [1], answer: '依据食品安全国家标准 GB 28050，糖 ≤0.5 g/100g 可标“无糖” [S1]。' },
      [S1],
    )
    expect(standardName.ok).toBe(true)
  })
})
