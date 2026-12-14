import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { Card, Disclaimer, Filters, PageHead, SearchBar, Section } from '../../components/ui'
import { claimById, clauses, topics } from '../../lib/seed'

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

function tagsOf(t: (typeof topics)[number]): string[] {
  const tags: string[] = []
  if (t.standards.some((s) => s.startsWith('GB28050'))) tags.push('营养标签')
  if (t.standards.some((s) => s.startsWith('GB7718'))) tags.push('预包装标签')
  if (t.standards.some((s) => s.startsWith('DIGITAL'))) tags.push('数字标签')
  if (t.relatedClaims.length) tags.push('含量声称')
  return tags
}

/**
 * 专题索引 `/topics`
 * 搜索 + 标签筛选 + 卡片列表；每个专题都挂标准条款与相关声称。
 */
export default function TopicsPage() {
  const [q, setQ] = useState('')
  const { applied, busy } = usePending(q)
  const [tag, setTag] = useState('全部')

  const allTags = useMemo(() => ['全部', ...Array.from(new Set(topics.flatMap(tagsOf)))], [])

  const list = useMemo(() => {
    const key = applied.trim().toLowerCase()
    return topics.filter((t) => {
      if (tag !== '全部' && !tagsOf(t).includes(tag)) return false
      if (!key) return true
      return `${t.title} ${t.summary} ${t.body}`.toLowerCase().includes(key)
    })
  }, [applied, tag])

  const lead = list[0]
  const rest = list.slice(1)
  const clauseTotal = useMemo(() => new Set(topics.flatMap((t) => t.standards)).size, [])

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="科普专题" title="先弄懂术语，再看数值" lead={`${topics.length} 个专题，每个都挂标准条款与相关声称。专题只解释规则怎么读，不给健康建议。`} />

      <Card tape="left" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="booklet" size={40} />
              <span className="u1-hero__title">搜一个想弄懂的问题</span>
            </div>
            <p className="u1-hero__text">比如“0 蔗糖”“NRV”“反式脂肪”“配料表排序”。点进专题可以看到条款出处和一件示例包装。</p>
            <SearchBar value={q} onChange={setQ} placeholder="搜专题标题或正文" ariaLabel="搜索专题" />
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="tea" text="专题是给读标签用的说明书，不是健康指南。" />
          </div>
        </div>

        <div className="u1-stats">
          <div className="u1-stat">
            <div className="u1-stat__num">{topics.length}</div>
            <div className="u1-stat__label">个专题</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{clauseTotal}</div>
            <div className="u1-stat__label">条条款出处</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{topics.filter((t) => t.relatedClaims.length > 0).length}</div>
            <div className="u1-stat__label">个关联含量声称</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{clauses.length}</div>
            <div className="u1-stat__label">条条款摘录在库</div>
          </div>
        </div>
      </Card>

      <Section title="专题列表" sub={`共 ${list.length} 个${tag === '全部' && !applied.trim() ? '' : '（已筛选）'}`}>
        <Filters value={tag} options={allTags.map((t) => ({ value: t, label: t }))} onChange={setTag} ariaLabel="按标签筛选专题" />

        {busy ? (
          <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        ) : lead ? (
          <div className="stack u1-gap-top">
            <Link to={`/topics/${lead.id}`} className="u1-topic u1-topic--lead">
              <div className="row" style={{ gap: 8 }}>
                <span className="tag tag--moss">先看这一篇</span>
                {tagsOf(lead).map((t) => (
                  <span key={t} className="tag tag--plain">
                    {t}
                  </span>
                ))}
              </div>
              <span className="u1-topic__title">{lead.title}</span>
              <span className="u1-topic__sum">{lead.summary}</span>
              <span className="u1-topic__foot">
                <span className="num">{lead.standards.length} 条条款</span>
                {lead.relatedClaims.length ? <span>· {lead.relatedClaims.length} 条相关声称</span> : null}
                <span className="row" style={{ gap: 4, marginLeft: 'auto', color: 'var(--moss)' }}>
                  读专题
                  <Icon name="arrow-right" size={16} />
                </span>
              </span>
            </Link>

            <div className="grid grid--2">
              {rest.map((t) => (
                <Link key={t.id} to={`/topics/${t.id}`} className="u1-topic">
                  <div className="row" style={{ gap: 6 }}>
                    {tagsOf(t).map((x) => (
                      <span key={x} className="tag tag--plain">
                        {x}
                      </span>
                    ))}
                  </div>
                  <span className="u1-topic__title">{t.title}</span>
                  <span className="u1-topic__sum">{t.summary}</span>
                  <span className="u1-topic__foot">
                    <span className="num">{t.standards.length} 条条款</span>
                    {t.relatedClaims.length ? (
                      <span>
                        · 声称：{t.relatedClaims.map((c) => claimById.get(c)?.label ?? c).join('、')}
                      </span>
                    ) : null}
                    <span className="row" style={{ gap: 4, marginLeft: 'auto', color: 'var(--moss)' }}>
                      读专题
                      <Icon name="chevron-right" size={16} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <Card className="u1-gap-top">
            <EmptyState
              art="frame"
              title="没有匹配的专题"
              text={`专题库里没有匹配「${applied.trim() || tag}」的内容。换个关键词，或者去词典里查这个词。`}
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setTag('全部')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--primary btn--sm" to={`/translate?text=${encodeURIComponent(applied.trim() || tag)}`}>
                    去标签翻译
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/claims">
                    去声称词典
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="专题之外" sub="词典、条款与话术都互相跳转">
        <div className="btn-row">
          <Link className="btn btn--soft" to="/claims">
            声称词典
          </Link>
          <Link className="btn btn--ghost" to="/standards">
            标准条款库
          </Link>
          <Link className="btn btn--ghost" to="/myths">
            话术拆解
          </Link>
          <Link className="btn btn--ghost" to="/ingredients">
            成分词典
          </Link>
        </div>
        <Card className="card--flat stack stack--sm u1-gap-top">
          <p className="tiny">专题内容整理自标准条文，示例包装为合成数据，非真实商品。</p>
          <Disclaimer kind="user" />
        </Card>
      </Section>
    </div>
  )
}
