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

type TrendTone = 'must' | 'should' | 'tip'

interface TrendSeries {
  name: string
  tone: TrendTone
  values: number[]
}

/** 把纵轴最大刻度收成紧凑的整数步长，避免出现 0 / 15 这种跨度过大的坐标轴 */
function niceAxis(maxValue: number): { max: number; step: number } {
  const raw = Math.max(1, maxValue)
  const rough = raw / 4
  const pow = Math.pow(10, Math.floor(Math.log10(rough)))
  const stepRaw = [1, 2, 5, 10].map((n) => n * pow).find((c) => c >= rough) ?? 10 * pow
  const step = Math.max(1, Math.ceil(stepRaw))
  const max = Math.ceil(raw / step) * step
  return { max: Math.max(max, step), step }
}

function LineChart({ series, labels }: { series: TrendSeries[]; labels: string[] }) {
  const W = 720
  const H = 250
  const PAD = { l: 46, r: 22, t: 26, b: 42 }
  const plotW = W - PAD.l - PAD.r
  const plotH = H - PAD.t - PAD.b
  const axis = niceAxis(Math.max(0, ...series.flatMap((s) => s.values)))
  const ticks: number[] = []
  for (let v = 0; v <= axis.max; v += axis.step) ticks.push(v)
  const n = labels.length
  const xAt = (i: number) => PAD.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const yAt = (v: number) => PAD.t + plotH - (v / axis.max) * plotH
  const latestText = series.map((s) => `${s.name}最新 ${s.values[s.values.length - 1] ?? 0} 条`).join('，')

  return (
    <div className="m-chart">
      <div className="m-chart__legend" aria-label="图例与最新值">
        {series.map((s) => (
          <span key={s.name} className="m-chart__legend-item">
            <i className={`m-chart__swatch m-chart__swatch--${s.tone}`} aria-hidden="true" />
            <span>{s.name}</span>
            <b className="num">{s.values[s.values.length - 1] ?? 0}</b>
          </span>
        ))}
        <span className="m-chart__legend-note">最新版本待改条数</span>
      </div>

      <div className="m-chart__scroll">
        <svg
          className="m-chart__svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`待改项随版本变化折线图：${latestText}`}
        >
          <text className="m-chart__unit" x={PAD.l - 10} y={PAD.t - 12} textAnchor="end">
            条
          </text>
          {ticks.map((v) => (
            <g key={v}>
              <line
                className={`m-chart__grid${v === 0 ? ' m-chart__grid--base' : ''}`}
                x1={PAD.l}
                x2={W - PAD.r}
                y1={yAt(v)}
                y2={yAt(v)}
              />
              <text className="m-chart__y-label" x={PAD.l - 10} y={yAt(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}

          {labels.map((label, i) => (
            <g key={`${label}-${i}`}>
              <line
                className="m-chart__x-tick"
                x1={xAt(i)}
                x2={xAt(i)}
                y1={PAD.t + plotH}
                y2={PAD.t + plotH + 5}
              />
              <text
                className={`m-chart__x-label${i === n - 1 ? ' m-chart__x-label--last' : ''}`}
                x={xAt(i)}
                y={H - 12}
                textAnchor="middle"
              >
                {label}
              </text>
            </g>
          ))}

          {series.map((s) => {
            const pts = s.values.map((v, i) => ({ x: xAt(i), y: yAt(v), v, i }))
            return (
              <g key={s.name}>
                <polyline
                  className={`m-chart__line m-chart__line--${s.tone}`}
                  points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                />
                {pts.map((p) => (
                  <circle
                    key={`${s.name}-${p.i}`}
                    className={`m-chart__dot m-chart__dot--${s.tone}${p.i === n - 1 ? ' m-chart__dot--last' : ''}`}
                    cx={p.x}
                    cy={p.y}
                    r={p.i === n - 1 ? 5.4 : 4.2}
                  >
                    <title>{`${labels[p.i]} · ${s.name} ${p.v} 条`}</title>
                  </circle>
                ))}
              </g>
            )
          })}
        </svg>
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
        lead="只统计你的产品版本记录，改版留痕按时间汇总。"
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
                { name: '必改', tone: 'must', values: points.map((p) => p.must) },
                { name: '建议改', tone: 'should', values: points.map((p) => p.should) },
                { name: '提示', tone: 'tip', values: points.map((p) => p.tip) },
              ]}
            />
            {first && latest ? (
              <p className="tiny">
                从 {new Date(first.at).toLocaleDateString('zh-CN')} 到 {new Date(latest.at).toLocaleDateString('zh-CN')}：必改{' '}
                {first.must} → {latest.must}，建议改 {first.should} → {latest.should}，提示 {first.tip} → {latest.tip}。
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

      <Section title="逐项对照" sub="只列有版本记录的条目">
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
