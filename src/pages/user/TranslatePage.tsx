import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { AllergenCard, ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Notice, PageHead, Section, Segmented, SourceBadge, useCopy } from '../../components/ui'
import { buildCitation, dedupeCitations, detectAllergens, matchClaimRule, parseIngredients } from '../../lib/engine'
import { archiveProducts, glossary, ingredients } from '../../lib/seed'
import type { Additive, AllergenHit, ClaimRule, Ingredient } from '../../lib/types'

type Filter = 'all' | 'additive' | 'claim' | 'unknown'

type Token =
  | { kind: 'ingredient'; key: string; name: string; ing: Ingredient; hits: AllergenHit[] }
  | { kind: 'additive'; key: string; name: string; additive: Additive; ingredient?: Ingredient; hits: AllergenHit[] }
  | { kind: 'unknown'; key: string; name: string; pending: boolean; hits: AllergenHit[] }
  | { kind: 'claim'; key: string; text: string; rule: ClaimRule }
  | { kind: 'term'; key: string; term: string; plain: string; watch: string; category: string }

const LIQUID_VALUE: Record<string, number> = {
  'solid_3_liquid_1.5': 1.5,
  'solid_0.75_liquid': 0.75,
  solid_10_liquid: 10,
  solid_6_liquid: 6,
  solid_3_liquid: 3,
}

function conditionText(rule: ClaimRule): string {
  const c = rule.condition
  if (!c) return '无数值条件：按措辞与配料判断'
  const unit = c.unit.split('/')[0]
  if (c.basis === 'dairy_only') return `仅乳品类：液体乳 ${c.op}${c.value} ${unit}/100 mL；乳粉 ${c.op}1.5 ${unit}/100 g`
  const liquid = c.basis === '100g_or_100mL' ? c.value : LIQUID_VALUE[c.basis]
  if (liquid === undefined) return `${c.op}${c.value} ${c.unit}`
  return `固体 ${c.op}${c.value} ${unit}/100 g；液体 ${c.op}${liquid} ${unit}/100 mL`
}

