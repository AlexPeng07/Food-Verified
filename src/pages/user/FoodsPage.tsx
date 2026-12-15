import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/food-search.css'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/States'
import { MascotNote } from '../../components/Mascot'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, Segmented, SourceBadge, Tabs, useCopy } from '../../components/ui'
import { fmtNum, KCAL_TO_KJ } from '../../lib/engine'
import {
  matchCompositionName,
  matchFoodEntry,
  normalizeFoodText,
  SUGGESTED_FOOD_QUERIES,
  unifiedFoodSearch,
  type FoodSearchHit,
} from '../../lib/foodSearch'
import {
  foodCategories,
  foodReference,
  foodReferenceLicense,
  foodReferenceSource,
  giFoods,
  giLevels,
  giSource,
  loadComposition,
  medians,
  mediansLicense,
  mediansNoteText,
  purineFoods,
  purineLevels,
  purineSource,
  type CompositionItem,
} from '../../lib/seed'
import '../../styles/u2.css'
import { DATA_COUNTS } from '../../lib/dataStats'

/**
 * 食物参考库 `/foods`（09 §2.29）
 * 三个标签页：成分（精选 53 条 / 全量表）/ GI（只显示分级）/ 嘌呤（mg/100 g）。
 * 全部为参考值，不是标签标示值；来源与许可在页面底部注明。
 */

type Tab = 'comp' | 'gi' | 'purine'
type Scope = 'curated' | 'full'

const PAGE = 30
const GI_PAGE = 40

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

function topCategoryName(code: string): string {
  return catByCode.get(topCode(code))?.name ?? '未归类'
}

const medianByTopCode = new Map(medians.map((m) => [String(m.code), m]))

const PURINE_LEVELS = ['低', '较低', '较高', '高'] as const
const GI_LEVELS = ['低', '中', '高'] as const

function levelTag(level: string): string {
  if (level === '低') return 'tag tag--moss'
  if (level === '较低') return 'tag tag--plain'
  if (level === '较高') return 'tag tag--stone'
  if (level === '中') return 'tag tag--plain'
  return 'tag tag--ochre'
}

