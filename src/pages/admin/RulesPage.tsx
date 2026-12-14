import { useMemo, useState } from 'react'
import '../../styles/admin.css'
import { Icon, StateBadge } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { ClauseCite } from '../../components/domain'
import { buildCitation, NUTRIENT_LABEL } from '../../lib/engine'
import { Card, Disclaimer, Filters, PageHead, SearchBar, Section } from '../../components/ui'
import { activeClaimCount, claims, claimsUpdatedAt, draftClaimCount, standards } from '../../lib/seed'
import type { ClaimRule } from '../../lib/types'

function conditionText(rule: ClaimRule): string {
  const c = rule.condition
  if (!c) return '无数值条件'
  const unit = c.unit.split('/')[0]
  return `${c.op}${c.value} ${unit}（${c.basis}）`
}

/**
 * 规则库 /admin/rules —— 19 条声称规则，按标准原文核对状态（active / draft）展示
 */
export default function RulesPage() {
  const [q, setQ] = useState('')
  const [nutrient, setNutrient] = useState('全部')
  const [open, setOpen] = useState<string | null>(null)

  const nutrients = useMemo(() => ['全部', ...Array.from(new Set(claims.map((c) => c.nutrient ?? '配料/工艺')))], [])

  const list = useMemo(
    () =>
      claims.filter((c) => {
        if (nutrient !== '全部' && (c.nutrient ?? '配料/工艺') !== nutrient) return false
        if (!q.trim()) return true
        return `${c.id}${c.label}${c.aliases.join('')}`.includes(q.trim())
      }),
    [q, nutrient],
  )

  const activeRules = activeClaimCount
  const draftRules = draftClaimCount
  const withoutCurrent = claims.filter((c) => !c.standards.some((s) => s.code.endsWith('2011')))
  const withoutNext = claims.filter((c) => !c.standards.some((s) => s.code.endsWith('2025')))

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="规则库"
        title={`${claims.length} 条声称规则`}
        lead={
          draftRules
            ? `每条规则写清阈值、基准、附加条件与条款出处。当前 ${activeRules} 条已按标准原文核对（active），${draftRules} 条仍待核验（draft）；只有 active 规则才允许用于对外结论。`
            : `每条规则写清阈值、基准、附加条件与条款出处。${activeRules} 条规则均已逐条对照标准原文核对（active），对外结论附规则版本与核对日期，仅供参考。`
        }
        right={
          <span className={`ad-badge ${draftRules === 0 ? 'ad-badge--active' : 'ad-badge--draft'}`}>
            active {activeRules} / {claims.length}
          </span>
        }
      />

      <div className="ad-stats">
        <div className="ad-stat">
          <span className="ad-stat__k">规则总数</span>
          <span className="ad-stat__v">{claims.length}</span>
          <span className="ad-stat__n">
            {draftRules === 0 ? `全部 active` : `${activeRules} active / ${draftRules} draft`}
          </span>
        </div>
        <div className="ad-stat ad-stat--ochre">
          <span className="ad-stat__k">缺现行版条款</span>
          <span className="ad-stat__v">{withoutCurrent.length}</span>
          <span className="ad-stat__n">需补 2011 版引用</span>
        </div>
        <div className="ad-stat ad-stat--ochre">
          <span className="ad-stat__k">缺 2025 版条款</span>
          <span className="ad-stat__v">{withoutNext.length}</span>
          <span className="ad-stat__n">改版预览不完整</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat__k">核对日期</span>
          <span className="ad-stat__v" style={{ fontSize: 'var(--fs-body)' }}>
            {claimsUpdatedAt}
          </span>
          <span className="ad-stat__n">阈值与原文逐条核对</span>
        </div>
      </div>

      <Card className="card--sunken">
        <div className="row" style={{ gap: 14 }}>
          <Mascot pose="magnifier" size={84} />
          <p className="muted" style={{ flex: 1 }}>
            阈值来自 GB 28050 附录 C 与 GB 7718 4.1.4 / 4.4.2。改规则必须先改标准引用，再改阈值；改完要重跑边界测试，确认 0.49 / 0.50 / 0.51 这类临界值行为没变。
          </p>
        </div>
      </Card>

      <div className="stack stack--sm">
        <SearchBar value={q} onChange={setQ} placeholder="搜规则 id、名称或写法" ariaLabel="搜索规则" />
        <Filters value={nutrient} options={nutrients.map((n) => ({ value: n, label: NUTRIENT_LABEL[n] ?? n }))} onChange={setNutrient} ariaLabel="按营养素筛选" />
      </div>

      <Section title={`${list.length} 条`} sub="点开看完整字段">
        {list.length ? (
          <div className="stack stack--sm">
            {list.map((c) => {
              const isOpen = open === c.id
              const active = c.status === 'active'
              return (
                <div key={c.id} className="card" style={{ padding: 0 }}>
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : c.id)}
                    aria-expanded={isOpen}
                    style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, padding: '14px 16px' }}
                  >
                    <span className="row row--between">
                      <span className="row" style={{ gap: 8 }}>
                        <span className="ad-code">{c.id}</span>
                        <span className={`ad-badge ${active ? 'ad-badge--active' : 'ad-badge--draft'}`}>{active ? 'active' : 'draft'}</span>
                      </span>
                      <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={18} />
                    </span>
                    <span style={{ display: 'block', marginTop: 4 }} className="card__title">
                      {c.label}
                    </span>
                    <span className="ad-note" style={{ display: 'block' }}>
                      {conditionText(c)} · {c.aliases.slice(0, 3).join(' / ')}
                      {c.aliases.length > 3 ? ` 等 ${c.aliases.length} 种写法` : ''}
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="stack stack--sm" style={{ padding: '0 16px 16px', borderTop: '1px dashed var(--rule-strong)', paddingTop: 14 }}>
                      <div className="ad-row">
                        <span className="ad-row__k">核对状态</span>
                        <span className="ad-row__v">
                          {active ? `active · 已按标准原文核对（${c.reviewedAt ?? claimsUpdatedAt}）` : 'draft · 待核验'}
                        </span>
                      </div>
                      <div className="ad-row">
                        <span className="ad-row__k">营养素</span>
                        <span className="ad-row__v">{c.nutrient ? NUTRIENT_LABEL[c.nutrient] ?? c.nutrient : '配料 / 工艺'}</span>
                      </div>
                      <div className="ad-row">
                        <span className="ad-row__k">数值条件</span>
                        <span className="ad-row__v">{conditionText(c)}</span>
                      </div>
                      <div className="ad-row">
                        <span className="ad-row__k">附加条件</span>
                        <span className="ad-row__v">{c.extraConditions.length ? c.extraConditions.join('；') : '无'}</span>
                      </div>
                      <div className="ad-row">
                        <span className="ad-row__k">缺数据时</span>
                        <span className="ad-row__v row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                          <StateBadge outcome={c.missingDataOutcome} size={20} />
                          {c.missingDataOutcome === 'insufficient_evidence' ? '证据不足' : '需核对其他条件'}
                        </span>
                      </div>
                      <div className="ad-row">
                        <span className="ad-row__k">全部写法</span>
                        <span className="ad-row__v">{c.aliases.join('、')}</span>
                      </div>
                      {c.examples ? (
                        <div className="ad-row">
                          <span className="ad-row__k">正反例</span>
                          <span className="ad-row__v">
                            可以：{c.examples.positive}
                            <br />
                            不建议：{c.examples.negative}
                          </span>
                        </div>
                      ) : null}
                      {c.note ? <p className="ad-note">{c.note}</p> : null}
                      <div className="stack stack--sm">
                        {c.standards.length ? (
                          c.standards.map((s) => <ClauseCite key={`${s.code}-${s.clause}`} cite={buildCitation(s.code, s.clause, s.sub)} />)
                        ) : (
                          <p className="ad-note">无对应标准条款：确认不属于 GB 28050 含量声称体系，固定输出“证据不足”。</p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : (
          <Card>
            <EmptyState art="board" title="没有匹配的规则" text="换个关键词，或清空筛选。" />
          </Card>
        )}
      </Section>

      <Section title="版本与状态说明" sub="规则核对状态">
        <Card className="stack stack--sm">
          <p className="muted">
            {draftRules === 0
              ? `${claims.length} 条规则已逐条对照 data/standards/ 原文核对并标为 active（核对日期 ${claimsUpdatedAt}）。其中“非油炸”确认不属于 GB 28050 含量声称体系，固定输出“证据不足”；涉及商品时只比对标签标示值与标准条件，不称为检测结果。`
              : `当前仍有 ${draftRules} 条 draft 规则待核验，相关结论附「规则待核验，仅供参考」；其余 ${activeRules} 条已按标准原文核对为 active。`}
          </p>
          <div className="ad-row">
            <span className="ad-row__k">标准库版本</span>
            <span className="ad-row__v">{standards.map((s) => s.code).join(' · ')}</span>
          </div>
          <div className="ad-row">
            <span className="ad-row__k">已核对规则</span>
            <span className="ad-row__v">
              active {activeRules} / draft {draftRules}
            </span>
          </div>
          <div className="ad-row">
            <span className="ad-row__k">缺现行版引用的规则</span>
            <span className="ad-row__v">{withoutCurrent.length ? withoutCurrent.map((c) => c.id).join('、') : '无'}</span>
          </div>
          <div className="ad-row">
            <span className="ad-row__k">缺 2025 版引用的规则</span>
            <span className="ad-row__v">{withoutNext.length ? withoutNext.map((c) => c.id).join('、') : '无'}</span>
          </div>
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <p className="ad-note">规则库只读。这里不提供“保存到种子”的按钮，改规则需要改代码并重跑测试。</p>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
