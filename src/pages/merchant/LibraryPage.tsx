import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Icon, StateBadge } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Filters, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import {
  additives,
  allergenClasses,
  claims,
  clauses,
  displayableAdditives,
  ingredients,
  standards,
} from '../../lib/seed'

type Tab = 'ingredient' | 'additive' | 'claim' | 'clause'

const TABS: { id: Tab; label: string; count: number }[] = [
  { id: 'ingredient', label: '配料词条', count: ingredients.length },
  { id: 'additive', label: '食品添加剂', count: displayableAdditives.length },
  { id: 'claim', label: '声称规则', count: claims.length },
  { id: 'clause', label: '标准条款', count: clauses.length },
]

/**
 * 档案库 /merchant/library —— 常用配料、添加剂、声称、条款的检索库
 */
export default function LibraryPage() {
  const [tab, setTab] = useState<Tab>('claim')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('全部')

  const ingredientCats = useMemo(() => ['全部', ...Array.from(new Set(ingredients.map((i) => i.category)))], [])

  const key = q.trim()

  const ingList = useMemo(
    () =>
      ingredients.filter((i) => {
        if (cat !== '全部' && i.category !== cat) return false
        if (!key) return true
        return `${i.name}${i.aliases.join('')}${i.summary}`.includes(key)
      }),
    [key, cat],
  )

  const addList = useMemo(
    () =>
      displayableAdditives.filter((a) => {
        if (!key) return true
        return `${a.name}${a.nameEn}${a.cns}${a.functions.join('')}`.toLowerCase().includes(key.toLowerCase())
      }),
    [key],
  )

  const claimList = useMemo(
    () =>
      claims.filter((c) => {
        if (!key) return true
        return `${c.label}${c.aliases.join('')}${c.note}`.includes(key)
      }),
    [key],
  )

  const clauseList = useMemo(
    () =>
      clauses.filter((c) => {
        if (!key) return true
        return `${c.standard}${c.clause}${c.text}`.includes(key)
      }),
    [key],
  )

  const totalHidden = additives.filter((a) => !a.displayable).length

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="档案库"
        title="商家常用词条"
        lead="查配料怎么解释、添加剂属于哪一类、声称的条件是什么、条款原文怎么写。全部只读。"
      />

      <Card className="card--sunken">
        <div className="m-split m-split--even">
          <div className="stack stack--sm">
            <p className="muted">
              写文案前先在这里查一遍：写在包装上的每个词，最好都能在这一库里找到对应的解释或条件。
            </p>
            <div className="u1-chiprow">
              <span className="tag tag--moss">{ingredients.length} 条配料</span>
              <span className="tag tag--plain">{displayableAdditives.length} 条添加剂</span>
              <span className="tag tag--plain">{claims.length} 条声称</span>
              <span className="tag tag--plain">{clauses.length} 条条款</span>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="magnifier" size={96} />
          </div>
        </div>
      </Card>

      <div className="stack stack--sm">
        <div className="tabs" role="tablist" aria-label="检索库分类">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" className="tabs__item" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
              <span className="tiny" style={{ marginLeft: 4 }}>
                {t.count}
              </span>
            </button>
          ))}
        </div>
        <SearchBar value={q} onChange={setQ} placeholder={tab === 'claim' ? '搜「低钠」「0 蔗糖」' : '搜名称、编号或关键词'} ariaLabel="检索档案库" />
        {tab === 'ingredient' ? <Filters value={cat} options={ingredientCats.map((c) => ({ value: c, label: c }))} onChange={setCat} ariaLabel="配料类别" /> : null}
      </div>

      {tab === 'ingredient' ? (
        <Section title={`${ingList.length} 条配料`} sub="只解释词义与致敏映射，不作评价">
          {ingList.length ? (
            <div className="grid grid--2">
              {ingList.slice(0, 60).map((i) => (
                <div key={i.id} className="m-hit stack stack--sm">
                  <div className="row row--between">
                    <span className="m-hit__title">{i.name}</span>
                    <span className="tag tag--plain">{i.category}</span>
                  </div>
                  <p className="muted m-break">{i.summary}</p>
                  {i.aliases.length ? <p className="m-hit__meta">又名：{i.aliases.join('、')}</p> : null}
                  {i.allergens.length ? (
                    <p className="m-hit__meta">
                      致敏：{i.allergens.map((a) => allergenClasses.find((c) => c.id === a)?.name ?? a).join('、')}
                    </p>
                  ) : null}
                  {i.allergenNote ? <p className="m-hit__meta">{i.allergenNote}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState art="shelf" title="没有匹配的配料词条" text="换个关键词，或看一下别的分类。" />
            </Card>
          )}
          {ingList.length > 60 ? <p className="tiny">已显示前 60 条，用搜索缩小范围。</p> : null}
        </Section>
      ) : null}

      {tab === 'additive' ? (
        <Section title={`${addList.length} 条添加剂`} sub="只写功能类别与编号，不判使用范围与用量">
          {addList.length ? (
            <div className="grid grid--2">
              {addList.map((a) => (
                <div key={a.id} className="m-hit stack stack--sm">
                  <div className="row row--between">
                    <span className="m-hit__title">{a.name}</span>
                    <span className={`tag ${a.needsReview ? 'tag--stone' : 'tag--moss'}`}>{a.needsReview ? '待复核' : '已收录'}</span>
                  </div>
                  <p className="m-hit__meta">
                    CNS {a.cns}
                    {a.ins ? ` · INS ${a.ins}` : ''}
                    {a.nameEn ? ` · ${a.nameEn}` : ''}
                  </p>
                  <div className="u1-chiprow">
                    {a.functions.map((f) => (
                      <span key={f} className="tag tag--plain">
                        {f}
                      </span>
                    ))}
                  </div>
                  <p className="m-hit__meta">GB 2760 第 {a.page} 页 · 使用范围与最大使用量请按食品类别自查</p>
                </div>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState art="shelf" title="没有匹配的添加剂" text="可以搜功能类别，如「防腐剂」「增稠剂」。" />
            </Card>
          )}
          <p className="tiny">另有 {totalHidden} 条词条状态为待复核，本页不展示，也不参与任何判定。</p>
        </Section>
      ) : null}

      {tab === 'claim' ? (
        <Section title={`${claimList.length} 条声称`} sub="点开看条件、附加条件与别名">
          {claimList.length ? (
            <div className="stack">
              {claimList.map((c) => (
                <details key={c.id} className="card" style={{ padding: 0 }}>
                  <summary style={{ padding: '14px 16px', cursor: 'pointer', listStyle: 'none' }}>
                    <span className="row row--between">
                      <span className="card__title">{c.label}</span>
                      <span className="row" style={{ gap: 6 }}>
                        <span className="tag tag--plain">{c.standards.map((s) => s.clause).join(' / ')}</span>
                        <Icon name="chevron-down" size={18} />
                      </span>
                    </span>
                    <span className="tiny" style={{ display: 'block', marginTop: 4 }}>
                      {c.condition
                        ? `${c.condition.op}${c.condition.value} ${c.condition.unit}（${c.condition.basis}）`
                        : '无数值条件：按措辞与配料判断'}
                    </span>
                  </summary>
                  <div className="stack stack--sm" style={{ padding: '0 16px 16px', borderTop: '1px dashed var(--rule-strong)', paddingTop: 14 }}>
                    <div className="m-rows">
                      <div className="m-rowline">
                        <span className="m-rowline__k">常见写法</span>
                        <span className="m-rowline__v">{c.aliases.join('、')}</span>
                      </div>
                      <div className="m-rowline">
                        <span className="m-rowline__k">条款</span>
                        <span className="m-rowline__v">{c.standards.map((s) => `${s.code} ${s.clause}${s.sub ? ` ${s.sub}` : ''}`).join('；')}</span>
                      </div>
                      {c.extraConditions.length ? (
                        <div className="m-rowline">
                          <span className="m-rowline__k">附加条件</span>
                          <span className="m-rowline__v">{c.extraConditions.join('；')}</span>
                        </div>
                      ) : null}
                      <div className="m-rowline">
                        <span className="m-rowline__k">缺数据时</span>
                        <span className="m-rowline__v">
                          <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                            <StateBadge outcome={c.missingDataOutcome} size={20} />
                            {c.missingDataOutcome === 'insufficient_evidence' ? '证据不足' : '需核对其他条件'}
                          </span>
                        </span>
                      </div>
                    </div>
                    {c.examples ? (
                      <div className="m-compare">
                        <div className="m-compare__box">
                          <div className="m-compare__k">可以这样写</div>
                          {c.examples.positive}
                        </div>
                        <div className="m-compare__box">
                          <div className="m-compare__k">不建议这样写</div>
                          {c.examples.negative}
                        </div>
                      </div>
                    ) : null}
                    <p className="tiny m-break">{c.note}</p>
                    <div className="row" style={{ gap: 8 }}>
                      <Link className="btn btn--ghost btn--sm" to="/merchant/label-studio">
                        去文案工坊改写
                      </Link>
                      <Link className="btn btn--ghost btn--sm" to="/merchant/nutrition-label">
                        算标示值
                      </Link>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState art="board" title="没有匹配的声称" text="试试「低钠」「高蛋白」「0 添加」。" />
            </Card>
          )}
        </Section>
      ) : null}

      {tab === 'clause' ? (
        <Section title={`${clauseList.length} 条条款`} sub="原文摘录，标注标准版本与生效日期">
          {clauseList.length ? (
            <div className="stack">
              {clauseList.map((c) => {
                const std = standards.find((s) => s.code === c.standard)
                return (
                  <Card key={c.id} className="card--flat stack stack--sm">
                    <div className="row row--between">
                      <strong className="cite__code">
                        {c.standard} · {c.clause}
                      </strong>
                      <span className={`tag ${std?.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>
                        {std?.status === 'current' ? '现行' : `${std?.effective ?? ''} 实施`}
                      </span>
                    </div>
                    <p className="cite__text m-break">{c.text}</p>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="tiny">{c.effectiveFrom} 起</span>
                      {c.topics.length ? <span className="tiny">主题：{c.topics.join('、')}</span> : null}
                      <SourceBadge kind="ref" label={std?.source ?? '官方来源'} />
                    </div>
                  </Card>
                )
              })}
            </div>
          ) : (
            <Card>
              <EmptyState art="frame" title="没有匹配的条款" text="搜「致敏」「声称」「营养成分表」试试。" />
            </Card>
          )}
        </Section>
      ) : null}

      <Card className="card--flat stack stack--sm">
        <p className="tiny">库里的内容是公开标准的摘录与词义解释，只读，不能在这里改。需要补充请联系我们。</p>
        <Link className="btn btn--ghost btn--sm" to="/merchant/feedback">
          提一个词条补充
        </Link>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
