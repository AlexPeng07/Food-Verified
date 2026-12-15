/**
 * /api/tip —— 右下角悬浮小据的实时建议（DeepSeek，关闭思考，低延迟）
 * GET  返回配置状态；
 * POST 接收 { role: 'user'|'merchant', path, facts?, refresh? }：
 *   1) 先用 DeepSeek 根据当前端、当前页面与轻量状态生成一条具体建议；
 *   2) 校验文案（长度、禁用结论词、不得自我否定）与站内跳转路径（只允许白名单）；
 *   3) 任何失败/超时/未配置都立即回落到本地确定性建议，保证前端气泡即时可用。
 * 密钥只在服务端读取；缓存短时结果以降低调用量并保障实时性。
 */
import { callDeepSeek, deepseekStatus, extractJsonObject } from './deepseek.mjs'
import { hasForbiddenConclusion } from './knowledge.mjs'

const MAX_BODY_BYTES = 16 * 1024
const RATE_LIMIT_PER_MIN = Number(process.env.TIP_RATE_PER_MIN) || 30
const CACHE_TTL_MS = 2 * 60 * 1000
const RATE = new Map()
const CACHE = new Map()

export const ALLOWED_POSES = [
  'wave',
  'card',
  'write',
  'magnifier',
  'thumb',
  'question',
  'alert',
  'think',
  'sit',
  'search',
  'cheer',
  'star',
  'ring',
  'milk',
  'hang',
  'idea',
  'scan',
  'point',
]

export const ALLOWED_ROUTES = {
  user: [
    ['/scan', '拍商品 / 拍商家码'],
    ['/scan/barcode?mode=qr', '拍商家码'],
    ['/products', '看商品档案'],
    ['/home', '回用户页'],
    ['/foods', '食物速查'],
    ['/foods?tab=gi', 'GI 分级'],
    ['/foods?tab=purine', '嘌呤查询'],
    ['/ask', '问小据'],
    ['/profile', '身体档案'],
    ['/analysis', '今日对照'],
    ['/diary', '饮食日记'],
    ['/goals', '目标挑战'],
    ['/cook', '来做菜'],
    ['/tools', '工具台'],
    ['/compare', '同类对比'],
    ['/claims', '声称词典'],
    ['/standards', '标准库'],
    ['/topics', '科普专题'],
    ['/scan/barcode', '拍商家码 / 扫条码'],
    ['/history', '历史记录'],
    ['/changes', '标签变更'],
    ['/search', '全站搜索'],
    ['/community', '商品笔记'],
    ['/me', '我的主页'],
    ['/favorites', '我的收藏'],
    ['/lists', '购物清单'],
    ['/quiz', '知识闯关'],
    ['/shops', '商家公示'],
    ['/ingredients', '成分词典'],
    ['/additives', '添加剂查询'],
    ['/myths', '话术拆解'],
    ['/shelf-life', '保质期储存'],
    ['/translate', '标签翻译'],
  ],
  merchant: [
    ['/merchant', '工作台'],
    ['/merchant/onboard', '选择业态'],
    ['/merchant/products', '产品列表'],
    ['/merchant/products/new', '建档'],
    ['/merchant/check/claim', '声称自查'],
    ['/merchant/check/label', '标签完整性'],
    ['/merchant/check/ingredients', '配料与致敏'],
    ['/merchant/check/nutrition', '营养结构'],
    ['/merchant/fixes', '修正清单'],
    ['/merchant/public', '公示页'],
    ['/merchant/qr-kit', '二维码物料'],
    ['/merchant/label-studio', '标签文案工坊'],
    ['/merchant/nutrition-label', '营养标签生成器'],
    ['/merchant/standard-watch', '标准更新'],
    ['/merchant/library', '档案库'],
    ['/merchant/export', '数据导出'],
    ['/merchant/import', '批量导入'],
    ['/merchant/feedback', '消费者反馈'],
    ['/merchant/history', '版本历史'],
    ['/merchant/trends', '自查趋势'],
  ],
}