function nearWords(name: string): Ingredient[] {
  const chars = Array.from(new Set(name.split('')))
  return ingredients
    .map((i) => ({ i, score: chars.filter((c) => i.name.includes(c)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.i)
}

function usePending(q: string): { applied: string; busy: boolean } {
  const applied = useDeferredValue(q)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (applied === q) {
      setBusy(false)
      return
    }
    const t = window.setTimeout(() => setBusy(true), 160)
    return () => window.clearTimeout(t)
  }, [q, applied])
  return { applied, busy }
}

const EXAMPLES: { id: string; label: string; text: string }[] = [
  { id: 'ing', label: '配料表', text: '果葡糖浆、阿斯巴甜、卡拉胶' },
  { id: 'claim', label: '宣传语', text: '0 蔗糖 0 添加防腐剂 高蛋白' },
  { id: 'nutri', label: '营养成分表', text: '能量 180 kJ、蛋白质 3.5 g、脂肪 2.0 g、碳水化合物 25 g、糖 4.2 g、钠 120 mg' },
  {
    id: 'archive',
    label: '社区上传配料表',
    text:
      archiveProducts.find((p) => p.id === 'arch-08')?.ingredientsText ??
      archiveProducts[0]?.ingredientsText ??
      '水、果葡糖浆、白砂糖、食品添加剂（二氧化碳、焦糖色、磷酸、咖啡因）、食用香精',
  },
]

/**
 * 标签翻译 `/translate`（09 §2.38）
 * 粘贴配料表 / 营养表 / 一句宣传语 → 本机词典逐词拆开解释（规则匹配，不是大模型）。
 * 内容只在本机处理，不保存、不上传。
 */
export default function TranslatePage() {
  const [params] = useSearchParams()
  const textParam = params.get('text') ?? ''
  const [text, setText] = useState(textParam)
  const { applied, busy } = usePending(text)
  const [filter, setFilter] = useState<Filter>('all')
  const { copied, copy } = useCopy()

  useEffect(() => {
    setText(textParam)
  }, [textParam])

  const tokens = useMemo<Token[]>(() => {
    const src = applied.trim()
    if (!src) return []
    const out: Token[] = []
    const seen = new Set<string>()

    for (const n of parseIngredients(src)) {
      const name = n.name || n.raw
      const additive = n.additive && n.additive.displayable ? n.additive : undefined
      const key = `n-${n.index}`
      if (additive) out.push({ kind: 'additive', key, name, additive, ingredient: n.ingredient, hits: n.allergenHits })
      else if (n.ingredient) out.push({ kind: 'ingredient', key, name, ing: n.ingredient, hits: n.allergenHits })
      else out.push({ kind: 'unknown', key, name: n.raw, pending: Boolean(n.additive), hits: n.allergenHits })
      seen.add(name)
    }

    const seenRule = new Set<string>()
    const pushClaim = (raw: string) => {
      const rule = matchClaimRule(raw)
      if (!rule || seenRule.has(rule.id)) return
      seenRule.add(rule.id)
      out.push({ kind: 'claim', key: `c-${rule.id}`, text: raw.trim(), rule })
    }
    pushClaim(src)
    for (const seg of src.split(/[\s,，。、；;！!？?\n]+/)) {
      if (seg.length >= 2) pushClaim(seg)
    }

    const seenTerm = new Set<string>()
    for (const g of glossary) {
      const terms = [g.term, ...g.aliases.split(/[、,，\s]+/)].filter((t) => t.length >= 2)
      if (!terms.some((t) => src.includes(t))) continue
      if (seenTerm.has(g.term) || seen.has(g.term)) continue
      seenTerm.add(g.term)
      out.push({ kind: 'term', key: `t-${g.term}`, term: g.term, plain: g.plain, watch: g.watch, category: g.category })
    }

    return out
  }, [applied])

  const allergenHits = useMemo(() => {
    const out: AllergenHit[] = []
    const add = (h: AllergenHit) => {
      if (!out.some((x) => x.classId === h.classId && x.term === h.term)) out.push(h)
    }
    for (const t of tokens) if ('hits' in t) t.hits.forEach(add)
    detectAllergens(applied).forEach(add)
    return out
  }, [tokens, applied])

  const counts = useMemo(
    () => ({
      ingredient: tokens.filter((t) => t.kind === 'ingredient').length,
      additive: tokens.filter((t) => t.kind === 'additive').length,
      claim: tokens.filter((t) => t.kind === 'claim').length,
      term: tokens.filter((t) => t.kind === 'term').length,
      unknown: tokens.filter((t) => t.kind === 'unknown').length,
    }),
    [tokens],
  )

  const shown = useMemo(() => {
    if (filter === 'all') return tokens
    return tokens.filter((t) => t.kind === filter)
  }, [tokens, filter])

  const translation = useMemo(() => {
    const lines: { k: string; v: string }[] = []
    for (const t of tokens) {
      if (t.kind === 'ingredient') lines.push({ k: t.name, v: `${t.ing.category}。${t.ing.summary}` })
      else if (t.kind === 'additive') lines.push({ k: t.name, v: `食品添加剂，功能类别：${t.additive.functions.join('、')}，CNS ${t.additive.cns}。` })
      else if (t.kind === 'unknown') lines.push({ k: t.name, v: '这个词暂未单独整理说明，可以结合配料表原文理解。' })
      else if (t.kind === 'claim') lines.push({ k: `「${t.text}」`, v: `${t.rule.label}，条件：${conditionText(t.rule)}。` })
      else lines.push({ k: t.term, v: t.plain })
    }
    return lines
  }, [tokens])

  const empty = !applied.trim()

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="标签翻译" title="把标签上的词翻译成人话" lead="粘贴配料表、营养成分表或一句宣传语，逐词拆开解释。只解释词义，不判断好坏，不给结论。" />

      <Card tape="left" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="translate" size={40} />
              <span className="u1-hero__title">粘贴原文</span>
            </div>
            <p className="u1-hero__text">配料表、营养成分表或一句宣传语都可以。内容仅用于本次翻译，不保存、不公开。</p>
            <label className="field__label" htmlFor="u1-translate-input">
              标签原文
            </label>
            <textarea
              id="u1-translate-input"
              className="textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="例如：果葡糖浆、阿斯巴甜、卡拉胶"
              rows={4}
            />
            <div className="u1-chiprow">
              <span className="tiny">试试示例：</span>
              {EXAMPLES.map((ex) => (
                <button key={ex.id} type="button" className="u1-index__chip" onClick={() => setText(ex.text)}>
                  {ex.label}
                </button>
              ))}
              {text ? (
                <button type="button" className="link-btn" onClick={() => setText('')}>
                  清空
                </button>
              ) : null}
            </div>
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="magnifier" text="我按词典逐词查，查不到就直说查不到，不猜。" />
          </div>
        </div>
        <Notice tone="sand">规则匹配，不是大模型：词义来自成分词典、添加剂词库、声称规则与术语表。</Notice>
      </Card>

      {empty ? (
        <Card>
          <EmptyState
            art="card"
            title="先贴一段标签原文"
            text="可以贴配料表、营养成分表，或者包装正面的一句话。没有内容时这里不显示空白。"
            actions={
              <>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => setText(EXAMPLES[0].text)}>
                  用配料表示例
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setText(EXAMPLES[1].text)}>
                  用宣传语示例
                </button>
              </>
            }
          />
        </Card>
      ) : (
        <>
          <Section title="分词结果" sub={`配料词 ${counts.ingredient} · 添加剂 ${counts.additive} · 声称 ${counts.claim} · 术语 ${counts.term} · 暂未收录 ${counts.unknown}`}>
            <Segmented
              value={filter}
              options={[
                { value: 'all', label: `全部 ${tokens.length}` },
                { value: 'additive', label: `只看添加剂 ${counts.additive}` },
                { value: 'claim', label: `只看声称 ${counts.claim}` },
                { value: 'unknown', label: `暂未收录 ${counts.unknown}` },
              ]}
              onChange={setFilter}
              ariaLabel="筛选词卡"
            />

            {busy ? (
              <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
                <SkeletonCard lines={3} />
                <SkeletonCard lines={3} />
              </div>
            ) : shown.length ? (
              <div className="grid grid--2 u1-gap-top">
                {shown.map((t) => {
                  if (t.kind === 'ingredient') {
                    return (
                      <article key={t.key} className="u1-token">
                        <div className="u1-token__head">
                          <span className="u1-token__word">{t.name}</span>
                          <span className="tag tag--plain">{t.ing.category}</span>
                        </div>
                        <p className="u1-token__text">{t.ing.summary}</p>
                        {t.ing.aliases.length ? <p className="tiny">别名：{t.ing.aliases.join('、')}</p> : null}
                        {t.hits.length ? (
                          <p className="tiny">
                            致敏提示：{t.hits.map((h) => `${h.className}（命中“${h.term}”）`).join('；')}
                          </p>
                        ) : null}
                        <div className="row" style={{ gap: 8 }}>
                          <Link className="link-btn" to={`/ingredients/${t.ing.id}`}>
                            看词条
                          </Link>
                        </div>
                      </article>
                    )
                  }
                  if (t.kind === 'additive') {
                    return (
                      <article key={t.key} className="u1-token">
                        <div className="u1-token__head">
                          <span className="u1-token__word">{t.additive.name}</span>
                          <span className="tag tag--stone num">CNS {t.additive.cns}</span>
                        </div>
                        <p className="u1-token__text">
                          食品添加剂 · 功能类别：{t.additive.functions.join('、')}
                          {t.additive.nameEn ? ` · ${t.additive.nameEn}` : ''}
                        </p>
                        <p className="tiny">GB 2760—2024 附录 A 表 A.1 · 具体使用范围与最大使用量以标准原文为准</p>
                        <div className="row" style={{ gap: 8 }}>
                          <Link className="link-btn" to={`/additives?q=${encodeURIComponent(t.additive.name)}`}>
                            在添加剂查询里看
                          </Link>
                          {t.ingredient ? (
                            <Link className="link-btn" to={`/ingredients/${t.ingredient.id}`}>
                              看配料词条
                            </Link>
                          ) : null}
                        </div>
                      </article>
                    )
                  }
                  if (t.kind === 'claim') {
                    const cites = dedupeCitations(t.rule.standards.map((s) => buildCitation(s.code, s.clause, s.sub)))
                    return (
                      <article key={t.key} className="u1-token">
                        <div className="u1-token__head">
                          <span className="u1-token__word">「{t.text}」</span>
                          <span className="tag tag--moss">声称</span>
                        </div>
                        <p className="u1-token__text">
                          匹配到规则：{t.rule.label}。条件：{conditionText(t.rule)}。
                        </p>
                        {t.rule.extraConditions.length ? <p className="tiny">附加条件：{t.rule.extraConditions.join('；')}</p> : null}
                        <p className="tiny">这是规则匹配的结果，不是大模型判断；是否满足要看商品标签的标示值。</p>
                        {cites.length ? (
                          <details className="u1-details">
                            <summary>
                              <Icon name="book" size={16} />
                              依据条款（{cites.length} 条）
                            </summary>
                            <div className="u1-details__body">
                              {cites.map((c, i) => (
                                <ClauseCite key={`${c.standardCode}-${c.clause}-${i}`} cite={c} />
                              ))}
                            </div>
                          </details>
                        ) : (
                          <p className="tiny">这条表述不在已收录规则内，没有可引用的条款。</p>
                        )}
                        <div className="row" style={{ gap: 8 }}>
                          <Link className="link-btn" to={`/claims?q=${encodeURIComponent(t.rule.aliases[0] ?? t.rule.label)}`}>
                            看这条规则
                          </Link>
                          <Link className="link-btn" to={`/products?q=${encodeURIComponent(t.rule.aliases[0] ?? t.rule.label)}`}>
                            用它查商品
                          </Link>
                        </div>
                      </article>
                    )
                  }
                  if (t.kind === 'term') {
                    return (
                      <article key={t.key} className="u1-token">
                        <div className="u1-token__head">
                          <span className="u1-token__word">{t.term}</span>
                          <span className="tag tag--plain">{t.category}</span>
                        </div>
                        <p className="u1-token__text">{t.plain}</p>
                        <p className="u1-token__watch">{t.watch}</p>
                      </article>
                    )
                  }
                  const near = nearWords(t.name)
                  return (
                    <article key={t.key} className="u1-token u1-token--unknown">
                      <div className="u1-token__head">
                        <span className="u1-token__word">{t.name}</span>
                        <span className="tag tag--stone">暂未收录</span>
                      </div>
                      <p className="u1-token__text">
                        该词暂未单独整理说明，可结合配料表原文理解。
                      </p>
                      {near.length ? (
                        <div className="u1-chiprow">
                          <span className="tiny">相近词：</span>
                          {near.map((n) => (
                            <Link key={n.id} to={`/ingredients/${n.id}`} className="tag tag--plain">
                              {n.name}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                      <div className="row" style={{ gap: 8 }}>
                        <Link className="link-btn" to="/contribute">
                          提交补充
                        </Link>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <Card className="card--flat u1-gap-top">
                <p className="muted">这一类里没有词条。换个筛选看看。</p>
              </Card>
            )}
          </Section>

          <Section title="致敏提示" sub="只在原文文本内匹配，不从商品名推断">
            <AllergenCard hits={allergenHits} />
          </Section>

          <Section title="整段译文" sub="按原文顺序把每个词串成一句话">
            <div className="stack stack--sm">
              <div className="u1-translation">
                {translation.map((l) => (
                  <div key={`${l.k}-${l.v}`} className="u1-translation__line">
                    <span className="u1-translation__k">{l.k}</span>：{l.v}
                  </div>
                ))}
              </div>
              <div className="row row--between">
                <span className="tiny">
                  译文来自内置词库 <SourceBadge kind="ref" />
                </span>
                <button
                  type="button"
                  className="btn btn--soft btn--sm"
                  onClick={() => copy(translation.map((l) => `${l.k}：${l.v}`).join('\n'))}
                >
                  <Icon name="copy" size={16} />
                  {copied ? '已复制' : '复制译文'}
                </button>
              </div>
            </div>
          </Section>
        </>
      )}

      <Section title="边界" sub="只解释词义">
        <Card className="card--flat stack stack--sm">
          <p className="tiny">暂未收录的词只显示原文，不猜含义；可以结合包装配料表继续核对。</p>
          <p className="tiny">致敏提示只在原文文本内匹配，未匹配到不等于不含。</p>
          <p className="tiny">页面不保存你粘贴的内容，也不会对外公开。</p>
          <Disclaimer kind="user" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/ingredients">
          成分词典
        </Link>
        <Link className="btn btn--ghost" to="/additives">
          添加剂查询
        </Link>
        <Link className="btn btn--ghost" to="/claims">
          声称词典
        </Link>
      </div>
    </div>
  )
}
