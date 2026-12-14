import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/States'
import { MascotNote } from '../../components/Mascot'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, Segmented, SourceBadge, Switch } from '../../components/ui'
import { fmtNum } from '../../lib/engine'
import { foodReferenceSource, loadComposition, type CompositionItem } from '../../lib/seed'
import '../../styles/u2.css'

/**
 * 营养排行 `/rankings`（09 §2.30）
 * 用全量成分表按每 100 g 排序，只回答“谁高谁低”，不做推荐、不出标签。
 */

const METRICS = [
  { key: 'energyKcal', label: '能量', unit: 'kcal', digits: 0 },
  { key: 'protein', label: '蛋白质', unit: 'g', digits: 1 },
  { key: 'fat', label: '脂肪', unit: 'g', digits: 1 },
  { key: 'carb', label: '碳水化合物', unit: 'g', digits: 1 },
  { key: 'fiber', label: '膳食纤维', unit: 'g', digits: 1 },
  { key: 'sodium', label: '钠', unit: 'mg', digits: 1 },
  { key: 'vitaminC', label: '维生素 C', unit: 'mg', digits: 1 },
  { key: 'vitaminB2', label: '维生素 B2', unit: 'mg', digits: 2 },
] as const

type MetricKey = (typeof METRICS)[number]['key']

const STEP = 20

