/**
 * 全站统一搜索：打通商品档案、食物数据、声称、标准条款、配料/添加剂、术语、话术、FAQ、
 * 专题、食谱、储存、闯关、商家公示、社区笔记与功能入口。
 */
import {
  additives,
  claims,
  clauses,
  faqs,
  glossary,
  ingredients,
  myths,
  quiz,
  recipes,
  standards,
  storageGuide,
  topics,
  archiveProducts,
  allProductById,
  demoProducts,
} from './seed'
import { unifiedFoodSearch } from './foodSearch'
import { CONSUMER_TOOL_GROUPS, MERCHANT_TOOL_GROUPS } from './toolDirectory'
import { DEMO_COMMUNITY_NOTES, DEMO_MERCHANT_BUSINESS, DEMO_MERCHANT_PRODUCT_SEEDS } from './demoData'
import { getBusiness, listHistory, listNotes, listProducts, withLiveHistory } from './models'

export type SearchKind =
  | 'product'
  | 'food'
  | 'claim'
  | 'standard'
  | 'ingredient'
  | 'additive'
  | 'glossary'
  | 'myth'
  | 'faq'
  | 'topic'
  | 'recipe'
  | 'storage'
  | 'quiz'
  | 'shop'
  | 'merchant'
  | 'note'
  | 'tool'

export interface SearchHit {
  id: string
  kind: SearchKind
  title: string
  snippet: string
  to: string
  meta?: string
  /** 参与匹配但不展示的额外关键词 */
  keywords?: string
  score?: number
}

export interface SearchGroup {
  kind: SearchKind
  label: string
  hits: SearchHit[]
}

export const SEARCH_KIND_LABEL: Record<SearchKind, string> = {
  product: '商品档案',
  food: '食物数据',
  claim: '声称规则',
  standard: '标准条款',
  ingredient: '成分词条',
  additive: '添加剂',
  glossary: '术语',
  myth: '话术拆解',
  faq: '常见问答',
  topic: '科普专题',
  recipe: '食谱',
  storage: '保质期储存',
  quiz: '知识闯关',
  shop: '商家公示',
  merchant: '商家产品',
  note: '商品笔记',
  tool: '功能入口',
}

export const SEARCH_KIND_ORDER: SearchKind[] = [
  'product',
  'food',
  'shop',
  'merchant',
  'claim',
  'standard',
  'ingredient',
  'additive',
  'glossary',
  'myth',
  'faq',
  'topic',
  'recipe',
  'storage',
  'quiz',
  'note',
  'tool',
]

const toHalf = (s: string) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

function norm(input: string): string {
  return toHalf(String(input ?? '').toLowerCase())
    .replace(/[\s\u3000]+/g, ' ')
    .trim()
}