export const TIP_SYSTEM_PROMPT = `你是“食安有据”的吉祥物“小据”，负责在页面右下角给出一条简短、具体、可执行的提示。
只输出一个 JSON 对象，不要输出 JSON 以外的任何文字：
{"text":"一句提示，不超过40字","pose":"姿势","cta":"按钮文字，不超过8字","to":"站内路径"}
规则：
1. pose 只能从 wave、card、write、magnifier、thumb、question、alert、think、sit、search、star、ring、milk、idea、scan、point 里选一个。
2. to 必须从用户消息里列出的“允许的下一步入口”里原样选一个；cta 与 to 对应。
3. text 要温暖、直接、口语化，结合当前页面与实际状态给出下一步动作；不要重复页面标题，不要长篇解释。
4. 不要使用“合格、达标、认证、安全、健康、放心吃、已核验、推荐购买、最优”等结论词。
5. 不要写免责声明或否定自己的话，不要出现“仅供参考、不构成、非官方、未做检测、无法保证”等措辞。
6. 这是参考平台，提示要帮助用户更快看到商品配料、营养、GI、嘌呤，或更快完成标签自查与公示。
7. 即使用户还没填身高体重或没有饮食记录，也要优先给出不依赖身体数据就能开始的建议（如食物数据查询、拍照识别、读标签、直接问小据）；填身体档案只作为可选补充，不要作为使用前提。`

const SELF_NEGATING_RE = /仅供参考|不构成|非官方|未做检测|不是真的|无法保证|无法判断|不负责任/

function sendJson(res, status, body) {
  if (!res || res.writableEnded) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const declared = Number(req.headers?.['content-length'])
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      resolve({ ok: false, error: 'too_large' })
      return
    }
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (chunk) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) {
        resolve({ ok: false, error: 'too_large' })
        return
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve({ ok: true, value: JSON.parse(raw) })
      } catch {
        resolve({ ok: false, error: 'bad_json' })
      }
    })
    req.on('error', () => resolve({ ok: false, error: 'bad_request' }))
  })
}

