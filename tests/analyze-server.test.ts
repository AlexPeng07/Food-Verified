import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { __test__ } from '../server/analyze.mjs'

const FORBIDDEN = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
const NEGATING = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|不负责任|不补\s*0/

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

function mockReq(method: string, url = '/', body?: unknown) {
  const req = new EventEmitter() as EventEmitter & Record<string, unknown>
  req.method = method
  req.url = url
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

function sample(patch: { kcal?: number; date?: string; question?: string } = {}) {
  const body: Record<string, unknown> = {
    profile: {
      stage: 'adult',
      bmiBand: '正常',
      goal: '维持体重',
      activity: '轻度活动（每周 1–3 次）',
      energy: 1800,
      protein: [54, 90],
      fat: [40, 60],
      carb: [225, 293],
      fiberTarget: 25,
      sodiumMax: 2000,
    },
    day: {
      date: patch.date ?? '2026-12-14',
      items: 3,
      kcal: patch.kcal ?? 1200,
      protein: 40.5,
      fat: 30.2,
      carb: 160.1,
      fiber: 6.3,
      sodium: 1800,
      meals: [
        { slot: '早餐', kcal: 300 },
        { slot: '午餐', kcal: 600 },
        { slot: '晚餐', kcal: 300 },
      ],
      topEnergy: [{ name: '米饭', kcal: 230 }],
      topSodium: [{ name: '方便面', mg: 1100 }],
      gaps: [{ nutrient: '蛋白质', gap: 13.5, unit: 'g', foods: [{ name: '鸡胸肉', grams: 70 }] }],
      unmatched: 0,
    },
    week: { recordedDays: 2, avgKcal: 1500, avgProtein: 48.2, avgSodium: 1700, sodiumDays: 2, sodiumInDays: 2 },
  }
  if (patch.question) body.question = patch.question
  return body
}

const AI_OUTPUT = {
  headline: '蛋白质还有 13 g 空间',
  summary: '今天已记录 1200 kcal，蛋白质 40.5 g，距参考下限还差约 13.5 g；钠 1800 mg，在参考上限内。',
  insights: [
    { title: '蛋白质还可以补', text: '下一餐可参考 70 g 鸡胸肉或同类食物，接近参考区间下限。' },
    { title: '钠还有参考空间', text: '今天钠 1800 mg，距参考上限还有 200 mg，下一餐可以选清淡一些的搭配。' },
  ],
  actions: [
    { label: '更新记录', to: '/diary' },
    { label: '去食物库', to: '/foods' },
  ],
  answer: '',
}

function fetchReturning(content: unknown, ok = true) {
  return vi.fn(async () => ({
    ok,
    status: ok ? 200 : 502,
    json: async () => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }),
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('服务端 /api/analyze 契约与校验（不发起真实网络请求）', () => {
  it('请求体校验：拒绝缺字段与非法结构，净化字符串并限制追问长度', () => {
    expect(__test__.validateAnalyzeBody(null).error).toBe('bad_request')
    expect(__test__.validateAnalyzeBody([]).error).toBe('bad_request')
    expect(__test__.validateAnalyzeBody({ day: {} }).error).toBe('bad_profile')
    expect(__test__.validateAnalyzeBody({ profile: {} }).error).toBe('bad_day')
    expect(__test__.validateAnalyzeBody({ profile: {}, day: {}, week: 'x' }).error).toBe('bad_week')

    const minimal = __test__.validateAnalyzeBody({ profile: {}, day: {} }) as unknown as Record<string, unknown>
    expect(minimal.error).toBeUndefined()
    expect((minimal.profile as Record<string, unknown>).fiberTarget).toBe(25)
    expect((minimal.profile as Record<string, unknown>).sodiumMax).toBe(2000)
    expect((minimal.day as Record<string, unknown>).items).toBe(0)

    const dirty = sample({ question: `晚餐怎么搭配？${'啊'.repeat(300)}` })
    ;(dirty.profile as Record<string, unknown>).bmiBand = '正常\u0000\n<script>'
    ;(dirty.day as Record<string, unknown>).kcal = 99999999
    const cleaned = __test__.validateAnalyzeBody(dirty) as unknown as Record<string, unknown>
    expect((cleaned.profile as Record<string, unknown>).bmiBand).not.toContain('\u0000')
    expect((cleaned.day as Record<string, unknown>).kcal).toBe(20000)
    expect(String(cleaned.question).length).toBe(120)
    expect(cleaned.refresh).toBe(false)
  })

  it('本地回退解读：结构完整、无结论词与自我否定措辞，追问返回 answer', () => {
    const facts = __test__.validateAnalyzeBody(sample({ question: '蛋白质怎么补？' }))
    const fb = __test__.fallbackAnalysis(facts)
    expect(fb.headline.length).toBeGreaterThan(3)
    expect(fb.summary.length).toBeGreaterThan(10)
    expect(fb.insights.length).toBeGreaterThanOrEqual(1)
    expect(fb.actions.length).toBeGreaterThanOrEqual(2)
    expect(fb.answer).toBeTruthy()
    assertClean(JSON.stringify(fb))
    for (const a of fb.actions) expect(__test__.ANALYSIS_TARGETS.map(([to]) => to)).toContain(a.to)

    const emptyFacts = __test__.validateAnalyzeBody({
      profile: { energy: 1800, protein: [54, 90] },
      day: { items: 0, kcal: 0, date: '2026-12-14' },
      week: {},
      question: '',
    })
    const emptyFb = __test__.fallbackAnalysis(emptyFacts)
    expect(emptyFb.headline).toContain('一餐')
    expect(emptyFb.answer).toBeUndefined()
    assertClean(JSON.stringify(emptyFb))
  })

  it('输出校验：拒绝结构缺失、超长、结论词、自我否定与非法入口', () => {
    const facts = __test__.validateAnalyzeBody(sample())
    const fb = __test__.fallbackAnalysis(facts)
    const ok = __test__.validateAnalyzeOutput(AI_OUTPUT, fb, '')
    expect(ok.headline).toBe(AI_OUTPUT.headline)
    expect(ok.insights).toHaveLength(2)
    expect(ok.actions.map((a) => a.to)).toEqual(['/diary', '/foods'])
    expect(ok.answer).toBeUndefined()

    expect(__test__.validateAnalyzeOutput(null, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, insights: [] }, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, headline: '这款产品很健康' }, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, summary: '以上仅供参考，不构成任何意见。' }, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, summary: '今天暂无数据，无法与参考对比。' }, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, insights: [{ title: '达标提示', text: '这份记录已经达标，可以放心吃。' }] }, fb, '')).toEqual(fb)
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, headline: '这'.repeat(40) }, fb, '')).toEqual(fb)

    // 非法或跨端入口被过滤；全部非法时回落到 fallback 的允许入口
    const badRoutes = __test__.validateAnalyzeOutput(
      { ...AI_OUTPUT, actions: [{ label: '去商家端', to: '/merchant' }, { label: '跳外链', to: 'https://evil.example' }] },
      fb,
      '',
    )
    expect(badRoutes.actions).toEqual(fb.actions)
    const mixed = __test__.validateAnalyzeOutput(
      { ...AI_OUTPUT, actions: [{ label: '去商家端', to: '/merchant' }, { label: '去记一餐', to: '/diary' }, { label: '重复', to: '/diary' }] },
      fb,
      '',
    )
    expect(mixed.actions).toEqual([{ label: '去记一餐', to: '/diary' }])

    // 有追问时必须带有效 answer
    expect(__test__.validateAnalyzeOutput(AI_OUTPUT, fb, '蛋白质怎么补？')).toEqual(fb)
    const answered = __test__.validateAnalyzeOutput({ ...AI_OUTPUT, answer: '加约 70 g 鸡胸肉就能更接近参考区间下限。' }, fb, '蛋白质怎么补？')
    expect(answered.answer).toContain('70 g')
    // 无追问时回答字段不保留
    expect(__test__.validateAnalyzeOutput({ ...AI_OUTPUT, answer: '多余回答' }, fb, '').answer).toBeUndefined()
  })

  it('提示词：只依据汇总数据、只输出 JSON、关闭结论词与否定措辞、入口白名单', () => {
    const facts = __test__.validateAnalyzeBody(sample({ question: '晚餐怎么搭配？' }))
    const msgs = __test__.buildAnalyzeMessages(facts)
    expect(msgs[0].role).toBe('system')
    expect(msgs[0].content).toContain('只输出一个 JSON 对象')
    expect(msgs[0].content).toContain('只依据这份摘要分析')
    expect(msgs[0].content).toContain('不要写免责声明或否定自己的话')
    expect(msgs[0].content).toContain('仅供参考、不构成、非官方、未做检测')
    expect(msgs[1].content).toContain('/diary（去记一餐）')
    expect(msgs[1].content).toContain('/foods（去食物库）')
    expect(msgs[1].content).not.toContain('/merchant')
    expect(msgs[1].content).toContain('"energyTarget":1800')
    expect(msgs[1].content).toContain('用户追问：晚餐怎么搭配？')
  })

  it('HTTP 契约：GET 状态、未配置时 POST 返回本地解读、非法请求 400、方法限制 405', async () => {
    const getRes = mockRes()
    await __test__.handleAnalyze(mockReq('GET'), getRes, {})
    expect(getRes.statusCode).toBe(200)
    expect(JSON.parse(getRes.body)).toMatchObject({ configured: false, provider: 'manual' })

    const postRes = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', sample()), postRes, {})
    expect(postRes.statusCode).toBe(200)
    const body = JSON.parse(postRes.body) as { ok: boolean; source: string; analysis: { headline: string; insights: unknown[] } }
    expect(body.ok).toBe(true)
    expect(body.source).toBe('local')
    expect(body.analysis.headline.length).toBeGreaterThan(3)
    expect(body.analysis.insights.length).toBeGreaterThan(0)
    assertClean(JSON.stringify(body.analysis))

    const badRes = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', {}), badRes, {})
    expect(badRes.statusCode).toBe(400)
    expect(JSON.parse(badRes.body).ok).toBe(false)

    const putRes = mockRes()
    await __test__.handleAnalyze(mockReq('PUT'), putRes, {})
    expect(putRes.statusCode).toBe(405)
  })

  it('已配置 AI：调用 DeepSeek 时关闭思考并校验输出；命中缓存与 refresh 重新生成', async () => {
    const env = { DEEPSEEK_API_KEY: 'test-key' }
    const fetchMock = fetchReturning(AI_OUTPUT)
    vi.stubGlobal('fetch', fetchMock)

    const res1 = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', sample({ kcal: 1201 })), res1, env)
    expect(res1.statusCode).toBe(200)
    const body1 = JSON.parse(res1.body) as { ok: boolean; source: string; analysis: { headline: string; insights: unknown[] } }
    expect(body1.source).toBe('ai')
    expect(body1.analysis.headline).toBe(AI_OUTPUT.headline)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const call = fetchMock.mock.calls[0] as unknown as [string, { body: string; headers: Record<string, string> }]
    const sent = JSON.parse(call[1].body) as { thinking: { type: string }; model: string; max_tokens: number; messages: { role: string; content: string }[] }
    expect(sent.thinking).toEqual({ type: 'disabled' })
    expect(sent.model).toBe('deepseek-flash')
    expect(sent.messages[0].content).toContain('AI 个性化饮食分析助手')
    expect(call[1].headers.Authorization).toBe('Bearer test-key')

    // 同一份汇总再次请求 → 命中服务端缓存，不重复调用
    const res2 = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', sample({ kcal: 1201 })), res2, env)
    expect(JSON.parse(res2.body)).toMatchObject({ ok: true, source: 'ai', cached: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // refresh: true → 重新调用模型
    const refreshBody = { ...sample({ kcal: 1201 }), refresh: true }
    const res3 = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', refreshBody), res3, env)
    expect(JSON.parse(res3.body)).toMatchObject({ ok: true, source: 'ai' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('已配置 AI 但输出越界或上游失败时，回落到本地解读', async () => {
    const env = { DEEPSEEK_API_KEY: 'test-key' }
    vi.stubGlobal('fetch', fetchReturning({ ...AI_OUTPUT, headline: '这款产品很健康' }))
    const badAi = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', sample({ kcal: 1301 })), badAi, env)
    expect(badAi.statusCode).toBe(200)
    expect(JSON.parse(badAi.body)).toMatchObject({ ok: true, source: 'local' })

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    const failed = mockRes()
    await __test__.handleAnalyze(mockReq('POST', '/api/analyze', sample({ kcal: 1302 })), failed, env)
    expect(failed.statusCode).toBe(200)
    expect(JSON.parse(failed.body)).toMatchObject({ ok: true, source: 'local' })
  })
})
