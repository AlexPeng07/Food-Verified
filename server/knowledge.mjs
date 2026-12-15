/**
 * 知识库检索（服务端，纯 JS + 本地种子 JSON，无第三方依赖）。
 * 读取 data/seed/ 下的声称、标准条款、常见问答、术语、配料、话术与社区用户上传的档案；
 * 既供 /api/ask 的检索增强使用，也可离线单测。项目根与部署布局（dist/server/ → dist/data/seed）都成立。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEED_DIR = path.join(ROOT, 'data', 'seed')

/** 与 src/lib/copy.ts 的 COPY.aiNoResult 逐字一致（测试锁定） */
export const NO_RESULT_TEXT = '档案里没有这条记录。你可以拍包装让我核验，或者直接核对包装原文。'

function readSeed(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(SEED_DIR, name), 'utf8'))
  } catch {
    return fallback
  }
}

let cache = null

function load() {
  if (cache) return cache
  const claimsJson = readSeed('claims.json', { claims: [] })
  const standardsJson = readSeed('standards.json', { standards: [], clauses: [] })
  const faqJson = readSeed('faq.json', { items: [] })
  const glossaryJson = readSeed('glossary.json', { items: [] })
  const ingredientsJson = readSeed('ingredients.json', { items: [] })
  const mythsJson = readSeed('myths.json', { items: [] })
  const archiveJson = readSeed('archive-products.json', { products: [] })
  cache = {
    claims: Array.isArray(claimsJson.claims) ? claimsJson.claims : [],
    standards: Array.isArray(standardsJson.standards) ? standardsJson.standards : [],
    clauses: Array.isArray(standardsJson.clauses) ? standardsJson.clauses : [],
    faqs: Array.isArray(faqJson.items) ? faqJson.items : [],
    glossary: Array.isArray(glossaryJson.items) ? glossaryJson.items : [],
    ingredients: Array.isArray(ingredientsJson.items) ? ingredientsJson.items : [],
    myths: Array.isArray(mythsJson.items) ? mythsJson.items : [],
    products: Array.isArray(archiveJson.products) ? archiveJson.products : [],
  }
  return cache
}

const compact = (s) => String(s || '').toLowerCase().replace(/\s+/g, '')

