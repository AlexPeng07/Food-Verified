import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, SourceBadge, useCopy } from '../../components/ui'
import { OFFICIAL_CHANNELS, claims, clauses, standardByCode, standards, standardsUpdatedAt, topics } from '../../lib/seed'

const TOPIC_LABEL: Record<string, string> = {
  claims: '声称',
  ingredient_order: '配料',
  allergen: '致敏',
  digital_label: '数字标签',
  basis: '基准',
  mandatory_items: '强制标示',
  quantitative: '定量标示',
  synonym: '同义语',
  comparison: '比较声称',
  transfat: '反式脂肪',
  sucrose: '蔗糖',
  prohibited_wording: '禁用表述',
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

/**
 * 标准条款库 `/standards`（09 §2.26）
 * 标准列表 → 条款列表 → 条款详情（原文、生效日、来源、官方检索渠道、复核日期）；可按主题筛选、可复制引用格式。
 */
export default function StandardsPage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const stdParam = params.get('std') ?? '全部'
  const topicParam = params.get('topic') ?? '全部'
  const [q, setQ] = useState(qParam)
  const { applied, busy } = usePending(q)
  const [std, setStd] = useState(stdParam)
  const [topic, setTopic] = useState(topicParam)
  const [status, setStatus] = useState('全部')
  const { copied, copy } = useCopy()

  useEffect(() => {
    setQ(qParam)
    setStd(stdParam)
    setTopic(topicParam)
  }, [qParam, stdParam, topicParam])

  const withClauses = useMemo(() => standards.filter((s) => clauses.some((c) => c.standard === s.code)), [])
  const withoutClauses = useMemo(() => standards.filter((s) => !clauses.some((c) => c.standard === s.code)), [])
  const topicKeys = useMemo(() => Array.from(new Set(clauses.flatMap((c) => c.topics))), [])

  const list = useMemo(() => {
    const key = applied.trim().toLowerCase()
    return clauses.filter((c) => {
      const s = standardByCode.get(c.standard)
      if (std !== '全部' && c.standard !== std) return false
      if (topic !== '全部' && !c.topics.includes(topic)) return false
      if (status === '现行' && s?.status !== 'current') return false
      if (status === '未实施' && s?.status !== 'published_not_effective') return false
      if (!key) return true
      return `${c.standard} ${s?.name ?? ''} ${c.clause} ${c.text}`.toLowerCase().includes(key)
    })
  }, [applied, std, topic, status])

  const currentCount = clauses.filter((c) => standardByCode.get(c.standard)?.status === 'current').length

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="标准条款库" title="条款原文与生效日期" lead="每条结论都能在这里找到依据：标准号、条款、原文摘录、实施日期与官方检索渠道。" />

      <Card tape="right" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="qbook" size={40} />
              <span className="u1-hero__title">先选标准，再看条款</span>
            </div>
            <p className="u1-hero__text">可以按标准、主题、状态筛选，也可以直接搜条款里的字眼，比如“递减顺序”“反式脂肪”。</p>
            <SearchBar value={q} onChange={setQ} placeholder="搜条款号或原文里的字眼" ariaLabel="搜索条款" />
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="write" text="我只摘录能查到的原文，没入库的条款不会替你编。" />
          </div>
        </div>

        <div className="u1-stats">
          <div className="u1-stat">
            <div className="u1-stat__num">{standards.length}</div>
            <div className="u1-stat__label">部标准信息</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{clauses.length}</div>
            <div className="u1-stat__label">条条款摘录</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{currentCount}</div>
            <div className="u1-stat__label">条来自现行标准</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num num">{standardsUpdatedAt}</div>
            <div className="u1-stat__label">复核日期</div>
          </div>
        </div>

        <Notice tone="sand">2025 版两份标准 2027-03-16 实施，页面只作改版预览，不用于判定今天的产品。</Notice>
      </Card>

      <Section title="标准列表" sub={`${withClauses.length} 部有条款摘录 · 点标准可只看它的条款`}>
        <div className="grid grid--2">
          {withClauses.map((s) => {
            const n = clauses.filter((c) => c.standard === s.code).length
            const active = std === s.code
            return (
              <button
                key={s.code}
                type="button"
                className="u1-word"
                aria-pressed={active}
                onClick={() => setStd(active ? '全部' : s.code)}
                style={active ? { borderColor: 'var(--moss)', background: 'var(--moss-soft)' } : undefined}
              >
                <span className="row row--between" style={{ gap: 8 }}>
                  <span className="cite__code">{s.code}</span>
                  <span className={`tag ${s.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{s.status === 'current' ? '现行' : `${s.effective} 实施`}</span>
                </span>
                <span className="u1-word__name" style={{ fontSize: 'var(--fs-body)' }}>
                  {s.name}
                </span>
                <span className="u1-word__alias">
                  发布 {s.published} · 实施 {s.effective} · 来源 {s.source}
                </span>
                <span className="u1-word__foot">
                  <span className="tag tag--plain num">{n} 条条款</span>
                  {s.localFile ? <span className="tiny">本地存档：{s.localFile.split('/').pop()}</span> : <span className="tiny">无本地存档</span>}
                  <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                    {active ? '取消筛选' : '只看这一部'}
                    <Icon name="chevron-right" size={16} />
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        {withoutClauses.length ? (
          <details className="u1-details u1-gap-top">
            <summary>
              <Icon name="info" size={16} />
              另外 {withoutClauses.length} 部标准已收录信息，条款原文未摘录
            </summary>
            <div className="u1-details__body stack stack--sm">
              {withoutClauses.map((s) => (
                <div key={s.code} className="card card--flat stack stack--sm" style={{ padding: 12 }}>
                  <div className="row row--between">
                    <strong className="cite__code">{s.code}</strong>
                    <span className={`tag ${s.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{s.status === 'current' ? '现行' : `${s.effective} 实施`}</span>
                  </div>
                  <p className="muted">{s.name}</p>
                  <p className="tiny">
                    发布 {s.published} · 实施 {s.effective} · 来源 {s.source}
                  </p>
                  <p className="tiny">
                    这部标准暂未收录条款摘录，可直接查阅原文：
                    <a href={OFFICIAL_CHANNELS[s.source] ?? OFFICIAL_CHANNELS['食品安全国家标准数据检索平台']} target="_blank" rel="noreferrer noopener">
                      官方检索渠道
                    </a>
                    查。
                  </p>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </Section>

      <Section title="条款列表" sub={`共 ${list.length} 条${std !== '全部' || topic !== '全部' || status !== '全部' || applied.trim() ? '（已筛选）' : ''}`}>
        <div className="stack stack--sm">
          <Filters value={status} options={[{ value: '全部', label: '全部状态' }, { value: '现行', label: '现行' }, { value: '未实施', label: '未实施' }]} onChange={setStatus} ariaLabel="按标准状态筛选" />
          <Filters
            value={topic}
            options={[{ value: '全部', label: '全部主题' }, ...topicKeys.map((k) => ({ value: k, label: TOPIC_LABEL[k] ?? k }))]}
            onChange={setTopic}
            ariaLabel="按主题筛选条款"
          />
          <Filters
            value={std}
            options={[{ value: '全部', label: '全部标准' }, ...withClauses.map((s) => ({ value: s.code, label: s.code }))]}
            onChange={setStd}
            ariaLabel="按标准筛选条款"
          />
        </div>

        {busy ? (
          <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        ) : list.length ? (
          <div className="stack u1-gap-top">
            {list.map((c) => {
              const s = standardByCode.get(c.standard)
              const notYet = s?.status === 'published_not_effective'
              const relTopics = topics.filter((t) => t.standards.includes(c.id))
              const relClaims = claims.filter((r) => r.standards.some((x) => x.code === c.standard && (x.clause === c.clause || c.clause.includes(x.clause) || x.clause.includes(c.clause))))
              const citeText = `${c.standard} ${c.clause}（${notYet ? `${c.effectiveFrom} 起实施` : '现行'}）`
              return (
                <article key={c.id} className="card u1-clause">
                  <div className="row row--between">
                    <span className="cite__code">
                      {c.standard} · {c.clause}
                    </span>
                    {notYet ? <span className="tag tag--stone">{c.effectiveFrom} 实施</span> : <span className="tag tag--moss">现行</span>}
                  </div>
                  <p className="u1-clause__text">{c.text}</p>
                  <div className="u1-chiprow">
                    {c.topics.map((t) => (
                      <button key={t} type="button" className="u1-index__chip" aria-pressed={topic === t} onClick={() => setTopic(topic === t ? '全部' : t)}>
                        {TOPIC_LABEL[t] ?? t}
                      </button>
                    ))}
                  </div>
                  <div className="u1-clause__foot">
                    <span>标准名称：{s?.name ?? '未收录'}</span>
                    <span>生效日：{c.effectiveFrom}</span>
                    <span>来源：{s?.source ?? '未收录'}</span>
                    <span>复核于 {standardsUpdatedAt}</span>
                    <a href={OFFICIAL_CHANNELS[s?.source ?? ''] ?? OFFICIAL_CHANNELS['食品安全国家标准数据检索平台']} target="_blank" rel="noreferrer noopener">
                      官方检索渠道
                    </a>
                    {s?.localFile ? <span>本地存档：{s.localFile.split('/').pop()}</span> : null}
                  </div>
                  {relTopics.length || relClaims.length ? (
                    <div className="u1-chiprow">
                      <span className="tiny">相关：</span>
                      {relTopics.map((t) => (
                        <Link key={t.id} to={`/topics/${t.id}`} className="tag tag--plain">
                          专题 · {t.title}
                        </Link>
                      ))}
                      {relClaims.map((r) => (
                        <Link key={r.id} to={`/claims?q=${encodeURIComponent(r.aliases[0] ?? r.label)}`} className="tag tag--plain">
                          声称 · {r.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                  <div className="btn-row">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => copy(citeText)}>
                      <Icon name="copy" size={16} />
                      {copied ? '已复制' : '复制引用格式'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <Card className="u1-gap-top">
            <EmptyState
              art="board"
              title="没有匹配的条款"
              text="换个标准、主题或关键词试试。库里只有摘录过的条款，没入库的不会显示。"
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setStd('全部')
                      setTopic('全部')
                      setStatus('全部')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--ghost btn--sm" to="/claims">
                    去声称词典
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="引用与边界">
        <Card className="card--flat stack stack--sm">
          <p className="tiny">
            条款为原文摘录，核对日期 {standardsUpdatedAt} <SourceBadge kind="ref" />
          </p>
          <p className="tiny">只给官方检索渠道首页，不伪造条款深链；本地存档文件仅作复核用。</p>
          <p className="tiny">未实施的标准只作改版预览，页面不会用它判定今天的产品。</p>
          <Disclaimer kind="user" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/claims">
          声称词典
        </Link>
        <Link className="btn btn--ghost" to="/about">
          关于与免责
        </Link>
      </div>
    </div>
  )
}
