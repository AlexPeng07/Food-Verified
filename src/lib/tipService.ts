/**
 * 悬浮小据提示客户端：
 * 先在本地立即给出即时建议，再请求 /api/tip 由 DeepSeek 生成更贴合当前页面的建议；
 * 接口失败/超时/限流时保留本地建议，保证气泡实时可用。
 */
export type TipRole = 'user' | 'merchant'

export interface TipPayload {
  text: string
  pose: string
  cta: string
  to: string
  source: 'ai' | 'local'
}

export interface TipRequest {
  role: TipRole
  path: string
  facts?: string
  refresh?: boolean
}

const POSES = [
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

function baseLocalTip(role: TipRole, path: string, facts = ''): TipPayload {
  if (role === 'merchant') {
    if (path === '/merchant/onboard') return { text: '选一个业态（如预包装食品），就能进入商家工作台。', pose: 'wave', cta: '回工作台', to: '/merchant', source: 'local' }
    if (path === '/merchant') {
      if (facts.includes('未选业态')) return { text: '先选一个业态（如预包装食品），就能进入工作台。', pose: 'wave', cta: '去选业态', to: '/merchant/onboard', source: 'local' }
      if (facts.includes('产品 0 件')) return { text: '先建一份产品档案，或点“用示例产品体验”快速看流程。', pose: 'card', cta: '开始建档', to: '/merchant/products/new', source: 'local' }
      return { text: '三项自查跑一遍，修正清单会按优先级排好。', pose: 'magnifier', cta: '看修正清单', to: '/merchant/fixes', source: 'local' }
    }
    if (path === '/merchant/check/claim') return { text: '替代表述只改语言不改数值，可复制使用或保留留痕。', pose: 'write', cta: '看文案工坊', to: '/merchant/label-studio', source: 'local' }
    if (path === '/merchant/label-studio') return { text: '改写只改语言不改数值；可以回声称自查看逐条结论。', pose: 'write', cta: '声称自查', to: '/merchant/check/claim', source: 'local' }
    if (path === '/merchant/check/nutrition') return { text: '营养结构看 NRV% 与同类对照，改版式可用标签生成器。', pose: 'write', cta: '营养标签生成器', to: '/merchant/nutrition-label', source: 'local' }
    if (path === '/merchant/nutrition-label') return { text: '版式确认后记得在营养结构里核对 NRV% 与应标项。', pose: 'write', cta: '营养结构', to: '/merchant/check/nutrition', source: 'local' }
    if (path === '/merchant/public') return { text: '生成公示码后，顾客扫码会用同一套规则重新判定。', pose: 'card', cta: '二维码物料', to: '/merchant/qr-kit', source: 'local' }
    if (path === '/merchant/qr-kit') return { text: '打印前先回公示页确认内容与版本号。', pose: 'card', cta: '看公示页', to: '/merchant/public', source: 'local' }
    if (path === '/merchant/fixes') return { text: '先清掉必改项，再按建议改的顺序处理。', pose: 'alert', cta: '声称自查', to: '/merchant/check/claim', source: 'local' }
    if (path === '/merchant/check/label') return { text: '标签完整性会逐项对照强制标示项，缺项会直接列出来。', pose: 'scan', cta: '看声称自查', to: '/merchant/check/claim', source: 'local' }
    if (path === '/merchant/check/ingredients') return { text: '配料与致敏按添加量顺序和八类致敏提示逐项核对。', pose: 'magnifier', cta: '看标签完整性', to: '/merchant/check/label', source: 'local' }
    if (path === '/merchant/feedback') return { text: '消费者提问、纠错和评价都汇总在这里，回复会展示在公示页。', pose: 'wave', cta: '看产品列表', to: '/merchant/products', source: 'local' }
    if (path === '/merchant/history') return { text: '每次改版都会留版本快照，可对比历史版本再决定是否撤回。', pose: 'idea', cta: '看产品列表', to: '/merchant/products', source: 'local' }
    if (path === '/merchant/trends') return { text: '看不同版本的自查变化趋势，优先处理反复出现的问题。', pose: 'think', cta: '看修正清单', to: '/merchant/fixes', source: 'local' }
    return { text: '建档后先看修正清单，再生成公示页与二维码。', pose: 'write', cta: '看公示页', to: '/merchant/public', source: 'local' }
  }

  if (path === '/') return { text: '点“我是消费者”进入用户页，商品档案、拍商品和拍商家码都在那里。', pose: 'card', cta: '进入用户页', to: '/home', source: 'local' }
  if (path === '/home') {
    if (facts.includes('未填身高体重')) return { text: '直接点小据就能查食物数据、读标签；也可以先拍一张包装自动识别。', pose: 'card', cta: '去拍商品', to: '/scan', source: 'local' }
    if (facts.includes('无核验记录')) return { text: '拍一张包装，名称、配料和营养表会自动识别填好；扫商家公示码也能看同源结论。', pose: 'card', cta: '去拍商品', to: '/scan', source: 'local' }
    if (facts.includes('今日无饮食记录')) return { text: '记下今天第一餐，小据会按你的参考目标算出差额和搭配。', pose: 'write', cta: '去记一餐', to: '/diary', source: 'local' }
    return { text: '试试食物速查：成分、GI 与嘌呤一次就能查到。', pose: 'magnifier', cta: '食物速查', to: '/foods', source: 'local' }
  }
  if (path === '/diary') {
    if (facts.includes('今日无饮食记录')) return { text: '选一种食物记下第一餐，小据就能按你的参考算出差额。', pose: 'write', cta: '看 AI 分析', to: '/analysis', source: 'local' }
    return { text: '记完后去个性化分析，小据会结合记录生成今天的解读。', pose: 'think', cta: '看 AI 分析', to: '/analysis', source: 'local' }
  }
  if (path === '/analysis') {
    if (facts.includes('今日无饮食记录')) return { text: '先记一餐，小据马上算出今天的能量、蛋白质与钠的差额。', pose: 'write', cta: '去记一餐', to: '/diary', source: 'local' }
    return { text: '记录更新后，点小据「换一版」可以重新生成今天的解读。', pose: 'think', cta: '去食物库', to: '/foods', source: 'local' }
  }
  if (path.startsWith('/scan/barcode')) return { text: '拍商家公示码直接看公示与同源结论；扫条码先查本地档案，再查 Open Food Facts。', pose: 'card', cta: '回扫码 / 拍照', to: '/scan', source: 'local' }
  if (path === '/scan') return { text: '拍商品正面、配料表、营养表会自动识别；拍商家公示码直接看公示与同源结论。', pose: 'card', cta: '看商品档案', to: '/products', source: 'local' }
  if (path.startsWith('/scan/review')) return { text: '识别结果已自动填入，需要修改再展开手动修改，核对后点确认。', pose: 'write', cta: '重拍一张', to: '/scan', source: 'local' }
  if (path.startsWith('/products/')) return { text: '想看同品类别的商品，把它们放进对比表里更直观。', pose: 'magnifier', cta: '去对比', to: '/compare', source: 'local' }
  if (path === '/products') return { text: '点开任意商品能看到配料、营养表和逐条结论，也可以拍照录入新包装。', pose: 'magnifier', cta: '拍照录入', to: '/scan', source: 'local' }
  if (path.startsWith('/foods')) return { text: '搜食物名就能同时看到成分、GI 分级与嘌呤，番茄和西红柿都能搜到。', pose: 'magnifier', cta: '问小据', to: '/ask', source: 'local' }
  if (path === '/ask') return { text: '试试问“0 蔗糖能说成无糖吗”，回答会带来源编号。', pose: 'think', cta: '看声称词典', to: '/claims', source: 'local' }
  if (path === '/profile') return { text: '点开小据随时问食物数据与标签条款；填好身高体重后还能看到个性化分析。', pose: 'wave', cta: '去食物库', to: '/foods', source: 'local' }
  if (path.startsWith('/search')) return { text: '输入商品、食物、声称或标准关键词，笔记和功能入口也能一起搜到。', pose: 'search', cta: '去食物库', to: '/foods', source: 'local' }
  if (path === '/community') return { text: '看看大家吃过的真实感受，也可以挑一件商品写两句口语化笔记。', pose: 'write', cta: '去商品档案', to: '/products', source: 'local' }
  if (path === '/me') return { text: '收藏、笔记、成就徽章和备份都集中在这里，随时可以导出。', pose: 'star', cta: '看我的收藏', to: '/favorites', source: 'local' }
  if (path === '/favorites') return { text: '想再看的商品都收在这里，点「看结论」回到四态结果。', pose: 'star', cta: '去商品档案', to: '/products', source: 'local' }
  if (path === '/lists') return { text: '把想买的先记下来，买完一项勾一项；从结果页加入会自动记下来源。', pose: 'card', cta: '去食物库', to: '/foods', source: 'local' }
  if (path === '/goals') return { text: '挑一个 7 天挑战加入，有饮食记录的那天会自动点亮日历。', pose: 'ring', cta: '去饮食日记', to: '/diary', source: 'local' }
  if (path === '/quiz') return { text: '12 道标签知识小热身，做完还能回看每次成绩。', pose: 'idea', cta: '看声称词典', to: '/claims', source: 'local' }
  if (path === '/shops') return { text: '这里能看到商家公示产品、配料营养表与自查结论，拍商家码看同源判定。', pose: 'card', cta: '拍商家码', to: '/scan/barcode?mode=qr', source: 'local' }
  if (path === '/ingredients') return { text: '配料表里不认识的词，点开就有词义、致敏提示与常见用法。', pose: 'magnifier', cta: '去标签翻译', to: '/translate', source: 'local' }
  if (path === '/additives') return { text: '按功能类别查添加剂，CNS、INS 号与页码都能对照。', pose: 'magnifier', cta: '去成分词典', to: '/ingredients', source: 'local' }
  if (path === '/myths') return { text: '常见营销话术逐句拆解，看看每句话到底在说什么。', pose: 'think', cta: '看科普专题', to: '/topics', source: 'local' }
  if (path === '/shelf-life') return { text: '输入生产日期和保质期，帮你算出到期日并给储存参考。', pose: 'milk', cta: '去食物库', to: '/foods', source: 'local' }
  if (path === '/history') return { text: '每一次核验都会记在这里，方便回看或做标签变更对比。', pose: 'card', cta: '看标签变更', to: '/changes', source: 'local' }
  if (path === '/changes') return { text: '选出两次记录就能并排看差异，配料与营养表变化一目了然。', pose: 'scan', cta: '看核验历史', to: '/history', source: 'local' }
  if (path === '/translate') return { text: '把配料表或一句宣传语贴进来，逐词拆成能核对的说法。', pose: 'point', cta: '去成分词典', to: '/ingredients', source: 'local' }
  return { text: '拿不准从哪开始？先看商品档案或拍一张包装。', pose: 'wave', cta: '看商品档案', to: '/products', source: 'local' }
}

/** 可轮换的补充建议：配合页面主建议，让气泡在停留页面时也能生成多条不同内容 */
function extraLocalTips(role: TipRole, facts: string): TipPayload[] {
  const raw: Omit<TipPayload, 'source'>[] =
    role === 'merchant'
      ? [
          { text: '三项自查跑一遍：声称、标签完整性、配料与致敏都能逐条看到依据。', pose: 'magnifier', cta: '看声称自查', to: '/merchant/check/claim' },
          { text: '消费者提问和纠错会汇总到反馈页，回复后会展示在公示页。', pose: 'wave', cta: '看消费者反馈', to: '/merchant/feedback' },
          { text: '标准条款和词条都在档案库，改写前先翻一翻更省心。', pose: 'idea', cta: '看档案库', to: '/merchant/library' },
          { text: '改版后记得在公示页重新生成公示码，旧二维码会跟着失效。', pose: 'card', cta: '看公示页', to: '/merchant/public' },
          { text: '打印二维码物料前，先确认公示页的内容和版本号。', pose: 'card', cta: '看二维码物料', to: '/merchant/qr-kit' },
          { text: '想对比不同版本的自查变化？趋势页会把反复出现的问题排出来。', pose: 'think', cta: '看自查趋势', to: '/merchant/trends' },
          { text: '数据导出可以留一份备份，换设备或重装也不怕记录丢失。', pose: 'write', cta: '去数据导出', to: '/merchant/export' },
          { text: '营养标签生成器能按 2025 版新标先预览版式与应标项。', pose: 'scan', cta: '看营养结构', to: '/merchant/check/nutrition' },
          { text: '标签文案工坊可以保留改写留痕，替代表述只改语言不改数值。', pose: 'write', cta: '去文案工坊', to: '/merchant/label-studio' },
          { text: '批量导入前先按模板整理数据，导入后能直接进三项自查。', pose: 'card', cta: '看批量导入', to: '/merchant/import' },
        ]
      : [
          { text: '点开小据，直接问配料、营养、GI、嘌呤或包装上的说法。', pose: 'wave', cta: '问小据', to: '/ask' },
          { text: '把两件同类商品放进对比表，配料与营养表差异更直观。', pose: 'magnifier', cta: '去同类对比', to: '/compare' },
          { text: '拍一张包装正面和配料表，小据会帮你整理成可查的档案。', pose: 'scan', cta: '拍照录入', to: '/scan' },
          { text: '今天的饮食记录越完整，今日分析给出的搭配参考越贴合。', pose: 'write', cta: '去饮食日记', to: '/diary' },
          { text: '购物清单里记下的东西，买完回来勾一下就不会漏。', pose: 'card', cta: '看购物清单', to: '/lists' },
          { text: '看看大家吃过的真实感受，也可以写下你的一句评价。', pose: 'thumb', cta: '看商品笔记', to: '/community' },
          { text: '成就徽章、收藏、笔记和备份，都在「我的」一页里。', pose: 'star', cta: '去我的主页', to: '/me' },
          { text: '不知道配料表里的词是什么意思？点开成分词典一查就清楚。', pose: 'magnifier', cta: '查成分词典', to: '/ingredients' },
          { text: '「0 蔗糖」和「无糖」不是一回事，去声称词典看判定条件。', pose: 'idea', cta: '看声称词典', to: '/claims' },
          { text: '输入商品名、食物名或关键词，全站搜索会按类别整理好。', pose: 'search', cta: '去全站搜索', to: '/search' },
          { text: '想看今天能量、蛋白质和钠的差额？今日分析帮你对照。', pose: 'think', cta: '看今日分析', to: '/analysis' },
          { text: '翻翻科普专题，把包装上常见的说法拆成能核对的条件。', pose: 'card', cta: '看科普专题', to: '/topics' },
        ]
  const dynamic: Omit<TipPayload, 'source'>[] = []
  if (role === 'user') {
    const diaryMatch = facts.match(/今日已记\s*(\d+)\s*条(?:、约\s*(\d+)\s*kcal)?/)
    if (diaryMatch) {
      const count = Number(diaryMatch[1])
      const kcal = diaryMatch[2] ? Number(diaryMatch[2]) : 0
      dynamic.push({
        text: kcal > 0 ? `今天已记 ${count} 条、约 ${kcal} kcal，去今日分析看看怎么搭。` : `今天已记 ${count} 条，去今日分析看看能量与营养对照。`,
        pose: 'think',
        cta: '看今日分析',
        to: '/analysis',
      })
    } else if (facts.includes('今日无饮食记录')) {
      dynamic.push({ text: '今天还没记饮食，记下第一餐就能看到能量和营养对照。', pose: 'write', cta: '去记一餐', to: '/diary' })
    }
    const historyMatch = facts.match(/核验记录\s*(\d+)\s*条/)
    if (historyMatch) {
      dynamic.push({ text: `已有 ${historyMatch[1]} 条核验记录，挑两条就能并排看标签变化。`, pose: 'card', cta: '看标签变更', to: '/changes' })
    }
    if (facts.includes('未填身高体重')) {
      dynamic.push({ text: '身高体重只是可选补充，填上后搭配参考会更贴合你。', pose: 'write', cta: '补充身体档案', to: '/profile' })
    }
    const hour = new Date().getHours()
    if (hour >= 5 && hour < 10) {
      dynamic.push({ text: '早上先把第一餐记进饮食日记，全天对照会更清楚。', pose: 'write', cta: '去记一餐', to: '/diary' })
    } else if (hour >= 10 && hour < 14) {
      dynamic.push({ text: '午饭前后翻一眼食物库，GI 分级和嘌呤都能顺手查。', pose: 'magnifier', cta: '去食物库', to: '/foods' })
    } else if (hour >= 14 && hour < 17) {
      dynamic.push({ text: '下午想找点吃的？去食物库按 GI 分级挑一份合适的。', pose: 'search', cta: '去食物库', to: '/foods' })
    } else if (hour >= 17 && hour < 21) {
      dynamic.push({ text: '晚饭前把想买的记进购物清单，买回来勾一下更省心。', pose: 'card', cta: '看购物清单', to: '/lists' })
    } else {
      dynamic.push({ text: '把今天的记录补齐，明天打开今日分析会更清楚。', pose: 'think', cta: '去饮食日记', to: '/diary' })
    }
  } else {
    const productMatch = facts.match(/产品\s*(\d+)\s*件/)
    const publicMatch = facts.match(/已公示\s*(\d+)\s*件/)
    const products = productMatch ? Number(productMatch[1]) : 0
    const publicCount = publicMatch ? Number(publicMatch[1]) : 0
    if (products > 0) {
      if (publicCount < products) {
        dynamic.push({
          text: `已建档 ${products} 件、已公示 ${publicCount} 件，去公示页给其余产品生成公示码。`,
          pose: 'card',
          cta: '去公示页',
          to: '/merchant/public',
        })
      } else {
        dynamic.push({ text: `已公示 ${publicCount} 件产品，去二维码物料页打印新版公示码。`, pose: 'card', cta: '看二维码物料', to: '/merchant/qr-kit' })
      }
    } else if (facts.includes('产品 0 件')) {
      dynamic.push({ text: '先建一份产品档案，或点「用示例产品体验」快速看完整流程。', pose: 'card', cta: '开始建档', to: '/merchant/products/new' })
    }
    if (facts.includes('未选业态')) {
      dynamic.push({ text: '先选一个业态，工作台会按你的类型整理好自查项。', pose: 'wave', cta: '去选业态', to: '/merchant/onboard' })
    }
  }
  return [...dynamic, ...raw].map((t) => ({ ...t, text: t.text.slice(0, 40), source: 'local' as const }))
}

/**
 * 本地建议：variant=0 返回页面主建议（与历史行为一致）；
 * variant>0 时在页面主建议与跨页面建议池之间轮换，保证气泡经常更新。
 */
export function localTip(role: TipRole, path: string, facts = '', variant = 0): TipPayload {
  const base = baseLocalTip(role, path, facts)
  if (variant <= 0) return base
  const seen = new Set<string>([base.text])
  const pool: TipPayload[] = [base]
  for (const item of extraLocalTips(role, facts)) {
    if (item.to === path) continue
    if (seen.has(item.text)) continue
    seen.add(item.text)
    pool.push(item)
  }
  return pool[((variant % pool.length) + pool.length) % pool.length] ?? base
}

interface CacheItem {
  at: number
  tip: TipPayload
}

const memoryCache = new Map<string, CacheItem>()
const CLIENT_TTL = 90_000

function cacheKey(req: TipRequest): string {
  return `${req.role}|${req.path}|${req.facts ?? ''}`
}

function isTipPayload(value: unknown): value is Omit<TipPayload, 'source'> {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.text === 'string' &&
    v.text.trim().length > 0 &&
    typeof v.pose === 'string' &&
    POSES.includes(v.pose) &&
    typeof v.cta === 'string' &&
    v.cta.trim().length > 0 &&
    typeof v.to === 'string' &&
    v.to.startsWith('/')
  )
}

export async function getTip(req: TipRequest): Promise<TipPayload> {
  const key = cacheKey(req)
  if (!req.refresh) {
    const hit = memoryCache.get(key)
    if (hit && Date.now() - hit.at < CLIENT_TTL) return hit.tip
  }
  try {
    const res = await fetch('/api/tip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ role: req.role, path: req.path, facts: req.facts ?? '', refresh: req.refresh === true }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return localTip(req.role, req.path, req.facts)
    const type = res.headers.get('content-type') || ''
    if (!type.includes('application/json')) return localTip(req.role, req.path, req.facts)
    const data = (await res.json()) as { ok?: unknown; source?: unknown; tip?: unknown }
    if (data?.ok !== true || !isTipPayload(data.tip)) return localTip(req.role, req.path, req.facts)
    const tip: TipPayload = {
      text: data.tip.text.trim(),
      pose: data.tip.pose,
      cta: data.tip.cta.trim(),
      to: data.tip.to,
      source: data.source === 'ai' ? 'ai' : 'local',
    }
    if (!req.refresh) memoryCache.set(key, { at: Date.now(), tip })
    return tip
  } catch {
    return localTip(req.role, req.path, req.facts)
  }
}