function rateLimited(req) {
  if (!Number.isFinite(RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN <= 0) return false
  const key = String(req.headers?.['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'local').trim()
  const now = Date.now()
  const bucket = RATE.get(key)
  if (!bucket || now - bucket.start > 60_000) {
    RATE.set(key, { start: now, count: 1 })
    if (RATE.size > 300) {
      for (const [k, v] of RATE) if (now - v.start > 60_000) RATE.delete(k)
    }
    return false
  }
  bucket.count += 1
  return bucket.count > RATE_LIMIT_PER_MIN
}

function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function validateTipBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_request' }
  const role = body.role === 'merchant' ? 'merchant' : body.role === 'user' ? 'user' : null
  if (!role) return { error: 'bad_role' }
  const rawPath = cleanText(body.path || '/', 160)
  if (!rawPath.startsWith('/') || rawPath.includes('..')) return { error: 'bad_path' }
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath
  const facts = cleanText(body.facts, 120)
  return { role, path, facts, refresh: body.refresh === true }
}

export function fallbackTip(role, path, facts = '') {
  if (role === 'merchant') {
    if (path === '/merchant/onboard') {
      return { text: '选一个业态（如预包装食品），就能进入商家工作台。', pose: 'wave', cta: '回工作台', to: '/merchant' }
    }
    if (path === '/merchant') {
      if (facts.includes('未选业态')) return { text: '先选一个业态（如预包装食品），就能进入工作台。', pose: 'wave', cta: '去选业态', to: '/merchant/onboard' }
      if (facts.includes('产品 0 件')) return { text: '先建一份产品档案，或点“用示例产品体验”快速看流程。', pose: 'card', cta: '开始建档', to: '/merchant/products/new' }
      return { text: '三项自查跑一遍，修正清单会按优先级排好。', pose: 'magnifier', cta: '看修正清单', to: '/merchant/fixes' }
    }
    if (path === '/merchant/check/claim') {
      return { text: '替代表述只改语言不改数值，可复制使用或保留留痕。', pose: 'write', cta: '看文案工坊', to: '/merchant/label-studio' }
    }
    if (path === '/merchant/label-studio') {
      return { text: '改写只改语言不改数值；可以回声称自查看逐条结论。', pose: 'write', cta: '声称自查', to: '/merchant/check/claim' }
    }
    if (path === '/merchant/check/nutrition') {
      return { text: '营养结构看 NRV% 与同类对照，改版式可用标签生成器。', pose: 'write', cta: '营养标签生成器', to: '/merchant/nutrition-label' }
    }
    if (path === '/merchant/nutrition-label') {
      return { text: '版式确认后记得在营养结构里核对 NRV% 与应标项。', pose: 'write', cta: '营养结构', to: '/merchant/check/nutrition' }
    }
    if (path === '/merchant/public') {
      return { text: '生成公示码后，顾客扫码会用同一套规则重新判定。', pose: 'card', cta: '二维码物料', to: '/merchant/qr-kit' }
    }
    if (path === '/merchant/qr-kit') {
      return { text: '打印前先回公示页确认内容与版本号。', pose: 'card', cta: '看公示页', to: '/merchant/public' }
    }
    if (path === '/merchant/fixes') return { text: '先清掉必改项，再按建议改的顺序处理。', pose: 'alert', cta: '声称自查', to: '/merchant/check/claim' }
    if (path === '/merchant/check/label') return { text: '标签完整性会逐项对照强制标示项，缺项会直接列出来。', pose: 'scan', cta: '看声称自查', to: '/merchant/check/claim' }
    if (path === '/merchant/check/ingredients') return { text: '配料与致敏按添加量顺序和八类致敏提示逐项核对。', pose: 'magnifier', cta: '看标签完整性', to: '/merchant/check/label' }
    if (path === '/merchant/feedback') return { text: '消费者提问、纠错和评价都汇总在这里，回复会展示在公示页。', pose: 'wave', cta: '看产品列表', to: '/merchant/products' }
    if (path === '/merchant/history') return { text: '每次改版都会留版本快照，可对比历史版本再决定是否撤回。', pose: 'idea', cta: '看产品列表', to: '/merchant/products' }
    if (path === '/merchant/trends') return { text: '看不同版本的自查变化趋势，优先处理反复出现的问题。', pose: 'think', cta: '看修正清单', to: '/merchant/fixes' }
    if (path.includes('standard-watch')) return { text: '2025 版新标 2027-03-16 实施，可提前看版式差异。', pose: 'magnifier', cta: '营养结构', to: '/merchant/check/nutrition' }
    return { text: '建档后先看修正清单，再生成公示页与二维码。', pose: 'write', cta: '看公示页', to: '/merchant/public' }
  }

  if (path === '/') return { text: '点“我是消费者”进入用户页，商品档案、拍商品和拍商家码都在那里。', pose: 'card', cta: '进入用户页', to: '/home' }
  if (path === '/home') {
    if (facts.includes('未填身高体重')) return { text: '直接点小据就能查食物数据、读标签；也可以先拍一张包装自动识别。', pose: 'card', cta: '去拍商品', to: '/scan' }
    if (facts.includes('无核验记录')) return { text: '拍一张包装，名称、配料和营养表会自动识别填好；扫商家公示码也能看同源结论。', pose: 'card', cta: '去拍商品', to: '/scan' }
    if (facts.includes('今日无饮食记录')) return { text: '记下今天第一餐，小据会按你的参考目标算出差额和搭配。', pose: 'write', cta: '去记一餐', to: '/diary' }
    return { text: '试试食物速查：成分、GI 与嘌呤一次就能查到。', pose: 'magnifier', cta: '食物速查', to: '/foods' }
  }
  if (path === '/diary') {
    if (facts.includes('今日无饮食记录')) return { text: '选一种食物记下第一餐，小据就能按你的参考算出差额。', pose: 'write', cta: '看 AI 分析', to: '/analysis' }
    return { text: '记完后去个性化分析，小据会结合记录生成今天的解读。', pose: 'think', cta: '看 AI 分析', to: '/analysis' }
  }
  if (path === '/analysis') {
    if (facts.includes('今日无饮食记录')) return { text: '先记一餐，小据马上算出今天的能量、蛋白质与钠的差额。', pose: 'write', cta: '去记一餐', to: '/diary' }
    return { text: '记录更新后，点小据「换一版」可以重新生成今天的解读。', pose: 'think', cta: '去食物库', to: '/foods' }
  }
  if (path.startsWith('/scan/barcode')) return { text: '拍商家公示码直接看公示与同源结论；扫条码先查本地档案，再查 Open Food Facts。', pose: 'card', cta: '回扫码 / 拍照', to: '/scan' }
  if (path === '/scan') return { text: '拍商品正面、配料表、营养表会自动识别；拍商家公示码直接看公示与同源结论。', pose: 'card', cta: '看商品档案', to: '/products' }
  if (path.startsWith('/scan/review')) return { text: '识别结果已自动填入，需要修改再展开手动修改，核对后点确认。', pose: 'write', cta: '重拍一张', to: '/scan' }
  if (path.startsWith('/scan')) return { text: '拍商品正面、配料表、营养表会自动识别；拍商家公示码直接看公示与同源结论。', pose: 'card', cta: '看商品档案', to: '/products' }
  if (path.startsWith('/products/')) return { text: '想看同品类别的商品，把它们放进对比表里更直观。', pose: 'magnifier', cta: '去对比', to: '/compare' }
  if (path === '/products') return { text: '点开任意商品能看到配料、营养表和逐条结论，也可以拍照录入新包装。', pose: 'magnifier', cta: '拍照录入', to: '/scan' }
  if (path.startsWith('/foods')) return { text: '搜食物名就能同时看到成分、GI 分级与嘌呤，番茄和西红柿都能搜到。', pose: 'magnifier', cta: '问小据', to: '/ask' }
  if (path === '/ask') return { text: '试试问“0 蔗糖能说成无糖吗”，回答会带来源编号。', pose: 'think', cta: '看声称词典', to: '/claims' }
  if (path === '/profile') return { text: '点开小据随时问食物数据与标签条款；填好身高体重后还能看到个性化分析。', pose: 'wave', cta: '去食物库', to: '/foods' }
  if (path.startsWith('/search')) return { text: '输入商品、食物、声称或标准关键词，笔记和功能入口也能一起搜到。', pose: 'search', cta: '去食物库', to: '/foods' }
  if (path === '/community') return { text: '看看大家吃过的真实感受，也可以挑一件商品写两句口语化笔记。', pose: 'write', cta: '去商品档案', to: '/products' }
  if (path === '/me') return { text: '收藏、笔记、成就徽章和备份都集中在这里，随时可以导出。', pose: 'star', cta: '看我的收藏', to: '/favorites' }
  if (path === '/favorites') return { text: '想再看的商品都收在这里，点「看结论」回到四态结果。', pose: 'star', cta: '去商品档案', to: '/products' }
  if (path === '/lists') return { text: '把想买的先记下来，买完一项勾一项；从结果页加入会自动记下来源。', pose: 'card', cta: '去食物库', to: '/foods' }
  if (path === '/goals') return { text: '挑一个 7 天挑战加入，有饮食记录的那天会自动点亮日历。', pose: 'ring', cta: '去饮食日记', to: '/diary' }
  if (path === '/quiz') return { text: '12 道标签知识小热身，做完还能回看每次成绩。', pose: 'idea', cta: '看声称词典', to: '/claims' }
  if (path === '/shops') return { text: '这里能看到商家公示产品、配料营养表与自查结论，拍商家码看同源判定。', pose: 'card', cta: '拍商家码', to: '/scan/barcode?mode=qr' }
  if (path === '/ingredients') return { text: '配料表里不认识的词，点开就有词义、致敏提示与常见用法。', pose: 'magnifier', cta: '去标签翻译', to: '/translate' }
  if (path === '/additives') return { text: '按功能类别查添加剂，CNS、INS 号与页码都能对照。', pose: 'magnifier', cta: '去成分词典', to: '/ingredients' }
  if (path === '/myths') return { text: '常见营销话术逐句拆解，看看每句话到底在说什么。', pose: 'think', cta: '看科普专题', to: '/topics' }
  if (path === '/shelf-life') return { text: '输入生产日期和保质期，帮你算出到期日并给储存参考。', pose: 'milk', cta: '去食物库', to: '/foods' }
  if (path === '/history') return { text: '每一次核验都会记在这里，方便回看或做标签变更对比。', pose: 'card', cta: '看标签变更', to: '/changes' }
  if (path === '/changes') return { text: '选出两次记录就能并排看差异，配料与营养表变化一目了然。', pose: 'scan', cta: '看核验历史', to: '/history' }
  if (path === '/translate') return { text: '把配料表或一句宣传语贴进来，逐词拆成能核对的说法。', pose: 'point', cta: '去成分词典', to: '/ingredients' }
  return { text: '拿不准从哪开始？先看商品档案或拍一张包装。', pose: 'wave', cta: '看商品档案', to: '/products' }
}

export function buildTipMessages({ role, path, facts }) {
  const routes = ALLOWED_ROUTES[role] || ALLOWED_ROUTES.user
  const allowed = routes.map(([to, label]) => `- ${to}（${label}）`).join('\n')
  const roleName = role === 'merchant' ? '商家端（自查台）' : '消费者端（核验与健康工具）'
  const content = `当前角色：${roleName}\n当前页面：${path}\n当前状态：${facts || '无额外状态'}\n\n允许的下一步入口：\n${allowed}\n\n请给出一条适合此刻的小据提示，只输出 JSON。`
  return [
    { role: 'system', content: TIP_SYSTEM_PROMPT },
    { role: 'user', content },
  ]
}

export function validateTipOutput(raw, role, path, fallback) {
  const routes = ALLOWED_ROUTES[role] || ALLOWED_ROUTES.user
  const allowed = new Set(routes.map(([to]) => to))
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback
  const text = cleanText(raw.text, 60)
  if (text.length < 4 || text.length > 60) return fallback
  if (hasForbiddenConclusion(text) || SELF_NEGATING_RE.test(text)) return fallback
  const ctaRaw = cleanText(raw.cta, 10)
  if (ctaRaw.length < 2 || SELF_NEGATING_RE.test(ctaRaw)) return fallback
  const cta = ctaRaw
  let to = typeof raw.to === 'string' ? raw.to.trim() : ''
  if (!allowed.has(to) || to === path) return fallback
  const pose = ALLOWED_POSES.includes(raw.pose) ? raw.pose : fallback.pose
  return { text, pose, cta, to }
}

function getCache(key) {
  const hit = CACHE.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    CACHE.delete(key)
    return null
  }
  return hit.tip
}

function setCache(key, tip) {
  CACHE.set(key, { at: Date.now(), tip })
  if (CACHE.size > 300) {
    const now = Date.now()
    for (const [k, v] of CACHE) if (now - v.at > CACHE_TTL_MS) CACHE.delete(k)
  }
}

export async function handleTip(req, res, env = process.env) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD') {
    const status = deepseekStatus(env)
    sendJson(res, 200, { configured: status.askConfigured, provider: status.provider, model: status.model })
    return
  }
  if (method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
    return
  }
  if (rateLimited(req)) {
    req.resume?.()
    sendJson(res, 429, { ok: false, error: 'rate_limited' })
    return
  }
  const parsedBody = await readJsonBody(req)
  if (!parsedBody.ok) {
    sendJson(res, parsedBody.error === 'too_large' ? 413 : 400, { ok: false, error: parsedBody.error })
    return
  }
  const validated = validateTipBody(parsedBody.value)
  if (validated.error) {
    sendJson(res, 400, { ok: false, error: validated.error })
    return
  }
  const { role, path, facts, refresh } = validated
  const fallback = fallbackTip(role, path, facts)
  const status = deepseekStatus(env)
  if (!status.askConfigured) {
    sendJson(res, 200, { ok: true, source: 'local', tip: fallback })
    return
  }
  const cacheKey = `${role}|${path}|${facts}`
  if (!refresh) {
    const cached = getCache(cacheKey)
    if (cached) {
      sendJson(res, 200, { ok: true, source: 'ai', cached: true, model: status.model, tip: cached })
      return
    }
  }
  const called = await callDeepSeek({
    env,
    model: status.model,
    messages: buildTipMessages({ role, path, facts }),
    temperature: 0.7,
    maxTokens: 180,
    timeoutMs: 8_000,
    json: true,
  })
  if (!called.ok) {
    sendJson(res, 200, { ok: true, source: 'local', tip: fallback })
    return
  }
  const parsed = extractJsonObject(called.content)
  const tip = validateTipOutput(parsed, role, path, fallback)
  if (tip === fallback) {
    sendJson(res, 200, { ok: true, source: 'local', tip: fallback })
    return
  }
  if (!refresh) setCache(cacheKey, tip)
  sendJson(res, 200, { ok: true, source: 'ai', model: status.model, tip })
}

export const __test__ = {
  validateTipBody,
  validateTipOutput,
  fallbackTip,
  buildTipMessages,
  ALLOWED_POSES,
  ALLOWED_ROUTES,
  TIP_SYSTEM_PROMPT,
  handleTip,
}
