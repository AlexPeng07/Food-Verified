import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/States'
import { MascotNote } from '../../components/Mascot'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, Segmented, SourceBadge } from '../../components/ui'
import { fmtNum, KCAL_TO_KJ } from '../../lib/engine'
import {
  foodCategories,
  foodReference,
  foodReferenceLicense,
  foodReferenceSource,
  loadComposition,
  type CompositionItem,
} from '../../lib/seed'
import '../../styles/u2.css'

/**
 * 食物交换表 `/exchange`（09 §2.28）
 * 用“90 kcal 等量”讲清楚份量差异：只做能量等值换算，不代表营养等价。
 */

type Scope = 'curated' | 'full'
type Mode = 'per90' | 'per100'

const PAGE = 30
const EXCHANGE_KCAL = 90

const catByCode = new Map(foodCategories.map((c) => [c.code, c]))

function topCode(code: string): string {
  let cur = catByCode.get(code)
  let guard = 0
  while (cur?.parent && guard < 8) {
    cur = catByCode.get(cur.parent)
    guard += 1
  }
  return cur?.code ?? code
}

function categoryName(code: string): string {
  return catByCode.get(code)?.name ?? '未归类'
}

const GROUP_OF_TOP: Record<string, string> = {
  '1': '谷薯',
  '2': '谷薯',
  '4': '蔬菜（含菌藻）',
  '5': '蔬菜（含菌藻）',
  '6': '水果',
  '8': '肉蛋',
  '9': '肉蛋',
  '11': '肉蛋',
  '12': '水产',
  '10': '乳',
  '7': '坚果与豆类',
  '3': '坚果与豆类',
  '19': '油脂',
}

const GROUP_ORDER = ['谷薯', '蔬菜（含菌藻）', '水果', '肉蛋', '水产', '乳', '坚果与豆类', '油脂', '加工食品与其他']

function groupOf(code: string): string {
  return GROUP_OF_TOP[topCode(code)] ?? '加工食品与其他'
}

function gramsFor90(energyKcal: number): number | null {
  if (!energyKcal || energyKcal <= 0) return null
  return (EXCHANGE_KCAL / energyKcal) * 100
}