function compact(input: string): string {
  return norm(input).replace(/[\s，,。.、；;：:·\-—–_/\\|'"“”‘’()（）[\]【】]/g, '')
}

function tokensOf(query: string): string[] {
  const n = norm(query)
  if (!n) return []
  const tokens = n.split(/\s+/).filter(Boolean)
  return tokens.length ? tokens : [n]
}

/** 每条内容都要能做关键词匹配；返回 0 表示不命中 */
function matchScore(hit: SearchHit, query: string): number {
  const tokens = tokensOf(query)
  if (!tokens.length) return 0
  const title = norm(hit.title)
  const body = norm(`${hit.snippet} ${hit.meta ?? ''} ${hit.keywords ?? ''}`)
  const compactTitle = compact(hit.title)
  const compactBody = compact(`${hit.snippet} ${hit.meta ?? ''} ${hit.keywords ?? ''}`)
  let score = 0
  for (const tk of tokens) {
    const ctk = compact(tk)
    if (!ctk) continue
    let best = 0
    if (compactTitle === ctk) best = 100
    else if (compactTitle.startsWith(ctk)) best = 86
    else if (compactTitle.includes(ctk)) best = 74
    else if (compactBody.includes(ctk)) best = 56
    else if (title.includes(tk) || body.includes(tk)) best = 48
    if (!best) return 0
    score += best
  }
  return score
}

function trimSnippet(text: string, max = 120): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

let staticIndex: SearchHit[] | null = null

function buildStaticIndex(): SearchHit[] {
  const hits: SearchHit[] = []
  const push = (h: SearchHit) => hits.push(h)

  // 商品档案
  for (const p of [...archiveProducts, ...demoProducts]) {
    push({
      id: `product-${p.id}`,
      kind: 'product',
      title: p.name,
      snippet: trimSnippet(`配料：${p.ingredientsText}`),
      to: `/products/${p.id}`,
      meta: [p.brand, p.spec, p.category, p.no, p.source === 'demo' ? '示例' : '社区上传'].filter(Boolean).join(' · '),
      keywords: [
        p.brand,
        p.spec,
        p.category,
        p.no,
        p.uploaderName,
        ...p.claims.map((c) => c.text),
        ...(p.allergens ?? []),
        p.labelNotes ?? '',
        p.barcode ?? '',
      ]
        .filter(Boolean)
        .join(' '),
    })
  }

  // 声称规则
  for (const c of claims) {
    const cond = c.condition ? `${c.condition.op === '<=' ? '≤' : '≥'} ${c.condition.value} ${c.condition.unit}（${c.condition.basis}）` : '按标准条件核对'
    push({
      id: `claim-${c.id}`,
      kind: 'claim',
      title: `声称「${c.label}」`,
      snippet: trimSnippet(`${cond}。${c.note}`),
      to: `/claims?q=${encodeURIComponent(c.label)}`,
      meta: c.standards.map((s) => `${s.code} ${s.clause}`).join(' · '),
      keywords: [c.id, c.aliases.join(' '), c.nutrient ?? '', c.condition?.basis ?? '', c.extraConditions.join(' ')].join(' '),
    })
  }

  // 标准与条款
  for (const s of standards) {
    push({
      id: `std-${s.code}`,
      kind: 'standard',
      title: `${s.code} ${s.name}`,
      snippet: trimSnippet(`${s.status === 'current' ? '现行' : '已发布待实施'} · 实施日期 ${s.effective}`),
      to: `/standards?q=${encodeURIComponent(s.code)}`,
      meta: s.published ? `发布日期 ${s.published}` : undefined,
      keywords: `${s.name} ${s.code} ${s.status}`,
    })
  }
  for (const c of clauses) {
    push({
      id: `clause-${c.id}`,
      kind: 'standard',
      title: `${c.standard} ${c.clause}`,
      snippet: trimSnippet(c.text),
      to: `/standards?q=${encodeURIComponent(c.standard)}`,
      meta: `条款 · 生效 ${c.effectiveFrom}`,
      keywords: `${c.standard} ${c.topics.join(' ')} 标准 条款`,
    })
  }

  // 成分词典
  for (const it of ingredients) {
    push({
      id: `ing-${it.id}`,
      kind: 'ingredient',
      title: it.name,
      snippet: trimSnippet(it.summary),
      to: `/ingredients/${encodeURIComponent(it.id)}`,
      meta: `${it.category}${it.additive ? ' · 添加剂' : ''}`,
      keywords: `${it.aliases.join(' ')} ${it.category} ${it.allergenNote ?? ''} 配料 成分`,
    })
  }

  // 添加剂（只索引面向消费者的公开词条）
  for (const a of additives) {
    if (a.displayable === false || a.needsReview || a.status === 'draft') continue
    push({
      id: `add-${a.id}`,
      kind: 'additive',
      title: a.name,
      snippet: trimSnippet(`${a.nameEn ? `${a.nameEn} · ` : ''}${a.functions.join('、')}`),
      to: `/additives?q=${encodeURIComponent(a.name)}`,
      meta: `CNS ${a.cns || '—'} · INS ${a.ins || '—'}`,
      keywords: `${a.nameEn} ${a.cns} ${a.ins} ${a.functions.join(' ')} 添加剂`,
    })
  }

  // 术语
  for (const g of glossary) {
    push({
      id: `glossary-${compact(g.term)}`,
      kind: 'glossary',
      title: g.term,
      snippet: trimSnippet(`${g.plain} ${g.watch}`),
      to: `/translate?q=${encodeURIComponent(g.term)}`,
      meta: `术语 · ${g.category}`,
      keywords: `${g.aliases} ${g.category} 翻译 配料`,
    })
  }

  // 话术拆解
  for (const m of myths) {
    push({
      id: `myth-${m.id}`,
      kind: 'myth',
      title: m.phrase,
      snippet: trimSnippet(m.reality),
      to: `/myths?q=${encodeURIComponent(m.phrase)}`,
      meta: '话术拆解',
      keywords: `${m.literal} ${m.reality} ${m.check}`,
    })
  }

  // 常见问答
  for (const f of faqs) {
    push({
      id: `faq-${f.id}`,
      kind: 'faq',
      title: f.q,
      snippet: trimSnippet(f.a),
      to: `/ask?q=${encodeURIComponent(f.q)}`,
      meta: f.audience === 'merchant' ? '问答 · 商家' : '问答 · 用户',
      keywords: `${f.a} ${f.standards.join(' ')}`,
    })
  }

  // 专题
  for (const t of topics) {
    push({
      id: `topic-${t.id}`,
      kind: 'topic',
      title: t.title,
      snippet: trimSnippet(t.summary || t.body),
      to: `/topics/${t.id}`,
      meta: '科普专题',
      keywords: `${t.body} ${t.standards.join(' ')} ${t.relatedClaims.join(' ')}`,
    })
  }

  // 食谱
  for (const r of recipes) {
    push({
      id: `recipe-${r.id}`,
      kind: 'recipe',
      title: r.name,
      snippet: trimSnippet(`食材：${r.ingredients.map((i) => `${i.name} ${i.g}g`).join('、')}。${r.steps}`),
      to: '/cook',
      meta: r.tags.join(' · '),
      keywords: `${r.tags.join(' ')} ${r.ingredients.map((i) => i.name).join(' ')}`,
    })
  }

  // 保质期储存
  storageGuide.forEach((s, i) => {
    push({
      id: `storage-${i}-${compact(s.category)}`,
      kind: 'storage',
      title: `${s.category} 储存参考`,
      snippet: trimSnippet(`常温：${s.room}；冷藏：${s.fridge}；冷冻：${s.freezer}；开封后：${s.afterOpen}。${s.tips}`),
      to: '/shelf-life',
      meta: '保质期与储存',
      keywords: `${s.room} ${s.fridge} ${s.freezer} ${s.afterOpen} ${s.tips}`,
    })
  })

  // 知识闯关
  for (const q of quiz) {
    push({
      id: `quiz-${q.id}`,
      kind: 'quiz',
      title: q.q,
      snippet: trimSnippet(`${q.explain} 参考答案：${q.options[q.answer]}`),
      to: '/quiz',
      meta: '知识闯关',
      keywords: `${q.options.join(' ')} ${q.explain} ${q.refs.join(' ')}`,
    })
  }

  // 演示商家公示（合成演示档案，明确标注演示）
  push({
    id: `shop-${DEMO_MERCHANT_BUSINESS.shopName}`,
    kind: 'shop',
    title: DEMO_MERCHANT_BUSINESS.shopName,
    snippet: trimSnippet(`演示商家（合成数据）：${DEMO_MERCHANT_BUSINESS.intro ?? ''} 经营地址：${DEMO_MERCHANT_BUSINESS.address ?? ''}。`),
    to: '/shops',
    meta: '演示商家公示 · 用户端透明档案',
    keywords: [
      DEMO_MERCHANT_BUSINESS.nickname,
      DEMO_MERCHANT_BUSINESS.owner ?? '',
      DEMO_MERCHANT_BUSINESS.address ?? '',
      DEMO_MERCHANT_BUSINESS.scCode ?? '',
      DEMO_MERCHANT_BUSINESS.contact ?? '',
      DEMO_MERCHANT_BUSINESS.promise ?? '',
      '演示商家 合成示例 示例数据',
    ].join(' '),
  })
  // 演示商家产品（合成示例）
  for (const p of DEMO_MERCHANT_PRODUCT_SEEDS) {
    push({
      id: `mprod-${p.id}`,
      kind: 'merchant',
      title: p.name,
      snippet: trimSnippet(`配料：${p.ingredientsText}`),
      to: `/shops#${p.id}`,
      meta: `演示商家产品 · ${p.category}${p.spec ? ` · ${p.spec}` : ''}`,
      keywords: [
        p.name,
        p.category,
        p.spec,
        p.scCode ?? '',
        p.standardCode ?? '',
        p.ingredientsText,
        ...p.claims.map((c) => c.text),
        ...(p.faq ?? []).flatMap((f) => [f.q, f.a]),
        DEMO_MERCHANT_BUSINESS.shopName,
        '演示商家 合成示例 示例数据',
      ].join(' '),
    })
  }

  // 共享社区笔记（合成示例内容，不是真实用户评价）
  for (const n of DEMO_COMMUNITY_NOTES) {
    const body = n.text || n.tags.join('、')
    push({
      id: `note-${n.id}`,
      kind: 'note',
      title: `${n.productName} · 示例社区笔记`,
      snippet: trimSnippet(`${n.author ?? '示例用户'}：${body}`),
      to: '/community',
      meta: `示例社区笔记 · ${n.author ?? '示例用户'}`,
      keywords: `${n.productName} ${body} ${n.tags.join(' ')} ${n.author ?? ''} 示例笔记 合成示例`,
    })
  }

  // 功能入口
  for (const group of [...CONSUMER_TOOL_GROUPS, ...MERCHANT_TOOL_GROUPS]) {
    for (const it of group.items) {
      push({
        id: `tool-${it.to}-${it.title}`,
        kind: 'tool',
        title: it.title,
        snippet: trimSnippet(it.hint ?? group.sub),
        to: it.to,
        meta: `功能 · ${group.title}`,
        keywords: `${group.title} ${group.sub} ${it.hint ?? ''}`,
      })
    }
  }

  return hits
}

function getStaticIndex(): SearchHit[] {
  if (!staticIndex) staticIndex = buildStaticIndex()
  return staticIndex
}

function localHits(): SearchHit[] {
  const out: SearchHit[] = []
  if (typeof window === 'undefined') return out
  // 本机笔记
  for (const n of listNotes()) {
    const body = n.text || n.tags.join('、')
    out.push({
      id: `local-note-${n.id}`,
      kind: 'note',
      title: `${n.productName} · 我的笔记`,
      snippet: trimSnippet(body),
      to: '/community',
      meta: '我的笔记',
      keywords: `${n.productName} ${body} ${n.tags.join(' ')}`,
    })
  }
  // 本机核验历史（只补充未收录进档案库的本次核验商品，避免同一商品在“商品档案”里出现两次）
  const archivedNames = new Set([...archiveProducts, ...demoProducts].map((p) => compact(p.name)))
  const seenLocalHistory = new Set<string>()
  for (const raw of listHistory()) {
    const h = withLiveHistory(raw)
    const pid = h.product?.id ?? h.id
    if (allProductById.has(h.id) || allProductById.has(pid) || archivedNames.has(compact(h.name))) continue
    if (seenLocalHistory.has(compact(h.name))) continue
    seenLocalHistory.add(compact(h.name))
    out.push({
      id: `local-history-${h.id}`,
      kind: 'product',
      title: h.name,
      snippet: trimSnippet(`核验记录 · ${h.ruledCount ? `${h.ruledCount} 条可核对声称` : '配料与营养逐条解读'} · ${h.liveSentence}`),
      to: `/result/${h.id}`,
      meta: '核验记录',
      keywords: `${h.product.brand ?? ''} ${h.product.category ?? ''} ${h.product.ingredientsText}`,
    })
  }
  // 商家本机自定义产品：只挂当前商家自己的店名，并跳转到自己的产品档案
  const biz = getBusiness()
  const demoProductIds = new Set(DEMO_MERCHANT_PRODUCT_SEEDS.map((p) => p.id))
  for (const p of listProducts()) {
    if (demoProductIds.has(p.id)) continue
    out.push({
      id: `local-mprod-${p.id}`,
      kind: 'merchant',
      title: p.name,
      snippet: trimSnippet(`配料：${p.ingredientsText}`),
      to: `/merchant/products/new?id=${encodeURIComponent(p.id)}`,
      meta: `我的商家产品${biz?.shopName ? ` · ${biz.shopName}` : ''} · ${p.category}${p.spec ? ` · ${p.spec}` : ''}`,
      keywords: `${p.category} ${p.spec} ${p.ingredientsText} ${p.claims.map((c) => c.text).join(' ')}`,
    })
  }
  // 避免静态索引已有的条目重复太多
  return out
}

export interface GlobalSearchResult {
  query: string
  total: number
  groups: SearchGroup[]
  all: SearchHit[]
}

/**
 * 全站搜索（当前请求关键词）。静态索引懒加载；食物走统一速查（含同义名与别名）。
 */
export function searchAll(query: string, limitPerKind = 8): GlobalSearchResult {
  const q = String(query ?? '').trim()
  if (!q) return { query: '', total: 0, groups: [], all: [] }
  const staticHits = getStaticIndex()
  const candidate: SearchHit[] = [...staticHits, ...localHits()]

  // 食物数据：统一速查（同义名 + 括号别名）
  const foodHits = unifiedFoodSearch(q, 16)
  const foodSearch: SearchHit[] = foodHits.map((f) => {
    const parts: string[] = []
    if (f.comp.length) {
      const c = f.comp[0]
      parts.push(`每 100g 约 ${c.energyKcal} kcal · 蛋白 ${c.protein}g · 钠 ${c.sodium}mg`)
    }
    if (f.gi.length) parts.push(`GI ${f.gi[0].giLevel}（${f.gi[0].name}）`)
    if (f.purine.length) parts.push(`嘌呤 ${f.purine[0].mgPer100g}mg（${f.purine[0].level}）`)
    return {
      id: `food-${f.key}`,
      kind: 'food',
      title: f.title,
      snippet: parts.join(' · ') || '食物参考数据',
      to: `/foods?q=${encodeURIComponent(f.title)}`,
      meta: f.aliases.length ? `别名：${f.aliases.slice(0, 4).join('、')}` : '成分表 / GI / 嘌呤',
      keywords: [f.title, ...f.aliases, ...f.comp.map((c) => c.name), ...f.gi.map((g) => g.name), ...f.purine.map((p) => p.name)].join(' '),
      score: 0,
    }
  })

  // 去重（同 kind + to/title）并打分
  const seen = new Set<string>()
  const scored: SearchHit[] = []
  for (const h of [...foodSearch, ...candidate]) {
    const score = matchScore(h, q)
    if (!score) continue
    const key = `${h.kind}|${h.to}|${h.title}`
    if (seen.has(key)) continue
    seen.add(key)
    scored.push({ ...h, score })
  }
  scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.title.localeCompare(b.title, 'zh-Hans-CN'))

  const groups: SearchGroup[] = []
  for (const kind of SEARCH_KIND_ORDER) {
    const list = scored.filter((h) => h.kind === kind)
    if (!list.length) continue
    groups.push({
      kind,
      label: SEARCH_KIND_LABEL[kind],
      hits: list.slice(0, limitPerKind),
    })
  }
  const limitedAll = groups.flatMap((g) => g.hits)
  return { query: q, total: scored.length, groups, all: limitedAll }
}

/** 供全量成分表异步搜索补充（3477 条） */
export function buildCompositionHit(id: string, name: string, energyKcal: number | null | undefined, protein: number | null | undefined, sodium: number | null | undefined): SearchHit {
  return {
    id: `fullfood-${id}`,
    kind: 'food',
    title: name,
    snippet: `中国食物成分表：每 100g 能量 ${energyKcal ?? '—'} kcal · 蛋白质 ${protein ?? '—'} g · 钠 ${sodium ?? '—'} mg`,
    to: `/foods?q=${encodeURIComponent(name)}&scope=full`,
    meta: '全量成分表',
    keywords: name,
  }
}

export const SEARCH_SUGGESTIONS = ['番茄', '燕麦', '无糖', '低钠', '高蛋白', '苏打饼干', '良心小作坊', '我爱吃吃', 'GB 28050', '阿斯巴甜', '嘌呤', '话术']

export { archiveProducts, demoProducts }
