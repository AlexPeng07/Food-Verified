import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon, OUTCOME_LABEL, StateBadge } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, SourceBadge, useCopy } from '../../components/ui'
import { RULE_STATUS_NOTE, buildCitation, dedupeCitations, normalizeClaimText } from '../../lib/engine'
import { claims, claimsUpdatedAt, hasDraftRules, myths } from '../../lib/seed'
import type { ClaimRule } from '../../lib/types'

const QUICK = ['无糖', '低糖', '低钠', '0 蔗糖', '高蛋白', '非油炸']

const CATEGORY_OF: Record<string, string> = {
  sugar: '糖',
  sodium: '钠',
  fat: '脂肪',
  saturatedFat: '饱和与反式脂肪',
  transFat: '饱和与反式脂肪',
  cholesterol: '胆固醇',
  protein: '蛋白质与膳食纤维',
  fiber: '蛋白质与膳食纤维',
  energy: '能量',
  sucrose: '配料与工艺',
}

const LIQUID_VALUE: Record<string, number> = {
  'solid_3_liquid_1.5': 1.5,
  'solid_0.75_liquid': 0.75,
  solid_10_liquid: 10,
  solid_6_liquid: 6,
  solid_3_liquid: 3,
}

function categoryOf(rule: ClaimRule): string {
  return rule.nutrient ? CATEGORY_OF[rule.nutrient] ?? '其他' : '配料与工艺'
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

function relatedMyths(rule: ClaimRule) {
  const aliases = rule.aliases.map(normalizeClaimText)
  return myths.filter((m) => {
    const p = normalizeClaimText(m.phrase)
    return aliases.some((a) => a && (p.includes(a) || a.includes(p)))
  })
}

/**
 * 声称词典 `/claims`（09 §2.25）
 * 搜索 + 常见声称标签 + 按类别看；每条规则给出条件、附加条件、别名、正反例、条款。
 */
export default function ClaimsPage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const [q, setQ] = useState(qParam)
  const { applied, busy } = usePending(q)
  const [cat, setCat] = useState('全部')
  const { copied, copy } = useCopy()

  useEffect(() => {
    setQ(qParam)
  }, [qParam])

  const categories = useMemo(() => ['全部', ...Array.from(new Set(claims.map(categoryOf)))], [])

  const list = useMemo(() => {
    const key = applied.trim().toLowerCase()
    return claims.filter((r) => {
      if (cat !== '全部' && categoryOf(r) !== cat) return false
      if (!key) return true
      const hay = [r.label, r.id, ...r.aliases, r.note, conditionText(r), categoryOf(r)].join(' ').toLowerCase()
      return hay.includes(key)
    })
  }, [applied, cat])

  const clauseCount = useMemo(() => {
    const set = new Set<string>()
    for (const r of claims) for (const s of r.standards) set.add(`${s.code}|${s.clause}`)
    return set.size
  }, [])

  const near = useMemo(() => {
    const key = applied.trim()
    if (!key) return []
    const chars = Array.from(new Set(key.split('')))
    return claims
      .map((r) => ({ r, score: chars.filter((c) => r.label.includes(c) || r.aliases.some((a) => a.includes(c))).length }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.r)
  }, [applied])

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="声称词典" title="包装上这句话，条件是什么" lead={`${claims.length} 条规则，每条都写清条件、依据条款、正例与反例。缺数据时一律写“证据不足”，不补 0。`} />

      <Card tape="left" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="checklist" size={40} />
              <span className="u1-hero__title">搜一句包装上的话</span>
            </div>
            <p className="u1-hero__text">可以搜“无糖”“低钠”“0 蔗糖”“高蛋白”，也可以搜同义写法，比如“少盐”“零卡”。</p>
            <SearchBar value={q} onChange={setQ} placeholder="搜声称或同义语" ariaLabel="搜索声称规则" />
            <div className="u1-chiprow">
              <span className="tiny">常见声称：</span>
              {QUICK.map((k) => (
                <button key={k} type="button" className="u1-index__chip" aria-pressed={applied.trim() === k} onClick={() => setQ(applied.trim() === k ? '' : k)}>
                  {k}
                </button>
              ))}
            </div>
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="think" text="我只解释条件，不替你判断哪件商品更好。" />
          </div>
        </div>

        <div className="u1-stats">
          <div className="u1-stat">
            <div className="u1-stat__num">{claims.length}</div>
            <div className="u1-stat__label">条规则</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{categories.length - 1}</div>
            <div className="u1-stat__label">个类别</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{clauseCount}</div>
            <div className="u1-stat__label">处条款引用</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num num">{claimsUpdatedAt}</div>
            <div className="u1-stat__label">阈值核对日期</div>
          </div>
        </div>

        <Notice tone="sand">
          {hasDraftRules ? '规则核对中。' : '规则已按标准原文核对。'}
          {RULE_STATUS_NOTE}
        </Notice>
      </Card>

      <Section title="按类别看" sub={`共 ${list.length} 条${cat === '全部' && !applied.trim() ? '' : '（已筛选）'}`}>
        <Filters value={cat} options={categories.map((c) => ({ value: c, label: c }))} onChange={setCat} ariaLabel="按类别筛选声称" />

        {busy ? (
          <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        ) : list.length ? (
          <div className="stack u1-gap-top">
            {list.map((rule) => {
              const cites = dedupeCitations(rule.standards.map((s) => buildCitation(s.code, s.clause, s.sub)))
              const related = relatedMyths(rule)
              const alias = rule.aliases[0] ?? rule.label
              return (
                <article key={rule.id} className="card u1-rule">
                  <div className="row row--between">
                    <h3 className="card__title">{rule.label}</h3>
                    <span className="row" style={{ gap: 6 }}>
                      <span className="tag tag--plain">{rule.status === 'active' ? '已核对' : '待核验'}</span>
                      <span className="tag tag--stone num">{rule.id}</span>
                    </span>
                  </div>

                  <div className="u1-chiprow">
                    <span className="tag tag--moss">{categoryOf(rule)}</span>
                    {rule.aliases.map((a) => (
                      <span key={a} className="tag tag--plain">
                        {a}
                      </span>
                    ))}
                  </div>

                  <div className="u1-rule__cond">
                    条件：<b>{conditionText(rule)}</b>
                    {rule.condition ? <span className="tiny">（种子字段：{rule.condition.unit}）</span> : null}
                  </div>

                  {rule.extraConditions.length ? (
                    <div className="stack stack--sm">
                      <span className="tiny">附加条件：</span>
                      <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
                        {rule.extraConditions.map((x) => (
                          <li key={x} className="muted">
                            {x}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="u1-eval">
                    <StateBadge outcome={rule.missingDataOutcome} size={26} />
                    <span>
                      缺数据时：<strong>{OUTCOME_LABEL[rule.missingDataOutcome]}</strong>
                    </span>
                  </div>

                  {rule.evaluations?.length ? (
                    <div className="stack stack--sm">
                      <span className="tiny">两个标准版本的判定口径：</span>
                      {rule.evaluations.map((e) => (
                        <div key={`${e.standardVersion}-${e.outcome}`} className="u1-eval">
                          <StateBadge outcome={e.outcome} size={26} />
                          <span className="u1-eval__ver">{e.standardVersion}</span>
                          <span>
                            <strong>{OUTCOME_LABEL[e.outcome]}</strong> · {e.reason}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {rule.examples ? (
                    <div className="u1-ex">
                      <div className="u1-ex__item u1-ex__item--yes">
                        <span className="u1-ex__k">
                          正例 <SourceBadge kind="demo" />
                        </span>
                        {rule.examples.positive}
                      </div>
                      <div className="u1-ex__item u1-ex__item--no">
                        <span className="u1-ex__k">
                          反例 <SourceBadge kind="demo" />
                        </span>
                        {rule.examples.negative}
                      </div>
                    </div>
                  ) : null}

                  {related.length ? (
                    <div className="stack stack--sm">
                      <span className="tiny">常见误读（来自话术拆解）：</span>
                      <div className="u1-chiprow">
                        {related.map((m) => (
                          <Link key={m.id} to={`/myths?q=${encodeURIComponent(m.phrase)}`} className="tag tag--ochre">
                            {m.phrase}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {rule.note ? <p className="muted">{rule.note}</p> : null}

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

                  <div className="btn-row">
                    <Link className="btn btn--soft btn--sm" to={`/products?q=${encodeURIComponent(alias)}`}>
                      用这个声称查商品
                      <Icon name="arrow-right" size={16} />
                    </Link>
                    <Link className="btn btn--ghost btn--sm" to={`/myths?q=${encodeURIComponent(alias)}`}>
                      看话术拆解
                    </Link>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => copy(`${rule.label}：${conditionText(rule)}；依据 ${rule.standards.map((s) => `${s.code} ${s.clause}`).join('、') || '无可引用条款'}`)}
                    >
                      <Icon name="copy" size={16} />
                      {copied ? '已复制' : '复制条件'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <Card className="u1-gap-top">
            <EmptyState
              art="card"
              title="这句话不在已收录规则内"
              text={`规则库里没有匹配「${applied.trim() || cat}」的条目。未收录的表述一律不判对错，证据不足。`}
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setCat('全部')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--primary btn--sm" to="/contribute">
                    提交补充
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/standards">
                    看标准条款库
                  </Link>
                </>
              }
            />
            {near.length ? (
              <div className="stack stack--sm u1-gap-top">
                <p className="tiny">相近声称：</p>
                <div className="u1-chiprow">
                  {near.map((r) => (
                    <button key={r.id} type="button" className="u1-index__chip" onClick={() => setQ(r.aliases[0] ?? r.label)}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        )}
      </Section>

      <Section title="怎么用这一页" sub="词典只给条件，不给结论">
        <Card className="card--flat stack stack--sm">
          <p className="muted">每条规则都写明：条件、附加条件、缺数据时的结论、依据条款。判定由规则引擎在核验结果页完成，这里只解释条件本身。</p>
          <p className="tiny">正例与反例为合成示例，用来说明条件怎么用。</p>
          <p className="tiny">现行标准（2011 版）与 2025 版分开展示；2025 版 2027-03-16 起实施。</p>
          <Disclaimer kind="user" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/standards">
          标准条款库
        </Link>
        <Link className="btn btn--ghost" to="/myths">
          话术拆解
        </Link>
        <Link className="btn btn--ghost" to="/products">
          去档案库
        </Link>
      </div>
    </div>
  )
}
