/**
 * 本机检索答疑 —— 没有大模型：把问题里的词和种子知识（声称、标准、成分、术语、常见问答、话术）做确定性匹配。
 * 命中才回答，并逐条给出可点开的来源；未命中输出固定话术（15 §九）。
 * 提问内容不上传、不保存。
 */
import { COPY } from './copy'
import { claims, clauses, faqs, glossary, ingredients, myths, standards } from './seed'

export type SourceKind = 'claim' | 'standard' | 'faq' | 'glossary' | 'ingredient' | 'myth'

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

function hits(text: string, keys: string[]): number {
  const t = text.toLowerCase()
  let n = 0
  for (const k of keys) {
    if (k && t.includes(k.toLowerCase())) n += 1
  }
  return n
}

export function searchKnowledge(query: string): AskSource[] {
  const keys = query
    .replace(/[？?！!。，,、“”"'（）()]/g, ' ')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
  if (!keys.length) return []

  const out: AskSource[] = []

  for (const c of claims) {
    const score = hits([c.label, ...c.aliases, c.note].join(' '), keys)
    if (score > 0) {
      out.push({
        id: `claim-${c.id}`,
        kind: 'claim',
        title: `声称：${c.label}`,
        snippet: c.condition ? `条件 ${c.condition.op}${c.condition.value} ${c.condition.unit}；${c.extraConditions.join('；')}` : c.note,
        ref: c.standards.map((s) => `${s.code} ${s.clause}`).join('；'),
        to: '/claims',
      })
    }
  }

  for (const s of standards) {
    if (hits(`${s.code} ${s.name}`, keys) > 0) {
      out.push({ id: `std-${s.code}`, kind: 'standard', title: `${s.code} ${s.name}`, snippet: `${s.status === 'current' ? '现行' : `${s.effective} 实施`} · 发布 ${s.published}`, ref: s.source, to: '/standards' })
    }
  }

  for (const cl of clauses) {
    if (hits(`${cl.clause} ${cl.text}`, keys) > 0) {
      out.push({ id: `clause-${cl.id}`, kind: 'standard', title: `${cl.standard} ${cl.clause}`, snippet: cl.text, ref: `${cl.effectiveFrom} 起`, to: '/standards' })
    }
  }

  for (const f of faqs) {
    if (hits(`${f.q} ${f.a}`, keys) > 0) {
      out.push({ id: `faq-${f.id}`, kind: 'faq', title: f.q, snippet: f.a, ref: f.standards.join('；') || '常见问答', to: '/about' })
    }
  }

  for (const g of glossary) {
    if (hits(`${g.term} ${g.aliases} ${g.plain}`, keys) > 0) {
      out.push({ id: `glossary-${g.term}`, kind: 'glossary', title: `术语：${g.term}`, snippet: `${g.plain} ${g.watch}`, ref: g.category, to: '/translate' })
    }
  }

  for (const i of ingredients) {
    if (hits([i.name, ...i.aliases, i.summary].join(' '), keys) > 0) {
      out.push({ id: `ing-${i.id}`, kind: 'ingredient', title: `配料：${i.name}`, snippet: i.summary, ref: i.category, to: `/ingredients/${i.id}` })
    }
  }

  for (const m of myths) {
    if (hits(`${m.phrase} ${m.literal} ${m.reality}`, keys) > 0) {
      out.push({ id: `myth-${m.id}`, kind: 'myth', title: `话术：${m.phrase}`, snippet: `${m.literal} ${m.reality}`, ref: m.check, to: '/myths' })
    }
  }

  return out.slice(0, 8)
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