export default function ExchangePage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const scopeParam = params.get('scope') === 'full' ? 'full' : 'curated'
  const [scope, setScope] = useState<Scope>(scopeParam)
  const [mode, setMode] = useState<Mode>('per90')
  const [q, setQ] = useState(qParam)
  const [group, setGroup] = useState('全部')
  const [openId, setOpenId] = useState('')
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    setScope(scopeParam)
    setQ(qParam)
    setLimit(PAGE)
    setOpenId('')
  }, [qParam, scopeParam])

  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [fullItems, setFullItems] = useState<CompositionItem[]>([])
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (scope !== 'full') return
    let alive = true
    setState('loading')
    loadComposition()
      .then((list) => {
        if (!alive) return
        setFullItems(list)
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
  }, [scope, tick])

  const curated = useMemo(() => {
    const key = q.trim().toLowerCase()
    return foodReference.filter((f) => {
      if (group !== '全部' && groupOf(f.category) !== group) return false
      if (!key) return true
      return f.name.toLowerCase().includes(key) || f.query.toLowerCase().includes(key) || categoryName(f.category).toLowerCase().includes(key)
    })
  }, [q, group])

  const groups = useMemo(() => {
    const present = Array.from(new Set(foodReference.map((f) => groupOf(f.category))))
    return ['全部', ...GROUP_ORDER.filter((g) => present.includes(g))]
  }, [])

  const full = useMemo(() => {
    const key = q.trim().toLowerCase()
    const list = fullItems.filter((f) => (key ? f.name.toLowerCase().includes(key) : true))
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
  }, [fullItems, q])

  const suggestions = useMemo(() => {
    const key = q.trim()
    if (!key) return []
    const pool = scope === 'curated' ? foodReference.map((f) => f.name) : fullItems.map((f) => f.name)
    const chars = Array.from(key)
    const hit = pool.filter((n) => chars.some((c) => n.includes(c)))
    return Array.from(new Set(hit)).slice(0, 6)
  }, [q, scope, fullItems])

  const shownFull = full.slice(0, limit)

  const reset = () => {
    setQ('')
    setGroup('全部')
    setLimit(PAGE)
    setOpenId('')
  }

  const renderMain = (energyKcal: number, g90: number | null) => {
    if (mode === 'per90') {
      return g90 === null ? '无能量数据' : `${fmtNum(g90, 1)} g`
    }
    return energyKcal > 0 ? `${fmtNum(energyKcal, 0)} kcal` : '无能量数据'
  }

  const renderSub = (energyKcal: number) => {
    if (mode === 'per90') {
      return energyKcal > 0 ? `每 100 g ${fmtNum(energyKcal, 0)} kcal` : '不补 0'
    }
    return energyKcal > 0 ? `≈ ${fmtNum(energyKcal / EXCHANGE_KCAL, 1)} 份（每份 ${EXCHANGE_KCAL} kcal）` : '不补 0'
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="食物交换表"
        title="90 kcal 等量换算"
        lead="同样一份能量，不同食物要吃多少克，按能量等值换算一目了然。"
        right={<SourceBadge kind="ref" />}
      />

      <Notice tone="sand">
        按能量等值换算。来源：{foodReferenceSource}。许可：{foodReferenceLicense}。
      </Notice>

      <Card className="card--sunken">
        <MascotNote pose="write" text="我把 90 kcal 换算成克数给你看，别的营养素我可不替你等号。" />
      </Card>

      <Section title="换算方式" sub="两种显示口径，随时切换">
        <div className="stack">
          <Segmented
            value={mode}
            options={[
              { value: 'per90', label: `按 ${EXCHANGE_KCAL} kcal` },
              { value: 'per100', label: '按 100 g' },
            ]}
            onChange={setMode}
            ariaLabel="显示口径"
          />
          <Segmented
            value={scope}
            options={[
              { value: 'curated', label: `精选 ${foodReference.length} 条` },
              { value: 'full', label: '全量表（按需加载）' },
            ]}
            onChange={(v) => {
              setScope(v)
              setLimit(PAGE)
              setOpenId('')
            }}
            ariaLabel="数据范围"
          />

          <div className="toolbar">
            <div style={{ flex: '1 1 260px' }}>
              <SearchBar value={q} onChange={setQ} placeholder="搜食物名，例如 米饭、牛奶" ariaLabel="搜索食物" />
            </div>
            <span className="count">
              {scope === 'curated' ? `${curated.length} 条` : state === 'ready' ? `${full.length} 条` : '加载中'}
            </span>
          </div>

          {scope === 'curated' ? (
            <Filters value={group} options={groups.map((g) => ({ value: g, label: g === '全部' ? '全部分组' : g }))} onChange={setGroup} ariaLabel="按分组筛选" />
          ) : (
            <p className="tiny">全量表不带品类字段，所以这一页按名称排序，不分组；分组只在精选 53 条里做。</p>
          )}
        </div>
      </Section>

      {scope === 'curated' ? (
        curated.length ? (
          <div className="stack">
            {GROUP_ORDER.filter((g) => curated.some((f) => groupOf(f.category) === g)).map((g) => {
              const rows = curated.filter((f) => groupOf(f.category) === g)
              return (
                <Section key={g} title={g} sub={`${rows.length} 条`}>
                  <div className="u2-rows">
                    {rows.map((f) => {
                      const g90 = gramsFor90(f.energyKcal)
                      const open = openId === f.id
                      return (
                        <div key={f.id}>
                          <button type="button" className="u2-row" aria-expanded={open} onClick={() => setOpenId(open ? '' : f.id)}>
                            <span>
                              <span className="u2-row__name">{f.name}</span>
                              <span className="u2-row__meta">{categoryName(f.category)}</span>
                            </span>
                            <span className="u2-row__val">
                              {renderMain(f.energyKcal, g90)}
                              <span className="u2-row__meta"> {renderSub(f.energyKcal)}</span>
                            </span>
                          </button>
                          {open ? (
                            <div className="u2-detail stack stack--sm">
                              <div className="u2-inline">
                                <SourceBadge kind="ref" />
                                <span className="tag tag--plain">{f.basis}</span>
                              </div>
                              <div className="u2-formula">
                                {EXCHANGE_KCAL} kcal ÷ {fmtNum(f.energyKcal, 0)} kcal/100 g × 100 g = {fmtNum(f.exchange90g, 1)} g
                              </div>
                              <div className="u2-tablewrap">
                                <table className="u2-table">
                                  <caption className="sr-only">{f.name} 每 100 g 参考值</caption>
                                  <thead>
                                    <tr>
                                      <th scope="col">项目</th>
                                      <th scope="col" className="num">
                                        每 100 g 参考值
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <tr>
                                      <td>能量</td>
                                      <td className="num">
                                        {fmtNum(f.energyKcal, 0)} <span className="tiny">kcal（{fmtNum(f.energyKcal * KCAL_TO_KJ, 0)} kJ）</span>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>蛋白质</td>
                                      <td className="num">{fmtNum(f.protein)} g</td>
                                    </tr>
                                    <tr>
                                      <td>脂肪</td>
                                      <td className="num">{fmtNum(f.fat)} g</td>
                                    </tr>
                                    <tr>
                                      <td>碳水化合物</td>
                                      <td className="num">{fmtNum(f.carb)} g</td>
                                    </tr>
                                    <tr>
                                      <td>膳食纤维</td>
                                      <td className="num">{fmtNum(f.fiber)} g</td>
                                    </tr>
                                    <tr>
                                      <td>钠</td>
                                      <td className="num">{fmtNum(f.sodium, 1)} mg</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                              <div className="btn-row">
                                <Link className="btn btn--soft btn--sm" to={`/foods?q=${encodeURIComponent(f.query)}`}>
                                  去食物库看这一条
                                </Link>
                                <Link className="btn btn--ghost btn--sm" to={`/rankings`}>
                                  看同类排行
                                </Link>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </Section>
              )
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="shelf"
              title="没有匹配的食物"
              text="换个关键词，或者清空分组筛选。"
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
            {suggestions.length ? (
              <div className="stack stack--sm" style={{ marginTop: 12 }}>
                <p className="tiny">相近的词：</p>
                <div className="chiprow">
                  {suggestions.map((s) => (
                    <button key={s} type="button" className="filter" onClick={() => setQ(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        )
      ) : state === 'loading' || state === 'idle' ? (
        <div className="stack stack--sm" aria-busy="true" aria-live="polite">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : state === 'error' ? (
        <Card>
          <ErrorState
            title="全量成分表没有加载出来"
            text="可以重试，或者先用精选 53 条。"
            detail={error}
            onRetry={() => setTick((t) => t + 1)}
            actions={
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setScope('curated')}>
                回到精选
              </button>
            }
          />
        </Card>
      ) : full.length ? (
        <Section title="全量表" sub={`${full.length} 条 · 按名称排序`}>
          <div className="u2-rows">
            {shownFull.map((f, i) => {
              const g90 = gramsFor90(f.energyKcal)
              const id = `${f.source}-${f.name}-${i}`
              const open = openId === id
              return (
                <div key={id}>
                  <button type="button" className="u2-row" aria-expanded={open} onClick={() => setOpenId(open ? '' : id)}>
                    <span>
                      <span className="u2-row__name">{f.name}</span>
                      <span className="u2-row__meta">{f.source}</span>
                    </span>
                    <span className="u2-row__val">
                      {renderMain(f.energyKcal, g90)}
                      <span className="u2-row__meta"> {renderSub(f.energyKcal)}</span>
                    </span>
                  </button>
                  {open ? (
                    <div className="u2-detail stack stack--sm">
                      <div className="u2-formula">
                        {g90 === null
                          ? '这一条没有能量数据，无法换算；不补 0。'
                          : `${EXCHANGE_KCAL} kcal ÷ ${fmtNum(f.energyKcal, 0)} kcal/100 g × 100 g = ${fmtNum(g90, 1)} g`}
                      </div>
                      <p className="tiny">
                        蛋白质 {fmtNum(f.protein)} g · 脂肪 {fmtNum(f.fat)} g · 碳水化合物 {fmtNum(f.carb)} g · 膳食纤维 {fmtNum(f.fiber)} g · 钠{' '}
                        {fmtNum(f.sodium, 1)} mg（每 100 g 参考值）
                      </p>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
          {full.length > limit ? (
            <div className="u2-more">
              <button type="button" className="btn btn--soft btn--sm" onClick={() => setLimit((n) => n + PAGE)}>
                再看 {Math.min(PAGE, full.length - limit)} 条
              </button>
            </div>
          ) : null}
        </Section>
      ) : (
        <Card>
          <EmptyState
            art="board"
            title="全量表里也没有这条"
            text="换个关键词试试。"
            actions={
              <button type="button" className="btn btn--soft btn--sm" onClick={reset}>
                清空搜索
              </button>
            }
          />
        </Card>
      )}

      <Section title="说明" sub="交换份怎么来的">
        <Card className="card--flat stack stack--sm">
          <p className="muted">
            交换份按 {EXCHANGE_KCAL} kcal 一份计算：把每 100 g 的能量代入「{EXCHANGE_KCAL} ÷ 能量 × 100」，得到提供 {EXCHANGE_KCAL} kcal 所需的克数。
          </p>
          <p className="tiny">
            精选 53 条的克数来自 {foodReferenceSource}；全量表的克数按同一公式实时计算，按能量等值换算；缺少能量数据的条目显示“无能量数据”。
          </p>
          <p className="tiny">许可：{foodReferenceLicense}。</p>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