function FoodProfileCard({ hit }: { hit: FoodSearchHit }) {
  return (
    <Card className="food-profile stack stack--sm">
      <div className="row row--between" style={{ alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        <div className="stack" style={{ gap: 2 }}>
          <h3 className="card__title">{hit.title}</h3>
          {hit.aliases.length ? <span className="tiny">也叫：{hit.aliases.slice(0, 6).join('、')}</span> : null}
        </div>
        <div className="chiprow">
          {hit.comp.length ? <span className="tag tag--moss">成分 {hit.comp.length}</span> : null}
          {hit.gi.length ? <span className="tag tag--plain">GI {hit.gi.length}</span> : null}
          {hit.purine.length ? <span className="tag tag--plain">嘌呤 {hit.purine.length}</span> : null}
        </div>
      </div>

      {hit.comp.length ? (
        <div className="food-profile__sec">
          <span className="tiny">中国食物成分表 · 每 100 g 可食部</span>
          {hit.comp.map((c) => (
            <div key={c.id} className="food-profile__row">
              <b>{c.name}</b>
              <span className="num">
                {fmtNum(c.energyKcal, 0)} kcal · 蛋白 {fmtNum(c.protein)} g · 脂肪 {fmtNum(c.fat)} g · 碳水 {fmtNum(c.carb)} g · 钠 {fmtNum(c.sodium, 1)} mg
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {hit.gi.length ? (
        <div className="food-profile__sec">
          <span className="tiny">GI 分级 · 成人糖尿病食养指南（2023）</span>
          <div className="chiprow">
            {hit.gi.slice(0, 10).map((g) => (
              <span key={g.name} className={levelTag(g.giLevel)} title={[g.category, g.subgroup].filter(Boolean).join(' · ')}>
                {g.name} · {g.giLevel} GI
              </span>
            ))}
            {hit.gi.length > 10 ? <span className="tiny">另有 {hit.gi.length - 10} 条</span> : null}
          </div>
        </div>
      ) : null}

      {hit.purine.length ? (
        <div className="food-profile__sec">
          <span className="tiny">嘌呤含量 · 每 100 g 总嘌呤（mg）</span>
          <div className="chiprow">
            {hit.purine.slice(0, 8).map((p) => (
              <span key={p.name} className={levelTag(p.level)}>
                {p.name} · {fmtNum(p.mgPer100g, 1)} mg（{p.level}）
              </span>
            ))}
            {hit.purine.length > 8 ? <span className="tiny">另有 {hit.purine.length - 8} 条</span> : null}
          </div>
        </div>
      ) : null}
    </Card>
  )
}

/* ============ 成分：精选条目详情 ============ */

function CuratedDetail({ item }: { item: (typeof foodReference)[number] }) {
  const { copied, copy } = useCopy()
  const top = topCode(item.category)
  const median = medianByTopCode.get(top)
  const rows: { k: string; v: string; u: string }[] = [
    { k: '能量', v: fmtNum(item.energyKcal, 0), u: `kcal（${fmtNum(item.energyKcal * KCAL_TO_KJ, 0)} kJ）` },
    { k: '蛋白质', v: fmtNum(item.protein), u: 'g' },
    { k: '脂肪', v: fmtNum(item.fat), u: 'g' },
    { k: '碳水化合物', v: fmtNum(item.carb), u: 'g' },
    { k: '膳食纤维', v: fmtNum(item.fiber), u: 'g' },
    { k: '钠', v: fmtNum(item.sodium, 1), u: 'mg' },
    { k: '维生素 C', v: fmtNum(item.vitaminC, 1), u: 'mg' },
    { k: '维生素 B2', v: fmtNum(item.vitaminB2, 2), u: 'mg' },
    { k: '90 kcal 所需克数', v: fmtNum(item.exchange90g, 1), u: 'g' },
  ]

  const copyText = `${item.name}（${item.basis}，参考值）：能量 ${fmtNum(item.energyKcal, 0)} kcal、蛋白质 ${fmtNum(item.protein)} g、脂肪 ${fmtNum(item.fat)} g、碳水化合物 ${fmtNum(item.carb)} g、膳食纤维 ${fmtNum(item.fiber)} g、钠 ${fmtNum(item.sodium, 1)} mg。来源：${foodReferenceSource}`

  return (
    <div className="u2-detail stack stack--sm">
      <div className="u2-inline">
        <SourceBadge kind="ref" />
        <span className="tag tag--plain">{item.basis}</span>
        <span className="tag tag--plain">
          {topCategoryName(item.category)} · {categoryName(item.category)}
        </span>
      </div>

      <div className="u2-tablewrap">
        <table className="u2-table">
          <caption className="sr-only">{item.name} 每 100 g 参考值</caption>
          <thead>
            <tr>
              <th scope="col">项目</th>
              <th scope="col" className="num">
                每 100 g 参考值
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td>{r.k}</td>
                <td className="num">
                  {r.v} <span className="tiny">{r.u}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {median ? (
        <div className="stack stack--sm">
          <div className="u2-group">
            <span className="u2-group__name">同类中位数对照</span>
            <span className="u2-group__count">
              {median.name} · {median.n} 条样本
            </span>
          </div>
          <div className="u2-tablewrap">
            <table className="u2-table">
              <caption className="sr-only">{item.name} 与同类中位数对照</caption>
              <thead>
                <tr>
                  <th scope="col">项目</th>
                  <th scope="col" className="num">
                    本条
                  </th>
                  <th scope="col" className="num">
                    同类中位数
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>能量（kcal）</td>
                  <td className="num">{fmtNum(item.energyKcal, 0)}</td>
                  <td className="num">{fmtNum(median.energyKcal, 0)}</td>
                </tr>
                <tr>
                  <td>蛋白质（g）</td>
                  <td className="num">{fmtNum(item.protein)}</td>
                  <td className="num">{fmtNum(median.protein)}</td>
                </tr>
                <tr>
                  <td>脂肪（g）</td>
                  <td className="num">{fmtNum(item.fat)}</td>
                  <td className="num">{fmtNum(median.fat)}</td>
                </tr>
                <tr>
                  <td>碳水化合物（g）</td>
                  <td className="num">{fmtNum(item.carb)}</td>
                  <td className="num">{fmtNum(median.carb)}</td>
                </tr>
                <tr>
                  <td>钠（mg）</td>
                  <td className="num">{fmtNum(item.sodium, 1)}</td>
                  <td className="num">{fmtNum(median.sodium, 1)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="tiny">
            {mediansNoteText}
            {median.sodiumZeroRate >= 0.5
              ? ` 该品类钠的零值占比约 ${Math.round(median.sodiumZeroRate * 100)}%，零值与缺失混杂，看钠中位数时可结合样本量一起看。`
              : ''}
          </p>
        </div>
      ) : (
        <p className="tiny">这一条所在品类没有中位数样本，无法做同类对照。</p>
      )}

      <div className="btn-row">
        <button type="button" className="btn btn--soft btn--sm" onClick={() => copy(copyText)}>
          {copied ? '已复制' : '复制每 100 g 参考值'}
        </button>
        <Link className="btn btn--ghost btn--sm" to={`/exchange?q=${encodeURIComponent(item.query)}`}>
          看 90 kcal 换算
        </Link>
      </div>
      <p className="tiny">
        来源：{foodReferenceSource}。许可：{foodReferenceLicense}。
      </p>
    </div>
  )
}

/* ============ 成分：全量表条目详情 ============ */

function FullDetail({ item }: { item: CompositionItem }) {
  const rows: { k: string; v: string; u: string }[] = [
    { k: '能量', v: fmtNum(item.energyKcal, 0), u: `kcal（${fmtNum(item.energyKcal * KCAL_TO_KJ, 0)} kJ）` },
    { k: '蛋白质', v: fmtNum(item.protein), u: 'g' },
    { k: '脂肪', v: fmtNum(item.fat), u: 'g' },
    { k: '碳水化合物', v: fmtNum(item.carb), u: 'g' },
    { k: '膳食纤维', v: fmtNum(item.fiber), u: 'g' },
    { k: '钠', v: fmtNum(item.sodium, 1), u: 'mg' },
    { k: '维生素 C', v: fmtNum(item.vitaminC, 1), u: 'mg' },
    { k: '维生素 B2', v: fmtNum(item.vitaminB2, 2), u: 'mg' },
  ]
  return (
    <div className="u2-detail stack stack--sm">
      <div className="u2-inline">
        <SourceBadge kind="ref" />
        <span className="tag tag--plain">每 100 g</span>
        <span className="tag tag--plain">{item.source}</span>
      </div>
      <div className="u2-tablewrap">
        <table className="u2-table">
          <caption className="sr-only">{item.name} 每 100 g 参考值</caption>
          <thead>
            <tr>
              <th scope="col">项目</th>
              <th scope="col" className="num">
                每 100 g 参考值
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td>{r.k}</td>
                <td className="num">
                  {r.v} <span className="tiny">{r.u}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function FoodsPage() {
  const [params] = useSearchParams()
  const tabParam = params.get('tab')
  const qParam = params.get('q') ?? ''
  const scopeParam = params.get('scope') ?? ''
  const tab: Tab = tabParam === 'gi' ? 'gi' : tabParam === 'purine' ? 'purine' : 'comp'

  /* 统一速查 */
  const [qAll, setQAll] = useState(qParam)

  /* 成分 */
  const [scope, setScope] = useState<Scope>(scopeParam === 'full' ? 'full' : 'curated')
  const [qComp, setQComp] = useState(qParam)
  const [cat, setCat] = useState('全部')
  const [src, setSrc] = useState('全部')
  const [openId, setOpenId] = useState<string>('')
  const [limit, setLimit] = useState(PAGE)
  const [fullState, setFullState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [fullItems, setFullItems] = useState<CompositionItem[]>([])
  const [fullError, setFullError] = useState('')
  const [fullTick, setFullTick] = useState(0)

  /* GI */
  const [qGi, setQGi] = useState(qParam)
  const [giLevel, setGiLevel] = useState('全部')
  const [giCat, setGiCat] = useState('全部')
  const [giLimit, setGiLimit] = useState(GI_PAGE)

  /* 嘌呤 */
  const [qPurine, setQPurine] = useState(qParam)
  const [purineLevel, setPurineLevel] = useState('全部')
  const [purineCat, setPurineCat] = useState('全部')
  const [purineDesc, setPurineDesc] = useState(true)
  const [purineLimit, setPurineLimit] = useState(PAGE)

  useEffect(() => {
    if (scopeParam === 'full' && tab === 'comp') {
      /* 从统一速查点「在全量成分表中继续搜」：直接切到全量表并按关键词过滤，不再被统一速查遮住 */
      setScope('full')
      setQComp(qParam)
      setQAll('')
      setCat('全部')
      setSrc('全部')
      setLimit(PAGE)
      setOpenId('')
      return
    }
    setQAll(qParam)
    setQComp(qParam)
    setQGi(qParam)
    setQPurine(qParam)
    if (scopeParam !== 'full') setScope('curated')
    setLimit(PAGE)
    setGiLimit(GI_PAGE)
    setPurineLimit(PAGE)
  }, [qParam, scopeParam, tabParam, tab])

  const lastJumpRef = useRef('')
  useEffect(() => {
    if (scope !== 'full' || fullState !== 'ready') return
    if (scopeParam !== 'full' || tab !== 'comp') return
    const key = `${qParam}|${scopeParam}`
    if (lastJumpRef.current === key) return
    lastJumpRef.current = key
    const timer = window.setTimeout(() => {
      document.getElementById('foods-comp')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [scope, fullState, scopeParam, tab, qParam])

  useEffect(() => {
    if (scope !== 'full') return
    let alive = true
    setFullState('loading')
    loadComposition()
      .then((list) => {
        if (!alive) return
        setFullItems(list)
        setFullState('ready')
      })
      .catch((err: unknown) => {
        if (!alive) return
        setFullError(err instanceof Error ? err.message : String(err))
        setFullState('error')
      })
    return () => {
      alive = false
    }
  }, [scope, fullTick])

  const curatedCats = useMemo(
    () => ['全部', ...Array.from(new Set(foodReference.map((f) => topCategoryName(f.category))))],
    [],
  )

  const curated = useMemo(() => {
    const key = qComp.trim().toLowerCase()
    return foodReference.filter((f) => {
      if (cat !== '全部' && topCategoryName(f.category) !== cat) return false
      if (!key) return true
      return (
        matchFoodEntry(f.name, [f.query], key) ||
        topCategoryName(f.category).toLowerCase().includes(key) ||
        categoryName(f.category).toLowerCase().includes(key)
      )
    })
  }, [qComp, cat])

  const full = useMemo(() => {
    const key = qComp.trim()
    return fullItems.filter((f) => {
      if (src !== '全部' && f.source !== src) return false
      if (!key) return true
      return matchCompositionName(f.name, key)
    })
  }, [fullItems, qComp, src])

  const giCats = useMemo(() => ['全部', ...Array.from(new Set(giFoods.map((f) => f.category).filter(Boolean) as string[]))], [])

  const giList = useMemo(() => {
    const key = qGi.trim()
    return giFoods.filter((f) => {
      if (giLevel !== '全部' && f.giLevel !== giLevel) return false
      if (giCat !== '全部' && f.category !== giCat) return false
      if (!key) return true
      return matchFoodEntry(f.name, f.aliases, key)
    })
  }, [qGi, giLevel, giCat])

  const purineCats = useMemo(() => ['全部', ...Array.from(new Set(purineFoods.map((p) => p.category)))], [])

  const purineList = useMemo(() => {
    const key = qPurine.trim()
    const list = purineFoods.filter((p) => {
      if (purineLevel !== '全部' && p.level !== purineLevel) return false
      if (purineCat !== '全部' && p.category !== purineCat) return false
      if (!key) return true
      return matchFoodEntry(p.name, p.aliases, key) || p.category.toLowerCase().includes(key.toLowerCase())
    })
    return [...list].sort((a, b) => (purineDesc ? b.mgPer100g - a.mgPer100g : a.mgPer100g - b.mgPer100g))
  }, [qPurine, purineLevel, purineCat, purineDesc])

  const unifiedHits = useMemo(() => (qAll.trim() ? unifiedFoodSearch(qAll, 24) : []), [qAll])
  const searching = Boolean(qAll.trim())

  const shownCurated = scope === 'curated' ? curated.slice(0, limit) : []
  const shownFull = scope === 'full' ? full.slice(0, limit) : []
  const shownPurine = purineList.slice(0, purineLimit)

  const resetComp = () => {
    setQComp('')
    setCat('全部')
    setSrc('全部')
    setLimit(PAGE)
    setOpenId('')
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="食物参考库"
        title="常见食物的成分参照"
        lead={`按每 100 g 可食部给参考值；共收录 ${DATA_COUNTS.foodTotal.toLocaleString('zh-CN')} 条食物数据（精选 ${DATA_COUNTS.foodReference} · 全量成分表 ${DATA_COUNTS.composition.toLocaleString('zh-CN')} · GI ${DATA_COUNTS.gi} · 嘌呤 ${DATA_COUNTS.purine}），搜一次就能同时看到成分表、GI 分级与嘌呤含量。`}
        right={<SourceBadge kind="ref" />}
      />

      <Notice tone="sand">
        数据来源：{foodReferenceSource} · GI 分级来自成人糖尿病食养指南（2023）· 嘌呤来自成人高尿酸血症与痛风食养指南（2024）。许可：{foodReferenceLicense}。
      </Notice>

      <Card className="card--sunken">
        <MascotNote pose="magnifier" text="把食物名告诉我，我同时翻成分表、GI 分级表和嘌呤表；要核对你手里那件包装，去拍照录入或商品档案。" />
      </Card>

      <Section title="食物速查" sub="一次搜索同时看：中国食物成分表 · GI 分级 · 嘌呤">
        <Card className="stack stack--sm food-unified">
          <div className="toolbar">
            <div style={{ flex: '1 1 260px' }}>
              <SearchBar
                value={qAll}
                onChange={setQAll}
                placeholder="搜食物：番茄、鸡蛋、豆腐、虾、燕麦…"
                ariaLabel="统一搜索食物成分、GI 与嘌呤"
              />
            </div>
            {searching ? <span className="count">{unifiedHits.length} 种</span> : null}
          </div>
          <div className="chiprow">
            <span className="tiny">常用：</span>
            {SUGGESTED_FOOD_QUERIES.map((x) => (
              <button
                key={x}
                type="button"
                className="filter"
                aria-pressed={normalizeFoodText(qAll) === normalizeFoodText(x)}
                onClick={() => setQAll(x)}
              >
                {x}
              </button>
            ))}
          </div>
          {!searching ? (
            <p className="tiny">输入食物名或点常用词：同一种食物的成分、GI 与嘌呤会合在同一张卡里；也支持番茄/西红柿、土豆/马铃薯等同义名。</p>
          ) : null}
        </Card>

        {searching ? (
          unifiedHits.length ? (
            <div className="stack stack--sm" style={{ marginTop: 'var(--sp-4)' }}>
              {unifiedHits.map((h) => (
                <FoodProfileCard key={h.key} hit={h} />
              ))}
              <Card className="card--flat stack stack--sm">
                <p className="tiny">想查更细的条目？全量成分表共 {DATA_COUNTS.composition.toLocaleString('zh-CN')} 条，可以继续搜“{qAll.trim()}”。</p>
                <div className="btn-row">
                  <Link className="btn btn--soft btn--sm" to={`/foods?tab=comp&scope=full&q=${encodeURIComponent(qAll.trim())}`}>
                    在全量成分表中继续搜
                  </Link>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQAll('')}>
                    清空速查
                  </button>
                </div>
              </Card>
            </div>
          ) : (
            <Card style={{ marginTop: 'var(--sp-4)' }}>
              <EmptyState
                art="shelf"
                title="没有匹配的食物"
                text="换个写法试试；也可以到全量成分表里继续搜。"
                actions={
                  <>
                    <Link className="btn btn--primary btn--sm" to={`/foods?tab=comp&scope=full&q=${encodeURIComponent(qAll.trim())}`}>
                      搜全量成分表
                    </Link>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQAll('')}>
                      清空速查
                    </button>
                  </>
                }
              />
            </Card>
          )
        ) : null}
      </Section>

      {!searching ? (
        <Tabs
          value={tab}
          ariaLabel="食物参考库的三个标签页"
          options={[
            { value: 'comp', label: '成分', to: '/foods' },
            { value: 'gi', label: 'GI 分级', to: '/foods?tab=gi' },
            { value: 'purine', label: '嘌呤', to: '/foods?tab=purine' },
          ]}
        />
      ) : null}

      {!searching && tab === 'comp' ? (
        <Section id="foods-comp" title="成分" sub="每 100 g 可食部 · 能量 / 蛋白质 / 脂肪 / 碳水 / 钠">
          <div className="stack">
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
              ariaLabel="成分数据范围"
            />

            <div className="toolbar">
              <div style={{ flex: '1 1 260px' }}>
                <SearchBar value={qComp} onChange={setQComp} placeholder="搜食物名，例如 米饭、鸡蛋" ariaLabel="搜索食物成分" />
              </div>
              <span className="count">
                {scope === 'curated' ? `${curated.length} 条` : fullState === 'ready' ? `${full.length} 条` : '加载中'}
              </span>
            </div>

            {scope === 'curated' ? (
              <Filters value={cat} options={curatedCats.map((c) => ({ value: c, label: c }))} onChange={setCat} ariaLabel="按品类筛选" />
            ) : (
              <Filters
                value={src}
                options={[
                  { value: '全部', label: '全部来源' },
                  { value: '中国食物成分表', label: '中国食物成分表' },
                  { value: '各种食物营养成分表', label: '各种食物营养成分表' },
                ]}
                onChange={setSrc}
                ariaLabel="按来源表筛选"
              />
            )}

            {scope === 'curated' ? (
              curated.length ? (
                <>
                  <div className="u2-rows">
                    {shownCurated.map((f) => (
                      <div key={f.id}>
                        <button
                          type="button"
                          className="u2-row"
                          aria-expanded={openId === f.id}
                          onClick={() => setOpenId(openId === f.id ? '' : f.id)}
                        >
                          <span>
                            <span className="u2-row__name">{f.name}</span>
                            <span className="u2-row__meta">
                              {topCategoryName(f.category)} · {categoryName(f.category)} · {f.basis}
                            </span>
                          </span>
                          <span className="u2-row__val">
                            {fmtNum(f.energyKcal, 0)} kcal
                            <span className="u2-row__meta"> 蛋白质 {fmtNum(f.protein)} g · 钠 {fmtNum(f.sodium, 1)} mg</span>
                          </span>
                        </button>
                        {openId === f.id ? <CuratedDetail item={f} /> : null}
                      </div>
                    ))}
                  </div>
                  {curated.length > limit ? (
                    <div className="u2-more">
                      <button type="button" className="btn btn--soft btn--sm" onClick={() => setLimit((n) => n + PAGE)}>
                        再看 {Math.min(PAGE, curated.length - limit)} 条
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <Card>
                  <EmptyState
                    art="shelf"
                    title="库里没有这条"
                    text="可以换个关键词，或者直接拍一件包装来核验。"
                    actions={
                      <>
                        <button type="button" className="btn btn--soft btn--sm" onClick={resetComp}>
                          清空筛选
                        </button>
                        <Link className="btn btn--primary btn--sm" to="/scan">
                          拍照核验
                        </Link>
                      </>
                    }
                  />
                </Card>
              )
            ) : fullState === 'loading' || fullState === 'idle' ? (
              <div className="stack stack--sm" aria-busy="true" aria-live="polite">
                <SkeletonCard lines={2} />
                <SkeletonCard lines={2} />
                <SkeletonCard lines={2} />
              </div>
            ) : fullState === 'error' ? (
              <Card>
                <ErrorState
                  title="全量成分表没有加载出来"
                  text="可以重试，或者先用精选 53 条。"
                  detail={fullError}
                  onRetry={() => setFullTick((t) => t + 1)}
                  actions={
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setScope('curated')}>
                      回到精选
                    </button>
                  }
                />
              </Card>
            ) : full.length ? (
              <>
                <div className="u2-rows">
                  {shownFull.map((f, i) => {
                    const id = `${f.source}-${f.name}-${i}`
                    return (
                      <div key={id}>
                        <button type="button" className="u2-row" aria-expanded={openId === id} onClick={() => setOpenId(openId === id ? '' : id)}>
                          <span>
                            <span className="u2-row__name">{f.name}</span>
                            <span className="u2-row__meta">{f.source} · 每 100 g</span>
                          </span>
                          <span className="u2-row__val">
                            {fmtNum(f.energyKcal, 0)} kcal
                            <span className="u2-row__meta"> 蛋白质 {fmtNum(f.protein)} g · 钠 {fmtNum(f.sodium, 1)} mg</span>
                          </span>
                        </button>
                        {openId === id ? <FullDetail item={f} /> : null}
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
                <p className="tiny">
                  全量表共 {fullItems.length} 条（{foodReferenceSource} + 各种食物营养成分表），支持括号别名与同义名搜索；0 可能是真实零值，也可能是源表缺失。
                </p>
              </>
            ) : (
              <Card>
                <EmptyState
                  art="shelf"
                  title="全量表里也没有这条"
                  text="换个关键词试试，或者拍一件包装来核验。"
                  actions={
                    <>
                      <button type="button" className="btn btn--soft btn--sm" onClick={resetComp}>
                        清空筛选
                      </button>
                      <Link className="btn btn--primary btn--sm" to="/scan">
                        拍照核验
                      </Link>
                    </>
                  }
                />
              </Card>
            )}
          </div>
        </Section>
      ) : null}

      {!searching && tab === 'gi' ? (
        <Section title="GI 分级" sub="指南按食物分类给出低 / 中 / 高 GI 分级">
          <div className="stack">
            <div className="grid grid--3">
              {GI_LEVELS.map((lv) => (
                <Card key={lv} className="card--flat stack stack--sm">
                  <div className="row row--between">
                    <span className={levelTag(lv)}>{lv}</span>
                    <span className="num">{giLevels[lv] ?? ''}</span>
                  </div>
                  <p className="tiny">{giFoods.filter((f) => f.giLevel === lv).length} 种食物</p>
                </Card>
              ))}
            </div>

            <div className="toolbar">
              <div style={{ flex: '1 1 260px' }}>
                <SearchBar value={qGi} onChange={setQGi} placeholder="搜食物名，例如 燕麦、西红柿、酸奶" ariaLabel="搜索 GI 分级" />
              </div>
              <span className="count">{giList.length} 种</span>
            </div>

            <Filters
              value={giLevel}
              options={['全部', ...GI_LEVELS].map((c) => ({ value: c, label: c === '全部' ? '全部分级' : `${c} GI` }))}
              onChange={setGiLevel}
              ariaLabel="按 GI 分级筛选"
            />
            <Filters
              value={giCat}
              options={giCats.map((c) => ({ value: c, label: c === '全部' ? '全部品类' : c }))}
              onChange={setGiCat}
              ariaLabel="按食物品类筛选 GI"
            />

            {giList.length ? (
              <>
                <div className="stack">
                  {GI_LEVELS.filter((lv) => giList.some((f) => f.giLevel === lv)).map((lv) => {
                    const group = giList.filter((f) => f.giLevel === lv).slice(0, giLimit)
                    const total = giList.filter((f) => f.giLevel === lv).length
                    return (
                      <Card key={lv} className="stack stack--sm">
                        <div className="u2-group">
                          <span className="u2-group__name">
                            {lv} GI <span className="tiny">{giLevels[lv] ?? ''}</span>
                          </span>
                          <span className="u2-group__count">{total} 种</span>
                        </div>
                        <div className="chiprow">
                          {group.map((f) => (
                            <span key={f.name} className="ing" title={[f.category, f.subgroup].filter(Boolean).join(' · ')}>
                              {f.name}
                            </span>
                          ))}
                        </div>
                        {total > group.length ? (
                          <div className="u2-more">
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setGiLimit((n) => n + GI_PAGE)}>
                              再看 {Math.min(GI_PAGE, total - group.length)} 种
                            </button>
                          </div>
                        ) : null}
                      </Card>
                    )
                  })}
                </div>
                <p className="tiny">
                  来源：{giSource}。共 {giFoods.length} 种食物、9 个品类，支持同义名搜索（如 西红柿 ↔ 番茄）；分级口径见上方三张卡。
                </p>
              </>
            ) : (
              <Card>
                <EmptyState
                  art="board"
                  title="没有匹配的食物"
                  text="换个关键词，或者清空分级筛选再看全部。"
                  actions={
                    <button
                      type="button"
                      className="btn btn--soft btn--sm"
                      onClick={() => {
                        setQGi('')
                        setGiLevel('全部')
                      }}
                    >
                      清空筛选
                    </button>
                  }
                />
              </Card>
            )}
          </div>
        </Section>
      ) : null}

      {!searching && tab === 'purine' ? (
        <Section title="嘌呤" sub="每 100 g 总嘌呤（mg）· 可按分级、品类筛选与排序">
          <div className="stack">
            <div className="grid grid--4">
              {PURINE_LEVELS.map((lv) => (
                <Card key={lv} className="card--flat stack stack--sm">
                  <span className={levelTag(lv)}>{lv}</span>
                  <span className="num">{purineLevels[lv] ?? ''} mg/100 g</span>
                </Card>
              ))}
            </div>

            <div className="toolbar">
              <div style={{ flex: '1 1 260px' }}>
                <SearchBar value={qPurine} onChange={setQPurine} placeholder="搜食物名，例如 虾、豆腐、燕麦" ariaLabel="搜索嘌呤含量" />
              </div>
              <span className="count">{purineList.length} 条</span>
            </div>

            <Filters
              value={purineLevel}
              options={['全部', ...PURINE_LEVELS].map((c) => ({ value: c, label: c === '全部' ? '全部分级' : c }))}
              onChange={setPurineLevel}
              ariaLabel="按嘌呤分级筛选"
            />
            <Filters
              value={purineCat}
              options={purineCats.map((c) => ({ value: c, label: c === '全部' ? '全部品类' : c }))}
              onChange={setPurineCat}
              ariaLabel="按品类筛选"
            />

            <Segmented
              value={purineDesc ? 'desc' : 'asc'}
              options={[
                { value: 'desc', label: '从高到低' },
                { value: 'asc', label: '从低到高' },
              ]}
              onChange={(v) => setPurineDesc(v === 'desc')}
              ariaLabel="排序方向"
            />

            {purineList.length ? (
              <>
                <div className="table-scroll">
                  <table className="u2-table">
                    <caption className="sr-only">食物嘌呤含量，每 100 g 总嘌呤毫克数</caption>
                    <thead>
                      <tr>
                        <th scope="col">食物</th>
                        <th scope="col" className="num">
                          嘌呤（mg/100 g）
                        </th>
                        <th scope="col">分级</th>
                        <th scope="col">品类</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownPurine.map((p) => (
                        <tr key={`${p.name}-${p.category}`}>
                          <td className="wrap">{p.name}</td>
                          <td className="num">{fmtNum(p.mgPer100g, 1)}</td>
                          <td>
                            <span className={levelTag(p.level)}>{p.level}</span>
                          </td>
                          <td>{p.category}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {purineList.length > purineLimit ? (
                  <div className="u2-more">
                    <button type="button" className="btn btn--soft btn--sm" onClick={() => setPurineLimit((n) => n + PAGE)}>
                      再看 {Math.min(PAGE, purineList.length - purineLimit)} 条
                    </button>
                  </div>
                ) : null}
                <p className="tiny">
                  来源：{purineSource}。共 {purineFoods.length} 条、{purineCats.length - 1} 个品类，支持别名搜索（如 土豆 ↔ 马铃薯）。分级口径见上方四张卡。
                </p>
              </>
            ) : (
              <Card>
                <EmptyState
                  art="frame"
                  title="没有匹配的食物"
                  text="换个关键词，或者放宽分级与品类筛选。"
                  actions={
                    <button
                      type="button"
                      className="btn btn--soft btn--sm"
                      onClick={() => {
                        setQPurine('')
                        setPurineLevel('全部')
                        setPurineCat('全部')
                      }}
                    >
                      清空筛选
                    </button>
                  }
                />
              </Card>
            )}
          </div>
        </Section>
      ) : null}

      <Section title="来源与许可" sub="每个标签页的数据出处">
        <Card className="card--flat stack stack--sm">
          <div className="u2-kv">
            <span className="u2-kv__k">成分（精选与全量）</span>
            <span className="u2-kv__v">{foodReferenceSource}</span>
          </div>
          <div className="u2-kv">
            <span className="u2-kv__k">成分许可</span>
            <span className="u2-kv__v">{foodReferenceLicense}</span>
          </div>
          <div className="u2-kv">
            <span className="u2-kv__k">同类中位数</span>
            <span className="u2-kv__v">{mediansLicense}</span>
          </div>
          <div className="u2-kv">
            <span className="u2-kv__k">GI 分级</span>
            <span className="u2-kv__v">{giSource}</span>
          </div>
          <div className="u2-kv">
            <span className="u2-kv__k">嘌呤</span>
            <span className="u2-kv__v">{purineSource}</span>
          </div>
          <p className="tiny">
            成分基准为每 100 g 可食部；GI 按指南分级展示；嘌呤基准为每 100 g 总嘌呤。全部作为食物参考值展示，与包装标签标示值分栏对照。
          </p>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
