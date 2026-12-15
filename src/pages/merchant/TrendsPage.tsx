import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Filters, Notice, PageHead, Section } from '../../components/ui'
import { getBusiness, listProducts, listVersions } from '../../lib/models'
import { runSelfCheck } from '../../lib/selfcheck'

interface Point {
  version: number
  at: string
  must: number
  should: number
  tip: number
}

function LineChart({ series, labels }: { series: { name: string; color: string; values: number[] }[]; labels: string[] }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const w = 320
  const h = 140
  const padL = 24
  const padB = 22
  const stepX = labels.length > 1 ? (w - padL - 8) / (labels.length - 1) : 0
  return (
    <div className="m-chart">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="三项自查待改项数量的版本变化">
        {[0, 0.5, 1].map((r) => (
          <line key={r} x1={padL} y1={8 + (h - padB - 8) * r} x2={w - 8} y2={8 + (h - padB - 8) * r} stroke="#E3DACB" strokeWidth={1} />
        ))}
        {[0, max].map((v, i) => (
          <text key={v} x={padL - 4} y={i === 0 ? 12 : h - padB + 4} textAnchor="end" fontSize={9} fill="#8A8377">
            {v}
          </text>
        ))}
        {series.map((s) => {
          const pts = s.values.map((v, i) => {
            const x = padL + stepX * i
            const y = h - padB - (v / max) * (h - padB - 14)
            return `${x},${y}`
          })
          return (
            <g key={s.name}>
              <polyline points={pts.join(' ')} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map((p, i) => {
                const [x, y] = p.split(',')
                return <circle key={`${s.name}-${i}`} cx={Number(x)} cy={Number(y)} r={2.6} fill="#FFFDF8" stroke={s.color} strokeWidth={1.8} />
              })}
            </g>
          )
        })}
        {labels.map((l, i) => (
          <text key={`${l}-${i}`} x={padL + stepX * i} y={h - 6} textAnchor="middle" fontSize={9} fill="#8A8377">
            {l}
          </text>
        ))}
      </svg>
      <div className="m-legend">
        {series.map((s) => (
          <span key={s.name}>
            <span className="m-legend__dot" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * 自查趋势 /merchant/trends —— 只来自本机的版本记录，不编造行业数字
 */
export default function TrendsPage() {
  const business = getBusiness()
  const products = useMemo(() => listProducts(), [])
  const [scope, setScope] = useState('all')

  const points = useMemo<Point[]>(() => {
    if (!products.length) return []
    const versions = listVersions().slice().reverse()
    const filtered = scope === 'all' ? versions : versions.filter((v) => v.productId === scope)
    const perVersion = new Map<string, Point>()
    for (const v of filtered) {
      const c = runSelfCheck(v.snapshot, business)
      // 同一天多版只保留最后状态，避免横轴出现重复日期；全部产品时按天汇总
      const key = new Date(v.at).toISOString().slice(0, 10)
      const existing = perVersion.get(key)
      if (scope === 'all' && existing) {
        existing.must += c.counts.must
        existing.should += c.counts.should
        existing.tip += c.counts.tip
        if (v.at > existing.at) {
          existing.at = v.at
          existing.version = v.version
        }
      } else {
        perVersion.set(key, {
          version: v.version,
          at: v.at,
          must: c.counts.must,
          should: c.counts.should,
          tip: c.counts.tip,
        })
      }
    }
    return [...perVersion.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .slice(-8)
      .map(([, p]) => p)
  }, [products, business, scope])

  const latest = points[points.length - 1]
  const first = points[0]
  const totalMust = useMemo(() => products.reduce((s, p) => s + runSelfCheck(p, business).counts.must, 0), [products, business])
  const totalShould = useMemo(() => products.reduce((s, p) => s + runSelfCheck(p, business).counts.should, 0), [products, business])

  const labels = points.map((p) => new Date(p.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }))

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="自查趋势"
        title="改了多少，一眼看出来"
        lead="只统计这台设备上的版本记录。没有服务端，也没有同行动态可以对照。"
      />

      <Card className="card--sunken">
        <div className="m-split m-split--even">
          <div className="stack stack--sm">
            <p className="muted">
              每保存一次档案就会留一个版本，这里把每个版本重新跑一遍自查，看必改与建议改的数量怎么变。
            </p>
            <div className="m-tiles">
              <div className="m-tile m-tile--ochre">
                <span className="m-tile__k">当前必改</span>
                <span className="m-tile__v">{totalMust}</span>
                <span className="m-tile__n">全部产品合计</span>
              </div>
              <div className="m-tile m-tile--sand">
                <span className="m-tile__k">当前建议改</span>
                <span className="m-tile__v">{totalShould}</span>
                <span className="m-tile__n">全部产品合计</span>
              </div>
              <div className="m-tile">
                <span className="m-tile__k">版本数</span>
                <span className="m-tile__v">{points.length}</span>
                <span className="m-tile__n">最近 8 个</span>
              </div>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="write" size={100} />
          </div>
        </div>
      </Card>

      {products.length ? (
        <Filters
          value={scope}
          options={[{ value: 'all', label: '全部产品' }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
          onChange={setScope}
          ariaLabel="按产品筛选趋势"
        />
      ) : null}

      <Section title="待改项随版本变化" sub="横轴是保存时间，纵轴是条数">
        {points.length >= 2 ? (
          <Card className="stack">
            <LineChart
              labels={labels}
              series={[
                { name: '必改', color: '#A65A3A', values: points.map((p) => p.must) },
                { name: '建议改', color: '#7A5230', values: points.map((p) => p.should) },
                { name: '提示', color: '#7A9A63', values: points.map((p) => p.tip) },
              ]}
            />
            {first && latest ? (
              <p className="tiny">
                从 {new Date(first.at).toLocaleDateString('zh-CN')} 到 {new Date(latest.at).toLocaleDateString('zh-CN')}：必改{' '}
                {first.must} → {latest.must}，建议改 {first.should} → {latest.should}。
              </p>
            ) : null}
          </Card>
        ) : products.length ? (
          <Card>
            <EmptyState
              art="card"
              title="还不到两个版本，画不出趋势"
              text="再保存一次档案（改一个字段即可），这里就会出现一条线。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/merchant/products">
                    去改档案
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/merchant">
                    回工作台
                  </Link>
                </>
              }
            />
          </Card>
        ) : (
          <Card>
            <EmptyState
              art="box"
              title="还没有产品档案"
              text="建档并保存两次后，这里会显示待改项随版本的变化。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                    去建档
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/merchant">
                    回工作台
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="逐项对照" sub="只列本机有记录的版本">
        {points.length ? (
          <div className="m-scroll">
            <table className="gridtable">
              <thead>
                <tr>
                  <th>保存时间</th>
                  <th>版本</th>
                  <th>必改</th>
                  <th>建议改</th>
                  <th>提示</th>
                </tr>
              </thead>
              <tbody>
                {points
                  .slice()
                  .reverse()
                  .map((p) => (
                    <tr key={`${p.at}-${p.version}`}>
                      <td className="m-nowrap">{new Date(p.at).toLocaleString('zh-CN')}</td>
                      <td className="num">v{p.version}</td>
                      <td className="num">{p.must}</td>
                      <td className="num">{p.should}</td>
                      <td className="num">{p.tip}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card>
            <p className="muted">暂无版本记录。</p>
          </Card>
        )}
      </Section>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn--ghost btn--sm" to="/merchant/fixes">
            看修正清单
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/merchant/history">
            看版本历史
          </Link>
        </div>
        <Notice tone="sand">趋势反映你自己档案的改版记录，方便回看每次调整。</Notice>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
