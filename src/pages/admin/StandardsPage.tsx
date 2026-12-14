import { useMemo, useState } from 'react'
import '../../styles/admin.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Filters, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { OFFICIAL_CHANNELS, clauses, standards, standardsUpdatedAt } from '../../lib/seed'

/**
 * 标准库 /admin/standards —— 9 份标准的版本、生效日期与条款全文
 */
export default function AdminStandardsPage() {
  const [code, setCode] = useState('全部')
  const [q, setQ] = useState('')

  const list = useMemo(
    () =>
      clauses.filter((c) => {
        if (code !== '全部' && c.standard !== code) return false
        if (!q.trim()) return true
        return `${c.clause}${c.text}${c.topics.join('')}`.includes(q.trim())
      }),
    [code, q],
  )

  const byStandard = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of clauses) map.set(c.standard, (map.get(c.standard) ?? 0) + 1)
    return map
  }, [])

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="标准库"
        title="9 份标准与条款摘录"
        lead="只放公开标准文本的摘录与元信息。条款号、生效日期与来源都可回查；不提供标准全文下载以外的加工内容。"
        right={<span className="ad-badge ad-badge--active">核对于 {standardsUpdatedAt}</span>}
      />

      <div className="ad-stats">
        {standards.map((s) => (
          <div key={s.code} className={`ad-stat ${s.status === 'current' ? '' : 'ad-stat--ochre'}`}>
            <span className="ad-stat__k">{s.code}</span>
            <span className="ad-stat__v" style={{ fontSize: 'var(--fs-body)' }}>
              {s.status === 'current' ? '现行' : '未实施'}
            </span>
            <span className="ad-stat__n">
              {s.effective} 实施 · {byStandard.get(s.code) ?? 0} 条摘录
            </span>
          </div>
        ))}
      </div>

      <Card className="card--sunken">
        <div className="row" style={{ gap: 14 }}>
          <Mascot pose="tea" size={84} />
          <div className="stack stack--sm" style={{ flex: 1 }}>
            <p className="muted">
              两个 2025 版已发布未实施（2027-03-16 起）。判定默认按现行 2011 版，2025 版只做改版预览，所以每条结论都分两个视角给出。
            </p>
            <div className="row" style={{ gap: 8 }}>
              {Object.entries(OFFICIAL_CHANNELS).map(([name, url]) => (
                <a key={name} className="tag tag--plain" href={url} target="_blank" rel="noreferrer noopener">
                  {name}
                </a>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <Section title="标准元信息" sub="发布、实施、本地存档与来源">
        <div className="ad-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>标准号</th>
                <th>名称</th>
                <th>状态</th>
                <th>发布</th>
                <th>实施</th>
                <th>本地存档</th>
                <th>来源</th>
              </tr>
            </thead>
            <tbody>
              {standards.map((s) => (
                <tr key={s.code}>
                  <td className="ad-code">{s.code}</td>
                  <td>{s.name}</td>
                  <td>
                    <span className={`ad-badge ${s.status === 'current' ? 'ad-badge--active' : 'ad-badge--pending'}`}>
                      {s.status === 'current' ? '现行' : '未实施'}
                    </span>
                  </td>
                  <td className="num">{s.published}</td>
                  <td className="num">{s.effective}</td>
                  <td className="ad-note">{s.localFile ? s.localFile.split('/').pop() : '无'}</td>
                  <td>{s.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="条款摘录" sub={`${list.length} 条`}>
        <div className="stack stack--sm">
          <SearchBar value={q} onChange={setQ} placeholder="搜条款号或正文，如「致敏」「4.1.4.2」" ariaLabel="搜索条款" />
          <Filters
            value={code}
            options={[{ value: '全部', label: `全部 ${clauses.length}` }, ...standards.map((s) => ({ value: s.code, label: `${s.code} ${byStandard.get(s.code) ?? 0}` }))]}
            onChange={setCode}
            ariaLabel="按标准筛选"
          />
        </div>

        {list.length ? (
          <div className="stack" style={{ marginTop: 12 }}>
            {list.map((c) => {
              const std = standards.find((s) => s.code === c.standard)
              return (
                <Card key={c.id} className="card--flat stack stack--sm">
                  <div className="row row--between">
                    <strong className="ad-code">
                      {c.standard} · {c.clause}
                    </strong>
                    <span className={`ad-badge ${std?.status === 'current' ? 'ad-badge--active' : 'ad-badge--pending'}`}>
                      {std?.status === 'current' ? '现行' : `${std?.effective ?? ''} 实施`}
                    </span>
                  </div>
                  <p className="cite__text">{c.text}</p>
                  <div className="row" style={{ gap: 10 }}>
                    <span className="ad-note">{c.effectiveFrom} 起</span>
                    {c.topics.length ? <span className="ad-note">主题：{c.topics.join('、')}</span> : null}
                    <SourceBadge kind="ref" label={std?.source ?? '官方来源'} />
                  </div>
                </Card>
              )
            })}
          </div>
        ) : (
          <Card style={{ marginTop: 12 }}>
            <EmptyState art="frame" title="没有匹配的条款" text="换个关键词，或选另一个标准。" />
          </Card>
        )}
      </Section>

      <Card className="card--flat stack stack--sm">
        <p className="ad-note">
          摘录只用来说明条件与措辞，遇到争议以标准原文为准。标准库只读，界面不提供编辑；更新需改代码并重跑测试。
        </p>
        <div className="row" style={{ gap: 8 }}>
          <a className="btn btn--ghost btn--sm" href={OFFICIAL_CHANNELS['国家标准全文公开系统']} target="_blank" rel="noreferrer noopener">
            <Icon name="link" size={16} />
            国家标准全文公开系统
          </a>
          <a
            className="btn btn--ghost btn--sm"
            href={OFFICIAL_CHANNELS['食品安全国家标准数据检索平台']}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Icon name="link" size={16} />
            食品安全国家标准检索平台
          </a>
        </div>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