function queryTokens(query) {
  return String(query || '')
    .toLowerCase()
    .replace(/[？?！!。，,、；;：:、“”"'‘’（）()【】\[\]《》<>]/g, ' ')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
}

/** 词条按空格/括号/分隔符拆开，便于“雪碧 零卡柠檬味汽水（…）”这类名称匹配“雪碧有糖吗” */
function expandTerms(terms) {
  const out = []
  for (const t of terms) {
    const s = String(t || '').trim()
    if (!s) continue
    out.push(s)
    for (const part of s.split(/[\s（）()·/、,，;；|【】\[\]《》<>—\-]+/)) {
      const p = part.trim()
      if (p && p !== s) out.push(p)
    }
  }
  return out
}

/** 双向打分：问题词出现在资料里，或资料的词条/别名出现在问题里（处理中文无空格提问） */
function scoreOf(text, terms, tokens, qCompact) {
  const hay = String(text || '').toLowerCase()
  let score = 0
  for (const t of tokens) {
    if (hay.includes(t)) score += 1
  }
  for (const term of expandTerms(terms)) {
    const c = compact(term)
    if (c.length >= 2 && qCompact.includes(c)) score += 2
  }
  return score
}

function splitAliases(aliases) {
  if (Array.isArray(aliases)) return aliases.map((a) => String(a || '').trim()).filter(Boolean)
  return String(aliases || '')
    .split(/[、,，;；/|]/)
    .map((a) => a.trim())
    .filter(Boolean)
}

const truncate = (s, max) => {
  const str = String(s || '').replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

/**
 * 确定性检索：返回按相关度排序的前 8 条来源。
 * 每条 { id, kind, title, snippet, ref, to }；kind 含 'product'（社区用户上传的档案）。
 */
export function searchKnowledge(query, limit = 8) {
  const tokens = queryTokens(query)
  const qCompact = compact(query)
  if (!tokens.length && !qCompact) return []
  const k = load()
  const out = []

  const push = (item, text, terms) => {
    const score = scoreOf(text, terms, tokens, qCompact)
    if (score > 0) out.push({ score, item })
  }

  for (const c of k.claims) {
    const snippet =
      c.condition && typeof c.condition === 'object'
        ? `条件 ${c.condition.op}${c.condition.value} ${c.condition.unit || ''}${c.extraConditions?.length ? `；${c.extraConditions.join('；')}` : ''}${c.note ? `；${c.note}` : ''}`
        : c.note || ''
    push(
      {
        id: `claim-${c.id}`,
        kind: 'claim',
        title: `声称：${c.label}`,
        snippet,
        ref: (c.standards || []).map((s) => `${s.code} ${s.clause}`).join('；'),
        to: '/claims',
      },
      [c.label, ...(c.aliases || []), c.note, snippet].join(' '),
      [c.label, ...(c.aliases || [])],
    )
  }

  for (const s of k.standards) {
    push(
      {
        id: `std-${s.code}`,
        kind: 'standard',
        title: `${s.code} ${s.name}`,
        snippet: `${s.status === 'current' ? '现行' : `${s.effective} 实施`} · 发布 ${s.published}`,
        ref: s.source,
        to: '/standards',
      },
      `${s.code} ${s.name}`,
      [s.code, s.name],
    )
  }

  for (const cl of k.clauses) {
    push(
      {
        id: `clause-${cl.id}`,
        kind: 'standard',
        title: `${cl.standard} ${cl.clause}`,
        snippet: cl.text,
        ref: `${cl.effectiveFrom} 起`,
        to: '/standards',
      },
      `${cl.standard} ${cl.clause} ${cl.text}`,
      [cl.clause],
    )
  }

  for (const f of k.faqs) {
    push(
      {
        id: `faq-${f.id}`,
        kind: 'faq',
        title: f.q,
        snippet: f.a,
        ref: (f.standards || []).join('；') || '常见问答',
        to: '/about',
      },
      `${f.q} ${f.a}`,
      [f.q],
    )
  }

  for (const g of k.glossary) {
    push(
      {
        id: `glossary-${g.term}`,
        kind: 'glossary',
        title: `术语：${g.term}`,
        snippet: `${g.plain} ${g.watch}`,
        ref: g.category,
        to: '/translate',
      },
      `${g.term} ${g.aliases} ${g.plain} ${g.watch}`,
      [g.term, ...splitAliases(g.aliases)],
    )
  }

  for (const i of k.ingredients) {
    push(
      {
        id: `ing-${i.id}`,
        kind: 'ingredient',
        title: `配料：${i.name}`,
        snippet: i.summary,
        ref: i.category,
        to: `/ingredients/${i.id}`,
      },
      [i.name, ...(i.aliases || []), i.summary].join(' '),
      [i.name, ...(i.aliases || [])],
    )
  }

  for (const m of k.myths) {
    push(
      {
        id: `myth-${m.id}`,
        kind: 'myth',
        title: `话术：${m.phrase}`,
        snippet: `${m.literal} ${m.reality}`,
        ref: m.check,
        to: '/myths',
      },
      `${m.phrase} ${m.literal} ${m.reality} ${m.check}`,
      [m.phrase],
    )
  }

  for (const p of k.products) {
    const claimTexts = (p.claims || []).map((c) => c.text).filter(Boolean)
    const snippet = [
      p.brand ? p.brand : '',
      p.spec ? p.spec : '',
      p.category ? p.category : '',
      p.ingredientsText ? `配料：${truncate(p.ingredientsText, 140)}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    push(
      {
        id: `product-${p.id}`,
        kind: 'product',
        title: `档案：${p.name}`,
        snippet: snippet || `档案 ${p.no || p.id}`,
        ref: `档案 ${p.no || p.id} · 社区用户上传的 · 按图转录`,
        to: `/products/${p.id}`,
      },
      [p.name, p.brand, p.category, ...claimTexts, p.ingredientsText].join(' '),
      [p.name, p.brand, ...claimTexts],
    )
  }

  return out
    .map((x, index) => ({ ...x, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.item)
}

const KIND_LABEL = {
  claim: '声称规则',
  standard: '标准条款',
  faq: '常见问答',
  glossary: '术语',
  ingredient: '配料',
  myth: '话术',
  product: '商品档案',
}

/** 把检索到的来源拼成 [S1]..[Sn] 的上下文，供模型只依据这些资料回答 */
export function buildContext(sources) {
  return sources
    .map((s, i) => {
      const kind = KIND_LABEL[s.kind] || s.kind
      return `[S${i + 1}]（${kind}）${s.title}\n摘要：${s.snippet}\n依据：${s.ref}`
    })
    .join('\n\n')
}

const FORBIDDEN_CONCLUSION_WORDS = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']

/** 结论词检查：放行“食品安全”这一标准名称用语，其余命中即视为越界 */
export function hasForbiddenConclusion(text) {
  const cleaned = String(text || '').replace(/食品安全/g, '')
  return FORBIDDEN_CONCLUSION_WORDS.some((w) => cleaned.includes(w))
}

/**
 * 校验模型引用答案：used 为有效序号数组且非空、answer 非空且 ≤1200 字、
 * 至少含一个合法 [S#] 且每个 [S#] 都在 used 内、无结论词。
 * 返回 { ok:true, answer, used, cited, sources } 或 { ok:false, error }。
 */
export function validateCitedAnswer(raw, sources) {
  const list = Array.isArray(sources) ? sources : []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'bad_shape' }
  const answerRaw = raw.answer
  if (typeof answerRaw !== 'string') return { ok: false, error: 'bad_answer' }
  const answer = answerRaw.trim()
  if (!answer) return { ok: false, error: 'empty_answer' }
  if (answer.length > 1200) return { ok: false, error: 'answer_too_long' }
  if (answer === 'NO_RESULT' || answer.includes('NO_RESULT')) return { ok: false, error: 'no_result' }

  const rawUsed = raw.used
  if (!Array.isArray(rawUsed) || rawUsed.length === 0) return { ok: false, error: 'bad_used' }
  const used = []
  for (const n of rawUsed) {
    if (!Number.isInteger(n) || n < 1 || n > list.length) return { ok: false, error: 'bad_used' }
    if (!used.includes(n)) used.push(n)
  }

  const cited = []
  const citeRe = /\[S(\d+)\]/g
  let m
  while ((m = citeRe.exec(answer)) !== null) {
    const n = Number(m[1])
    if (!Number.isInteger(n) || n < 1 || n > list.length) return { ok: false, error: 'bad_citation' }
    if (!cited.includes(n)) cited.push(n)
  }
  if (!cited.length) return { ok: false, error: 'missing_citation' }
  if (hasForbiddenConclusion(answer)) return { ok: false, error: 'forbidden_word' }

  // 模型偶尔漏列 used；以正文中实际出现的合法 [S#] 为准补齐，引用编号本身必须都在来源范围内
  const mergedUsed = [...new Set([...used, ...cited])].sort((a, b) => a - b)
  return { ok: true, answer, used: mergedUsed, cited, sources: list }
}

export const __test__ = {
  load,
  queryTokens,
  buildContext,
  validateCitedAnswer,
  hasForbiddenConclusion,
  NO_RESULT_TEXT,
  SEED_DIR,
}
