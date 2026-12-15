import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u4.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Filters, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { detectAllergens } from '../../lib/engine'
import { getDiary, listDiaryDates, listLists, saveDiary, saveLists, todayStr, type DiaryEntry } from '../../lib/models'
import { foodCategories, foodReference, foodReferenceSource, recipes } from '../../lib/seed'
import { storageAvailable, uid, writeKV } from '../../lib/store'
import { currentMember, fmt } from './ProfilePage'

/**
 * 来做菜 `/cook` —— 09 §2.33
 * 把食物成分数据变成可执行的一餐；热量为估算值，缺成分数据的食材不估算。
 * 本页同时导出 /diary 与 /analysis 复用的食物匹配函数。
 */

/* ============ 供其它页面复用 ============ */

export type FoodItem = (typeof foodReference)[number]

export interface FoodMatch {
  item: FoodItem
  fuzzy: boolean
}

function aliasTokens(full: string): string[] {
  const out: string[] = []
  const re = /[（[]([^）\]]*)[）\]]/g
  let m = re.exec(full)
  while (m) {
    out.push(...m[1].split(/[，,、]/).map((s) => s.trim()).filter(Boolean))
    m = re.exec(full)
  }
  return out
}

/** 精确匹配优先；只接受别名或「名称（…）」前缀匹配，避免把相近食物当成同一食物 */
export function matchFood(name: string): FoodMatch | null {
  const n = name.trim()
  if (!n) return null
  const exact = foodReference.find((f) => f.query === n || f.name === n)
  if (exact) return { item: exact, fuzzy: false }
  const alias = foodReference.find((f) => aliasTokens(f.name).includes(n))
  if (alias) return { item: alias, fuzzy: true }
  const prefix = foodReference.find((f) => f.name.startsWith(n) && /^[（[]/.test(f.name.slice(n.length)))
  if (prefix) return { item: prefix, fuzzy: true }
  return null
}

const catByCode = new Map(foodCategories.map((c) => [c.code, c]))

export function foodRoot(code: string): string {
  let cur = catByCode.get(code)
  let guard = 0
  while (cur && cur.parent && guard < 10) {
    cur = catByCode.get(cur.parent)
    guard += 1
  }
  return cur?.code ?? ''
}

export type FoodGroup = '主食' | '蛋白' | '蔬果' | '其他'

export function foodGroup(code: string): FoodGroup {
  const root = foodRoot(code)
  if (root === '1' || root === '2') return '主食'
  if (['3', '8', '9', '10', '11', '12'].includes(root)) return '蛋白'
  if (['4', '5', '6'].includes(root)) return '蔬果'
  return '其他'
}

/* ============ 页面内 ============ */

type Recipe = (typeof recipes)[number]
type Slot = DiaryEntry['meals'][number]['slot']

const SLOTS: Slot[] = ['早餐', '午餐', '晚餐', '加餐']
const GROUPS: FoodGroup[] = ['主食', '蛋白', '蔬果', '其他']

/**
 * 分类码在种子里有重码（如 12 既是稻米也是鱼虾蟹贝），少数常见食材按名字兜底，
 * 避免出现“面条”被分到“蛋白”这种明显不对的分组。
 */
const FALLBACK_GROUP: Record<string, FoodGroup> = {
  大米: '主食',
  小米: '主食',
  米饭: '主食',
  面条: '主食',
  挂面: '主食',
  面粉: '主食',
  馒头: '主食',
  面包: '主食',
  年糕: '主食',
  玉米: '主食',
  燕麦: '主食',
  红薯: '主食',
  土豆: '主食',
  生菜: '蔬果',
  香菇: '蔬果',
  西兰花: '蔬果',
  青椒: '蔬果',
  姜: '其他',
  葱: '其他',
}

interface EstimateRow {
  name: string
  g: number
  kcal: number | null
  protein: number | null
  fat: number | null
  carb: number | null
  sodium: number | null
  fuzzy: boolean
  note: string | null
}

interface Estimate {
  rows: EstimateRow[]
  kcal: number
  protein: number
  fat: number
  carb: number
  sodium: number
  known: number
  missing: string[]
}

function estimate(recipe: Recipe): Estimate {
  const rows: EstimateRow[] = recipe.ingredients.map((ing) => {
    const m = matchFood(ing.name)
    if (!m) {
      return { name: ing.name, g: ing.g, kcal: null, protein: null, fat: null, carb: null, sodium: null, fuzzy: false, note: '该食材暂无成分数据，未估算' }
    }
    const k = ing.g / 100
    const f = m.item
    return {
      name: ing.name,
      g: ing.g,
      kcal: Math.round(f.energyKcal * k),
      protein: Number((f.protein * k).toFixed(1)),
      fat: Number((f.fat * k).toFixed(1)),
      carb: Number((f.carb * k).toFixed(1)),
      sodium: Math.round(f.sodium * k),
      fuzzy: m.fuzzy,
      note: m.fuzzy ? `按「${f.name}」匹配，请核对` : null,
    }
  })
  const known = rows.filter((r) => r.kcal !== null)
  return {
    rows,
    kcal: known.reduce((s, r) => s + (r.kcal ?? 0), 0),
    protein: Number(known.reduce((s, r) => s + (r.protein ?? 0), 0).toFixed(1)),
    fat: Number(known.reduce((s, r) => s + (r.fat ?? 0), 0).toFixed(1)),
    carb: Number(known.reduce((s, r) => s + (r.carb ?? 0), 0).toFixed(1)),
    sodium: known.reduce((s, r) => s + (r.sodium ?? 0), 0),
    known: known.length,
    missing: rows.filter((r) => r.kcal === null).map((r) => r.name),
  }
}

function recipeAllergens(recipe: Recipe) {
  return detectAllergens(recipe.ingredients.map((i) => i.name).join('、'))
}

export default function CookPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [pickedIngs, setPickedIngs] = useState<string[]>([])
  const [tag, setTag] = useState<string>('all')
  const [pickedId, setPickedId] = useState<string>('')
  const [slot, setSlot] = useState<Slot>('晚餐')
  const [message, setMessage] = useState<string>('')

  const member = useMemo(() => currentMember(), [])
  const avoid = useMemo(() => member?.allergens ?? [], [member])

  const tags = useMemo(() => Array.from(new Set(recipes.flatMap((r) => r.tags))), [])

  const ingOptions = useMemo(() => {
    const names = Array.from(new Set(recipes.flatMap((r) => r.ingredients.map((i) => i.name))))
    const grouped: Record<FoodGroup, string[]> = { 主食: [], 蛋白: [], 蔬果: [], 其他: [] }
    for (const n of names) {
      const m = matchFood(n)
      const g = FALLBACK_GROUP[n] ?? (m ? foodGroup(m.item.category) : '其他')
      grouped[g].push(n)
    }
    return grouped
  }, [])

  const visible = useMemo(() => {
    let list = recipes
    if (tag !== 'all') list = list.filter((r) => r.tags.includes(tag))
    if (avoid.length) {
      list = list.filter((r) => !recipeAllergens(r).some((h) => avoid.includes(h.classId) && h.confidence === 'high'))
    }
    if (pickedIngs.length) {
      const scored = list
        .map((r) => {
          const names = r.ingredients.map((i) => i.name)
          const hit = pickedIngs.filter((n) => names.includes(n)).length
          return { r, hit, missing: names.length - hit }
        })
        .filter((x) => x.hit > 0)
      scored.sort((a, b) => b.hit - a.hit || a.missing - b.missing)
      list = scored.map((x) => x.r)
    }
    return list
  }, [tag, avoid, pickedIngs])

  const picked = useMemo(() => recipes.find((r) => r.id === pickedId) ?? visible[0] ?? null, [pickedId, visible])
  const est = useMemo(() => (picked ? estimate(picked) : null), [picked])
  const pickedHits = useMemo(() => (picked ? recipeAllergens(picked) : []), [picked])

  const combos = useMemo(
    () =>
      recipes
        .filter((r) => r.ingredients.length === 2)
        .slice(0, 3)
        .map((r) => ({ id: r.id, label: r.ingredients.map((i) => i.name).join(' + ') })),
    [],
  )

  const toggleIng = (name: string) => {
    setPickedIngs((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]))
    setMessage('')
  }

  const randomPick = () => {
    if (!visible.length) return
    const next = visible[Math.floor(Math.random() * visible.length)]
    setPickedId(next.id)
    setMessage(`今天吃什么：${next.name}`)
  }

  const addToDiary = () => {
    if (!picked || !est) return
    const date = todayStr()
    const entry = getDiary(date)
    const items = est.rows.filter((r) => r.kcal !== null).map((r) => ({ name: r.name, grams: r.g, kcal: r.kcal ?? 0 }))
    const skipped = est.rows.length - items.length
    if (!items.length) {
      setMessage('这道菜的食材都没有成分数据，没有写入日记。')
      return
    }
    const meals = entry.meals.map((m) => ({ ...m, items: [...m.items] }))
    const target = meals.find((m) => m.slot === slot)
    if (target) target.items.push(...items)
    else meals.push({ slot, items })
    saveDiary({ date, meals })
    const dates = listDiaryDates()
    if (!dates.includes(date)) writeKV('diary:dates', [date, ...dates].slice(0, 400))
    setMessage(`已把「${picked.name}」的 ${items.length} 项食材记入今天${slot}。${skipped ? `另有 ${skipped} 项暂无成分数据，未写入。` : ''}`)
    toast(`已记入今天${slot}：${picked.name}（${items.length} 项食材，约 ${est.kcal} kcal）`, {
      actionLabel: '看饮食日记',
      actionTo: '/diary',
    })
  }

  const addToList = () => {
    if (!picked) return
    const lists = listLists()
    const name = `食谱：${picked.name}`
    const items = picked.ingredients.map((i) => ({ id: uid(), name: `${i.name} ${i.g} g`, done: false }))
    const existing = lists.find((l) => l.name === name)
    if (existing) {
      saveLists(lists.map((l) => (l.name === name ? { ...l, items: [...l.items, ...items] } : l)))
    } else {
      saveLists([{ id: uid(), name, items }, ...lists])
    }
    // 加入清单的同时，把有成分数据的食材补进今天饮食日记，保证「今天吃了什么」同步更新
    const date = todayStr()
    const entry = getDiary(date)
    const diaryItems = est
      ? est.rows.filter((r) => r.kcal !== null).map((r) => ({ name: r.name, grams: r.g, kcal: r.kcal ?? 0 }))
      : []
    if (diaryItems.length) {
      const meals = entry.meals.map((m) => ({ ...m, items: [...m.items] }))
      const target = meals.find((m) => m.slot === slot)
      if (target) target.items.push(...diaryItems)
      else meals.push({ slot, items: diaryItems })
      saveDiary({ date, meals })
      const dates = listDiaryDates()
      if (!dates.includes(date)) writeKV('diary:dates', [date, ...dates].slice(0, 400))
    }
    setMessage(
      `已把「${picked.name}」的 ${items.length} 项食材加入购物清单${diaryItems.length ? `，并同步记入今天${slot}` : ''}。`,
    )
    toast(
      `已加入购物清单，并同步记入今天饮食日记${slot}：${picked.name}（${diaryItems.length} 项食材）`,
      { actionLabel: '看今天记录', actionTo: '/diary' },
    )
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="来做菜" title="来做菜" lead="把食物成分数据变成可执行的一餐。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，加入日记与购物清单暂时不可用。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="来做菜"
        title="来做菜"
        lead="选几样手边的食材，看能配出哪几道菜；热量按食物成分表估算。"
        right={
          <Link className="btn btn--soft btn--sm" to="/diary">
            去饮食日记
          </Link>
        }
      />

      <Notice tone="sand">{COPY.localOnly} 食材与克数来自内置食物成分数据，不涉及任何品牌。</Notice>

      <Section title="食材选择" sub="多选，点一下切换；不选则显示全部食谱">
        <Card className="stack stack--sm">
          {GROUPS.map((g) =>
            ingOptions[g].length ? (
              <div key={g} className="cook-group">
                <div className="cook-group__label">{g}</div>
                <div className="cook-pick" role="group" aria-label={`${g}食材`}>
                  {ingOptions[g].map((n) => (
                    <button key={n} type="button" className="filter" aria-pressed={pickedIngs.includes(n)} onClick={() => toggleIng(n)}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ) : null,
          )}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={randomPick} disabled={!visible.length}>
              <Icon name="refresh" size={18} />
              今天吃什么
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setPickedIngs([]); setTag('all'); setMessage('') }} disabled={!pickedIngs.length && tag === 'all'}>
              清空
            </button>
          </div>
          {avoid.length ? (
            <p className="tiny">已按当前成员的忌口过滤：{avoid.length} 类致敏物质命中的食谱不显示。</p>
          ) : (
            <p className="tiny">
              还没有设置忌口。到 <Link to="/profile">身体档案</Link> 勾选后，这里会自动过滤。
            </p>
          )}
        </Card>
      </Section>

      <Section title="按标签筛选" sub="标签来自种子食谱">
        <Filters
          value={tag}
          ariaLabel="食谱标签"
          options={[{ value: 'all', label: '全部' }, ...tags.map((t) => ({ value: t, label: t }))]}
          onChange={(v) => { setTag(v); setMessage('') }}
        />
      </Section>

      {message ? (
        <Notice tone="moss">
          {message}
        </Notice>
      ) : null}

      <Section title="匹配结果" sub={`共 ${visible.length} 道${pickedIngs.length ? '，按命中食材数排序' : ''}`}>
        {visible.length ? (
          <div className="cook-cards">
            {visible.map((r) => {
              const e = estimate(r)
              const hits = recipeAllergens(r)
              return (
                <article key={r.id} className={`cook-card${picked?.id === r.id ? ' is-picked' : ''}`}>
                  <div className="row row--between">
                    <h3 className="cook-card__title">{r.name}</h3>
                    <span className="row" style={{ gap: 6 }}>
                      <FeatureIcon name="pot" size={26} />
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {r.tags.map((t) => (
                      <span key={t} className="tag tag--plain">
                        {t}
                      </span>
                    ))}
                    {hits.filter((h) => h.confidence === 'high').length ? (
                      <span className="tag tag--ochre">含致敏物质</span>
                    ) : null}
                  </div>
                  <div>
                    {e.rows.map((row) => (
                      <div key={row.name} className="cook-ing">
                        <span>
                          {row.name}
                          {row.note ? <span className="tiny"> · {row.note}</span> : null}
                        </span>
                        <span className="cook-ing__v">
                          {row.g} g · {row.kcal === null ? '暂无数据' : `${row.kcal} kcal`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="cook-steps">{r.steps}</p>
                  <div className="row row--between">
                    <span className="tiny">
                      估算 {e.kcal} kcal · {e.known}/{e.rows.length} 项有成分数据 <SourceBadge kind="ref" />
                    </span>
                    <button type="button" className="link-btn" onClick={() => setPickedId(r.id)}>
                      {picked?.id === r.id ? '已选中' : '看营养估算'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="shelf"
              title="这些食材没有配出食谱"
              text="换一种食材，或者直接清空看看全部 16 道。"
              actions={
                <>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setPickedIngs([])}>
                    换一种食材
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setPickedIngs([]); setTag('all') }}>
                    看全部食谱
                  </button>
                </>
              }
            />
            {combos.length ? (
              <div className="stack stack--sm" style={{ marginTop: 12 }}>
                <p className="tiny">推荐组合（来自种子食谱的两样食材）：</p>
                <div className="cook-pick">
                  {combos.map((c) => (
                    <button key={c.id} type="button" className="filter" onClick={() => { setPickedIngs(c.label.split(' + ')); setTag('all') }}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        )}
      </Section>

      {picked && est ? (
        <Section title={`营养估算：${picked.name}`} sub="按每 100 g 成分数据换算，估算值">
          <Card className="stack stack--sm">
            <div className="row row--between">
              <h2 className="card__title">逐项换算</h2>
              <SourceBadge kind="ref" />
            </div>
            <div className="table-scroll">
              <table className="cook-table">
                <caption className="sr-only">{picked.name} 食材营养估算</caption>
                <thead>
                  <tr>
                    <th scope="col">食材</th>
                    <th scope="col">克数</th>
                    <th scope="col">能量 kcal</th>
                    <th scope="col">蛋白质 g</th>
                    <th scope="col">脂肪 g</th>
                    <th scope="col">碳水 g</th>
                    <th scope="col">钠 mg</th>
                  </tr>
                </thead>
                <tbody>
                  {est.rows.map((r) => (
                    <tr key={r.name}>
                      <td>
                        {r.name}
                        {r.note ? <span className="tiny"> · {r.note}</span> : null}
                      </td>
                      <td className="num">{r.g}</td>
                      <td className="num">{r.kcal === null ? '暂无数据' : r.kcal}</td>
                      <td className="num">{r.protein === null ? '—' : fmt(r.protein)}</td>
                      <td className="num">{r.fat === null ? '—' : fmt(r.fat)}</td>
                      <td className="num">{r.carb === null ? '—' : fmt(r.carb)}</td>
                      <td className="num">{r.sodium === null ? '—' : r.sodium}</td>
                    </tr>
                  ))}
                  <tr className="is-total">
                    <td>合计（{est.known} 项）</td>
                    <td className="num">{est.rows.reduce((s, r) => s + r.g, 0)}</td>
                    <td className="num">{est.kcal}</td>
                    <td className="num">{fmt(est.protein)}</td>
                    <td className="num">{fmt(est.fat)}</td>
                    <td className="num">{fmt(est.carb)}</td>
                    <td className="num">{est.sodium}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {est.missing.length ? (
              <p className="tiny">以下食材暂无成分数据，未计入合计：{est.missing.join('、')}。</p>
            ) : null}
            <p className="tiny">来源：{foodReferenceSource}，每 100 g 可食部，按食材克数估算能量与营养。</p>

            {pickedHits.length ? (
              <div className="stack stack--sm">
                <p className="tiny">按食材名称匹配到的致敏物质（配料表原文以包装为准）：</p>
                <div className="row" style={{ gap: 6 }}>
                  {pickedHits.map((h) => (
                    <span key={`${h.classId}-${h.term}`} className={`tag ${h.confidence === 'high' ? 'tag--ochre' : 'tag--stone'}`}>
                      {h.className}（{h.term}）
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="stack stack--sm">
              <span className="tiny">记入哪一餐</span>
              <Segmented value={slot} ariaLabel="餐次" options={SLOTS.map((s) => ({ value: s, label: s }))} onChange={setSlot} />
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={addToDiary}>
                <Icon name="plus" size={18} />
                加入今天的日记
              </button>
              <button type="button" className="btn btn--soft btn--sm" onClick={addToList}>
                加入购物清单
              </button>
              <Link className="btn btn--ghost btn--sm" to={`/foods?q=${encodeURIComponent(picked.ingredients[0]?.name ?? '')}`}>
                去食物库看成分
              </Link>
            </div>
          </Card>
        </Section>
      ) : null}

      <Card className="card--sunken">
        <MascotNote pose="magnifier" text="食材的热量按食物成分表参考值估算；克数改一下，估算会跟着变。" />
      </Card>

      <Disclaimer kind="user" />
    </div>
  )
}