export default function RankingsPage() {
  const [metric, setMetric] = useState<MetricKey>('energyKcal')
  const [desc, setDesc] = useState(true)
  const [src, setSrc] = useState('全部')
  const [q, setQ] = useState('')
  const [skipZero, setSkipZero] = useState(false)
  const [limit, setLimit] = useState(STEP)

  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [items, setItems] = useState<CompositionItem[]>([])
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    setState('loading')
    loadComposition()
      .then((list) => {
        if (!alive) return
        setItems(list)
        setState('ready')
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setState('error')
      })
    return () => {
      alive = false
    }
  }, [tick])

  const meta = METRICS.find((m) => m.key === metric) ?? METRICS[0]

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const it of items) map.set(it.source, (map.get(it.source) ?? 0) + 1)
    return Array.from(map.entries())
  }, [items])

  const list = useMemo(() => {
    const key = q.trim().toLowerCase()
    const filtered = items.filter((it) => {
      if (src !== '全部' && it.source !== src) return false
      if (skipZero && it[metric] <= 0) return false
      if (!key) return true
      return it.name.toLowerCase().includes(key)
    })
    return filtered.sort((a, b) => {
      const d = desc ? b[metric] - a[metric] : a[metric] - b[metric]
      if (d !== 0) return d
      return a.name.localeCompare(b.name, 'zh-Hans-CN')
    })
  }, [items, src, skipZero, metric, q, desc])

  const max = useMemo(() => list.reduce((m, it) => Math.max(m, it[metric]), 0), [list, metric])
  const shown = list.slice(0, limit)

  const reset = () => {
    setQ('')
    setSrc('全部')
    setSkipZero(false)
    setLimit(STEP)
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="营养排行"
        title="每 100 g 谁高谁低"
        lead="用排序回答“这类食物里谁高谁低”。只做对照与排序，不出推荐，也不给任何食物贴标签。"
        right={<SourceBadge kind="ref" />}
      />

      <Notice tone="sand">
        参考值，不是标签标示值。样本口径：{foodReferenceSource}与“各种食物营养成分表（本地整理）”两份表合并，每 100 g。
      </Notice>

      <Card className="card--sunken">
        <MascotNote pose="think" text="排序只回答谁高谁低，不回答该吃哪个。" />
      </Card>

      <Section title="选指标" sub="切换指标后列表会重排；同值按名称排序">
        <div className="stack">
          <Segmented
            value={metric}
            options={METRICS.map((m) => ({ value: m.key, label: m.label }))}
            onChange={(v) => {
              setMetric(v)
              setLimit(STEP)
            }}
            ariaLabel="排序指标"
          />

          <div className="toolbar">
            <div style={{ flex: '1 1 260px' }}>
              <SearchBar value={q} onChange={setQ} placeholder="在结果里搜食物名" ariaLabel="搜索食物" />
            </div>
            <span className="count">{state === 'ready' ? `${list.length} 条` : '加载中'}</span>
          </div>

          <Filters
            value={src}
            options={[
              { value: '全部', label: '全部来源' },
              { value: '中国食物成分表', label: '中国食物成分表' },
              { value: '各种食物营养成分表', label: '各种食物营养成分表' },
            ]}
            onChange={(v) => {
              setSrc(v)
              setLimit(STEP)
            }}
            ariaLabel="按来源表筛选"
          />

          <div className="row row--between">
            <Segmented
              value={desc ? 'desc' : 'asc'}
              options={[
                { value: 'desc', label: '从高到低' },
                { value: 'asc', label: '从低到高' },
              ]}
              onChange={(v) => {
                setDesc(v === 'desc')
                setLimit(STEP)
              }}
              ariaLabel="排序方向"
            />
            <Switch checked={skipZero} onChange={setSkipZero} label="不显示 0 值条目" />
          </div>
          <p className="tiny">0 可能是真实零值，也可能是源表缺失；打开开关后只保留该指标大于 0 的条目。</p>
        </div>
      </Section>

      <Section title={`${meta.label}排序`} sub={`每 100 g · 单位 ${meta.unit}`}>
        {state === 'loading' ? (
          <div className="stack stack--sm" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : state === 'error' ? (
          <Card>
            <ErrorState
              title="成分表没有加载出来"
              text="可以重试；这份排行依赖两份全量成分表。"
              detail={error}
              onRetry={() => setTick((t) => t + 1)}
              actions={
                <Link className="btn btn--ghost btn--sm" to="/foods">
                  先看精选 53 条
                </Link>
              }
            />
          </Card>
        ) : list.length ? (
          <>
            <div className="u2-rows">
              {shown.map((it, i) => {
                const v = it[metric]
                const pct = max > 0 ? Math.max(2, Math.round((v / max) * 100)) : 0
                return (
                  <div key={`${it.source}-${it.name}-${i}`} className="u2-row" style={{ cursor: 'default' }}>
                    <span className="row" style={{ gap: 10, flexWrap: 'nowrap', minWidth: 0 }}>
                      <span className={`u2-rank${i < 3 ? ' u2-rank--top' : ''}`}>{i + 1}</span>
                      <span style={{ minWidth: 0 }}>
                        <Link className="u2-row__name" to={`/foods?q=${encodeURIComponent(it.name)}&scope=full`} style={{ display: 'block' }}>
                          {it.name}
                        </Link>
                        <span className="u2-row__meta">{it.source}</span>
                      </span>
                    </span>
                    <span className="u2-row__val">
                      {fmtNum(v, meta.digits)} {meta.unit}
                    </span>
                    <div className="u2-row__bar">
                      <div className="bar" role="img" aria-label={`${meta.label} ${fmtNum(v, meta.digits)} ${meta.unit}`}>
                        <div className="bar__fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            {list.length > limit ? (
              <div className="u2-more">
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setLimit((n) => n + STEP)}>
                  再看 {Math.min(STEP, list.length - limit)} 条
                </button>
              </div>
            ) : null}
            <p className="tiny">条形长度按当前结果里的最大值等比绘制，只表示相对高低。</p>
          </>
        ) : (
          <Card>
            <EmptyState
              art="shelf"
              title="这个条件下没有条目"
              text="可以把来源切回全部、清空关键词，或者关掉“不显示 0 值条目”。"
              actions={
                <>
                  <button type="button" className="btn btn--soft btn--sm" onClick={reset}>
                    清空筛选
                  </button>
                  <Link className="btn btn--ghost btn--sm" to="/foods">
                    去食物参考库
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="数据来源与样本量" sub="口径写在明面上，方便你自己判断能不能用">
        <Card className="card--flat stack stack--sm">
          <div className="u2-kv">
            <span className="u2-kv__k">样本合计</span>
            <span className="u2-kv__v">{items.length} 条</span>
          </div>
          {counts.map(([name, n]) => (
            <div className="u2-kv" key={name}>
              <span className="u2-kv__k">{name}</span>
              <span className="u2-kv__v">{n} 条</span>
            </div>
          ))}
          <div className="u2-kv">
            <span className="u2-kv__k">基准</span>
            <span className="u2-kv__v">每 100 g</span>
          </div>
          <p className="tiny">
            全量表不带品类字段，所以这一页按来源表筛选，不按品类筛选；品类筛选在食物参考库的精选 53 条里做。
          </p>
          <p className="tiny">
            两份表的字段并不完全一致：“各种食物营养成分表”里的“糖类”实为碳水化合物，不是添加糖。0 可能是真实零值，也可能是缺失。
          </p>
          <p className="tiny">许可：仅用于学习研究，聚合结果不得整表再分发。</p>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
