import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Mascot } from '../../components/Mascot'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { clauses, standards, standardsUpdatedAt } from '../../lib/seed'
import { getBusiness, listProducts } from '../../lib/models'
import { runSelfCheck } from '../../lib/selfcheck'

const EFFECTIVE_2025 = '2027-03-16'

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`)
  const now = new Date()
  return Math.ceil((target.getTime() - now.getTime()) / 86400000)
}

/**
 * 标准更新 /merchant/standard-watch —— 现行与未实施标准、距实施日、对我的产品的影响
 */
export default function StandardWatchPage() {
  const business = getBusiness()
  const products = useMemo(() => listProducts(), [])

  const upcoming = standards.filter((s) => s.status !== 'current')
  const current = standards.filter((s) => s.status === 'current')
  const d = daysUntil(EFFECTIVE_2025)

  const impacts = useMemo(() => {
    const rows: { product: string; claim: string; now: string; next: string }[] = []
    for (const p of products) {
      const c = runSelfCheck(p, business)
      for (const ev of c.evaluation.claims) {
        if (ev.next.status === ev.current.status) continue
        rows.push({
          product: p.name,
          claim: ev.claimText,
          now: ev.current.status === 'meets' ? '符合' : ev.current.status === 'not_meets' ? '不满足' : ev.current.status === 'needs_check' ? '需核对' : '证据不足',
          next: ev.next.status === 'meets' ? '符合' : ev.next.status === 'not_meets' ? '不满足' : ev.next.status === 'needs_check' ? '需核对' : '证据不足',
        })
      }
    }
    return rows
  }, [products, business])

  const keyClauses = clauses.filter((c) => c.standard.includes('2025'))

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="标准更新"
        title="两个新版标准，2027 年 3 月 16 日实施"
        lead="GB 7718—2025 与 GB 28050—2025 已发布未实施。今天仍按 2011 版判定，新版只作改版预览。"
      />

      <Card className="card--sunken">
        <div className="m-split">
          <div className="stack stack--sm">
            <span className="tag tag--ochre">距实施</span>
            <div className="m-countdown">
              <span className="m-countdown__n">{d > 0 ? d : 0}</span>
              <span className="muted">天</span>
            </div>
            <p className="muted">
              {d > 0 ? `从今天算起到 ${EFFECTIVE_2025}。改版排期建议留出打样与旧包装消化的时间。` : '新版已进入实施期，请按现行要求核对包装。'}
            </p>
            <p className="tiny">倒计时按本机时区计算，仅作排期参考。</p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="think" size={104} />
          </div>
        </div>
      </Card>

      <Section title="标准清单" sub={`核对日期 ${standardsUpdatedAt}`}>
        <div className="m-rows card" style={{ padding: '4px 16px' }}>
          {[...upcoming, ...current].map((s) => (
            <div key={s.code} className="m-rowline">
              <span className="m-rowline__k">
                <strong className="cite__code">{s.code}</strong>
                <span className="tiny" style={{ display: 'block' }}>
                  {s.name}
                </span>
              </span>
              <span className="m-rowline__v stack stack--sm" style={{ alignItems: 'flex-end' }}>
                <span className={`tag ${s.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{s.status === 'current' ? '现行' : '未实施'}</span>
                <span className="tiny">
                  发布 {s.published} · 实施 {s.effective}
                </span>
                <span className="tiny">{s.source}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          本地已存档标准原文 PDF，路径见标准库；链接只指向官方检索渠道，不伪造深链。
        </p>
      </Section>

      <Section title="新版关键变化" sub="与商家最相关的几条">
        {keyClauses.length ? (
          <div className="stack">
            {keyClauses.map((c) => (
              <Card key={c.id} className="card--flat stack stack--sm">
                <div className="row row--between">
                  <strong className="cite__code">
                    {c.standard} · {c.clause}
                  </strong>
                  <span className="tag tag--stone">{c.effectiveFrom} 起</span>
                </div>
                <p className="cite__text m-break">{c.text}</p>
                {c.topics.length ? <p className="tiny">涉及：{c.topics.join('、')}</p> : null}
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <p className="muted">条款库里暂时没有新版条款摘录。</p>
          </Card>
        )}
      </Section>

      <Section title="对我的产品的影响" sub="同一句声称在现行版与新版下的结论差异">
        {products.length === 0 ? (
          <Card className="stack stack--sm">
            <p className="muted">还没有产品档案，先建档才能看影响面。</p>
            <Link className="btn btn--primary btn--sm" to="/merchant/products/new" style={{ alignSelf: 'flex-start' }}>
              去建档
            </Link>
          </Card>
        ) : impacts.length ? (
          <div className="m-scroll">
            <table className="gridtable">
              <thead>
                <tr>
                  <th>产品</th>
                  <th>声称</th>
                  <th>现行版</th>
                  <th>2025 版</th>
                </tr>
              </thead>
              <tbody>
                {impacts.map((r, i) => (
                  <tr key={`${r.product}-${r.claim}-${i}`}>
                    <td className="m-break">{r.product}</td>
                    <td className="m-break">{r.claim}</td>
                    <td>{r.now}</td>
                    <td>
                      <span className="tag tag--ochre">{r.next}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card className="stack stack--sm">
            <div className="mascot-slot">
              <div style={{ flex: 'none', width: 88 }}>
                <Mascot pose="thumb" size={88} />
              </div>
              <div className="bubble" style={{ marginBottom: 10 }}>
                现有声称在新版下的结论与现在一致，暂时不用因为标准换版改写。
              </div>
            </div>
          </Card>
        )}
        {impacts.length ? (
          <p className="tiny" style={{ marginTop: 8 }}>
            差异只来自规则库对新版条款的映射，不等同于官方判定。改版前建议以标准原文为准。
          </p>
        ) : null}
      </Section>

      <Section title="改版自查清单" sub="按顺序做，减少返工">
        <Card className="stack stack--sm">
          {[
            { t: '先把自己所有声称列出来', d: '在「声称自查」里逐条核对现行版结论。' },
            { t: '标记新版会变的句子', d: '特别是「不添加 / 0 添加」这类表述。' },
            { t: '核对营养成分表的标示项', d: '新版对糖与饱和脂肪的标示要求更明确。' },
            { t: '重算营养标签', d: '用「营养标签生成器」按新基准算一遍。' },
            { t: '改版后重新生成公示码', d: '旧码不会自动失效，必须重印。' },
          ].map((s, i) => (
            <div key={s.t} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <span className="steps__num" style={{ marginTop: 2 }}>
                {i + 1}
              </span>
              <span className="stack stack--sm" style={{ flex: 1 }}>
                <strong>{s.t}</strong>
                <span className="tiny">{s.d}</span>
              </span>
            </div>
          ))}
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn btn--soft btn--sm" to="/merchant/check/claim">
              去声称自查
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/merchant/nutrition-label">
              营养标签生成器
            </Link>
          </div>
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <SourceBadge kind="ref" label="标准原文" />
          <span className="tiny">条款与日期均来自公开标准文本摘录，核对日期 {standardsUpdatedAt}。</span>
        </div>
        <Notice tone="sand">本页只做版本与条款提示，不构成合规认证或法律意见。以标准原文与监管口径为准。</Notice>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
