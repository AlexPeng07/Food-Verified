import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { __test__ } from '../server/tip.mjs'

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

describe('服务端 /api/tip 契约与校验（不发起真实网络请求）', () => {
  it('请求体校验：角色、路径、状态摘要净化', () => {
    expect(__test__.validateTipBody({ role: 'user', path: '/home', facts: ' 未填身高体重；无核验记录 ' })).toMatchObject({
      role: 'user',
      path: '/home',
      facts: '未填身高体重；无核验记录',
    })
    expect(__test__.validateTipBody({ role: 'merchant', path: '/merchant/', facts: '产品 0 件' })).toMatchObject({ path: '/merchant' })
    expect(__test__.validateTipBody({ role: 'admin', path: '/' }).error).toBe('bad_role')
    expect(__test__.validateTipBody({ role: 'user', path: 'http://evil' }).error).toBe('bad_path')
    expect(__test__.validateTipBody({ role: 'user', path: '/../secret' }).error).toBe('bad_path')
    expect(__test__.validateTipBody(null).error).toBe('bad_request')
  })

  it('提示文案与白名单：拒绝结论词、自我否定与非法跳转', () => {
    const fb = __test__.fallbackTip('user', '/home', '未填身高体重')
    const ok = __test__.validateTipOutput({ text: '拍一张包装，名称和配料会自动识别填好。', pose: 'card', cta: '拍照录入', to: '/scan' }, 'user', '/home', fb)
    expect(ok.text).toContain('自动识别')
    expect(ok.pose).toBe('card')
    expect(ok.to).toBe('/scan')

    // 结论词 / 自我否定回退
    expect(__test__.validateTipOutput({ text: '这款产品很健康，可以放心吃。', pose: 'wave', cta: '看看', to: '/scan' }, 'user', '/home', fb)).toEqual(fb)
    expect(__test__.validateTipOutput({ text: '以上仅供参考，不构成任何意见。', pose: 'wave', cta: '看看', to: '/scan' }, 'user', '/home', fb)).toEqual(fb)
    // 身份路径非法 / 跨端路径 / 与当前页相同回退
    expect(__test__.validateTipOutput({ text: '去商家工作台看看吧', pose: 'wave', cta: '去工作台', to: '/merchant' }, 'user', '/home', fb)).toEqual(fb)
    expect(__test__.validateTipOutput({ text: '就在当前页继续查看吧', pose: 'wave', cta: '看看', to: '/home' }, 'user', '/home', fb)).toEqual(fb)
    // 合法文案但 pose 不在允许列表 → 用 fallback pose
    const fixedPose = __test__.validateTipOutput({ text: '先看商品档案里的配料与营养表。', pose: 'dance', cta: '看商品档案', to: '/products' }, 'user', '/home', fb)
    expect(fixedPose.pose).toBe(fb.pose)
    expect(fixedPose.to).toBe('/products')
  })

  it('本地回退建议：两端主要页面都有可用提示且路径在各自白名单内', () => {
    const userPaths = [
      '/',
      '/home',
      '/products',
      '/products/arch-01',
      '/scan',
      '/scan/review',
      '/scan/barcode',
      '/foods',
      '/foods?tab=gi',
      '/ask',
      '/profile',
      '/search',
      '/community',
      '/me',
      '/favorites',
      '/lists',
      '/goals',
      '/quiz',
      '/shops',
      '/ingredients',
      '/additives',
      '/myths',
      '/shelf-life',
      '/history',
      '/changes',
      '/translate',
    ]
    const userAllowed = new Set(__test__.ALLOWED_ROUTES.user.map(([to]) => to))
    for (const p of userPaths) {
      const tip = __test__.fallbackTip('user', p, '未填身高体重；无核验记录')
      expect(tip.text.length).toBeGreaterThan(5)
      expect(__test__.ALLOWED_POSES).toContain(tip.pose)
      expect(userAllowed.has(tip.to)).toBe(true)
      expect(tip.to).not.toBe(p)
    }
    const merchantPaths = [
      '/merchant/onboard',
      '/merchant',
      '/merchant/check/claim',
      '/merchant/check/label',
      '/merchant/check/ingredients',
      '/merchant/label-studio',
      '/merchant/public',
      '/merchant/qr-kit',
      '/merchant/fixes',
      '/merchant/check/nutrition',
      '/merchant/nutrition-label',
      '/merchant/feedback',
      '/merchant/history',
      '/merchant/trends',
    ]
    const merchantAllowed = new Set(__test__.ALLOWED_ROUTES.merchant.map(([to]) => to))
    for (const p of merchantPaths) {
      const tip = __test__.fallbackTip('merchant', p, '已选业态；产品 0 件')
      expect(tip.text.length).toBeGreaterThan(5)
      expect(__test__.ALLOWED_POSES).toContain(tip.pose)
      expect(merchantAllowed.has(tip.to)).toBe(true)
      expect(tip.to).not.toBe(p)
    }
    expect(__test__.fallbackTip('user', '/home', '未填身高体重').to).toBe('/scan')
    expect(__test__.fallbackTip('merchant', '/merchant', '已选业态；产品 0 件').to).toBe('/merchant/products/new')
  })

  it('提示词：要求只输出 JSON、只用白名单路径、不使用结论词与自我否定措辞', () => {
    const msgs = __test__.buildTipMessages({ role: 'merchant', path: '/merchant/check/claim', facts: '已选业态；产品 2 件' })
    expect(msgs[0].role).toBe('system')
    expect(msgs[0].content).toContain('只输出一个 JSON 对象')
    expect(msgs[0].content).toContain('pose 只能从')
    expect(msgs[0].content).toContain('不要写免责声明或否定自己的话')
    expect(msgs[0].content).toContain('仅供参考、不构成、非官方、未做检测')
    expect(msgs[1].content).toContain('/merchant/check/claim')
    expect(msgs[1].content).toContain('/merchant/label-studio（标签文案工坊）')
    expect(msgs[1].content).not.toContain('/foods（食物速查）')
  })

  it('HTTP 契约：GET 状态、未配置时 POST 直接返回本地建议、非法输入 400', async () => {
    const getRes = mockRes()
    await __test__.handleTip(mockReq('GET'), getRes, {})
    expect(getRes.statusCode).toBe(200)
    expect(JSON.parse(getRes.body)).toMatchObject({ configured: false, provider: 'manual' })

    const postRes = mockRes()
    await __test__.handleTip(mockReq('POST', '/api/tip', { role: 'user', path: '/home', facts: '未填身高体重' }), postRes, {})
    expect(postRes.statusCode).toBe(200)
    const body = JSON.parse(postRes.body) as { ok: boolean; source: string; tip: { text: string; to: string } }
    expect(body.ok).toBe(true)
    expect(body.source).toBe('local')
    expect(body.tip.to).toBe('/scan')

    const badRes = mockRes()
    await __test__.handleTip(mockReq('POST', '/api/tip', { role: 'user', path: '../x' }), badRes, {})
    expect(badRes.statusCode).toBe(400)
    expect(JSON.parse(badRes.body)).toEqual({ ok: false, error: 'bad_path' })

    const putRes = mockRes()
    await __test__.handleTip(mockReq('PUT'), putRes, {})
    expect(putRes.statusCode).toBe(405)
  })
})
