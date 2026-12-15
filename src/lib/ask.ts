/**
 * 本机检索答疑 —— 没有大模型时的确定性降级：把问题里的词和种子知识（声称、标准、成分、术语、常见问答、话术、社区上传档案）做确定性匹配。
 * 与 server/knowledge.mjs 使用同一套评分规则：命中才回答，并逐条给出可点开的来源；未命中输出固定话术（15 §九）。
 * 在未配置 AI 或 AI 服务不可用时使用；提问内容不上传、不保存。
 */
import { COPY } from './copy'
import { archiveProducts, claims, clauses, faqs, glossary, ingredients, myths, standards } from './seed'

export type SourceKind = 'claim' | 'standard' | 'faq' | 'glossary' | 'ingredient' | 'myth' | 'product'

export interface AskSource {
  id: string
  kind: SourceKind
  title: string
  snippet: string
  ref: string
  to?: string
}

export interface AskAnswer {
  found: boolean
  text: string
  sources: AskSource[]
}

export const PRESET_QUESTIONS: { id: string; q: string; keywords: string[] }[] = [
  { id: 'q1', q: '“0 蔗糖”能说成“无糖”吗？', keywords: ['蔗糖', '无糖', '0蔗糖'] },
  { id: 'q2', q: '“0 添加防腐剂”现在还能印吗？', keywords: ['添加', '防腐剂', '不添加'] },
  { id: 'q3', q: '“低钠”和“极低钠”差多少？', keywords: ['低钠', '极低钠', '钠'] },
  { id: 'q4', q: '配料表里的“柠檬酸”是什么？', keywords: ['柠檬酸', '添加剂', '酸度调节剂'] },
  { id: 'q5', q: '“非油炸”算含量声称吗？', keywords: ['非油炸', '油炸'] },
  { id: 'q6', q: '致敏物质一定要标吗？', keywords: ['致敏', '过敏', '麸质'] },
  { id: 'q7', q: '按“每份”标示时怎么算 NRV%？', keywords: ['每份', 'nrv', '营养成分表'] },
  { id: 'q8', q: '新国标什么时候实施？', keywords: ['新标', '2025', '实施', '生效'] },
]

const compact = (s: string) => s.toLowerCase().replace(/\s+/g, '')

function queryTokens(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[？?！!。，,、；;：:、“”"'‘’（）()【】[\]《》<>]/g, ' ')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
}

/** 词条按空格/括号/分隔符拆开，便于“雪碧 零卡柠檬味汽水（…）”这类名称匹配“雪碧有糖吗” */
function expandTerms(terms: string[]): string[] {
  const out: string[] = []
  for (const t of terms) {
    const s = t.trim()
    if (!s) continue
    out.push(s)
    for (const part of s.split(/[\s（）()·/、,，;；|【】[\]《》<>—\-]+/)) {
      const p = part.trim()
      if (p && p !== s) out.push(p)
    }
  }
  return out
}

/** 双向打分：问题词出现在资料里，或资料的词条/别名出现在问题里（处理中文无空格提问） */
function scoreOf(text: string, terms: string[], tokens: string[], qCompact: string): number {
  const hay = text.toLowerCase()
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

function truncate(s: string, max: number): string {
  const str = s.replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

export function searchKnowledge(query: string): AskSource[] {
  const tokens = queryTokens(query)
  const qCompact = compact(query)
  if (!tokens.length && !qCompact) return []

  const out: { score: number; index: number; item: AskSource }[] = []
  const push = (item: AskSource, text: string, terms: string[]) => {
    const score = scoreOf(text, terms, tokens, qCompact)
    if (score > 0) out.push({ score, index: out.length, item })
  }

  for (const c of claims) {
    const snippet = c.condition
      ? `条件 ${c.condition.op}${c.condition.value} ${c.condition.unit}；${c.extraConditions.join('；')}`
      : c.note
    push(
      {
        id: `claim-${c.id}`,
        kind: 'claim',
        title: `声称：${c.label}`,
        snippet,
        ref: c.standards.map((s) => `${s.code} ${s.clause}`).join('；'),
        to: '/claims',
      },
      [c.label, ...c.aliases, c.note, snippet].join(' '),
      [c.label, ...c.aliases],
    )
  }

  for (const s of standards) {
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

  for (const cl of clauses) {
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

  for (const f of faqs) {
    push(
      {
        id: `faq-${f.id}`,
        kind: 'faq',
        title: f.q,
        snippet: f.a,
        ref: f.standards.join('；') || '常见问答',
        to: '/about',
      },
      `${f.q} ${f.a}`,
      [f.q],
    )
  }

  for (const g of glossary) {
    const aliases = g.aliases
      .split(/[、,，;；/|]/)
      .map((a) => a.trim())
      .filter(Boolean)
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
      [g.term, ...aliases],
    )
  }

  for (const i of ingredients) {
    push(
      {
        id: `ing-${i.id}`,
        kind: 'ingredient',
        title: `配料：${i.name}`,
        snippet: i.summary,
        ref: i.category,
        to: `/ingredients/${i.id}`,
      },
      [i.name, ...i.aliases, i.summary].join(' '),
      [i.name, ...i.aliases],
    )
  }

  for (const m of myths) {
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

  for (const p of archiveProducts) {
    const claimTexts = p.claims.map((c) => c.text).filter(Boolean)
    const snippet = [
      p.brand ?? '',
      p.spec ?? '',
      p.category ?? '',
      p.ingredientsText ? `配料：${truncate(p.ingredientsText, 140)}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    push(
      {
        id: `product-${p.id}`,
        kind: 'product',
        title: `档案：${p.name}`,
        snippet: snippet || `档案 ${p.no ?? p.id}`,
        ref: `档案 ${p.no ?? p.id} · 社区上传 · 按图转录`,
        to: `/products/${p.id}`,
      },
      [p.name, p.brand ?? '', p.category ?? '', ...claimTexts, p.ingredientsText ?? ''].join(' '),
      [p.name, p.brand ?? '', ...claimTexts],
    )
  }

  return out
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 8)
    .map((x) => x.item)
}

export function answerQuestion(query: string): AskAnswer {
  const sources = searchKnowledge(query)
  if (!sources.length) {
    return { found: false, text: COPY.aiNoResult, sources: [] }
  }
  return {
    found: true,
    text: `在本机知识库里找到 ${sources.length} 条相关记录，先看前三条：`,
    sources,
  }
}

export function sourceTag(index: number): string {
  return `[S${index + 1}]`
}
