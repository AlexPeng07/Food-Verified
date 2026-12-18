import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u4.css'
import { DayModeSwitch } from '../../components/DayModeSwitch'
import { Icon } from '../../components/Icons'
import { Mascot, MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import {
  buildAnalyzePayload,
  buildGapSuggestions,
  buildRows,
  buildWeekStats,
  localAnalysis,
  summarizeDay,
  type AnalysisProfile,
} from '../../lib/analysis'
import { getDiary, listDiaryDates, saveDiary, todayStr, type DiaryEntry } from '../../lib/models'
import { foodReference, foodReferenceSource, profileTargets, recipes } from '../../lib/seed'
import { removeKV, storageAvailable, writeKV } from '../../lib/store'
import { matchFood } from './CookPage'
import { calcProfile, currentMember, EMPTY_EXTRA, fmt, readExtra } from './ProfilePage'

/**
 * 饮食日记 `/diary` —— 09 §2.34
 * 只记录食物名、克数与能量；三项营养素按食物成分表换算，缺数据写「未提供」，不补 0。
 * 本页同时导出 /analysis 与 /goals 复用的日期函数。
 */

/* ============ 供其它页面复用 ============ */

export function shiftDate(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export function shortDate(date: string): string {
  const parts = date.split('-')
  return `${Number(parts[1])}/${Number(parts[2])}`
}

/* ============ 页面内 ============ */

type Slot = DiaryEntry['meals'][number]['slot']
type Item = DiaryEntry['meals'][number]['items'][number]

const SLOTS: Slot[] = ['早餐', '午餐', '晚餐', '加餐']
const DATES_KEY = 'diary:dates'

function normalize(entry: DiaryEntry): DiaryEntry {
  const meals = SLOTS.map((slot) => {
    const found = entry.meals.find((m) => m.slot === slot)
    return { slot, items: found ? [...found.items] : [] }
  })
  return { date: entry.date, meals }
}

function hasItems(entry: DiaryEntry): boolean {
  return entry.meals.some((m) => m.items.length > 0)
}

function kcalFor(name: string, grams: number): number | null {
  const m = matchFood(name)
  if (!m) return null
  return Math.round((m.item.energyKcal * grams) / 100)
}

const DEMO_MEALS: { slot: Slot; recipeId: string }[] = [
  { slot: '早餐', recipeId: 'r-04' },
  { slot: '午餐', recipeId: 'r-02' },
  { slot: '晚餐', recipeId: 'r-12' },
]

export default function DiaryPage() {
  const [params, setParams] = useSearchParams()
  const dateParam = params.get('date')
  const today = todayStr()
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today

  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const [slot, setSlot] = useState<Slot>('早餐')
  const [foodName, setFoodName] = useState<string>(foodReference[0]?.name ?? '')
  const [grams, setGrams] = useState<string>('100')
  const [message, setMessage] = useState<string>('')
  const toastTimer = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    }
  }, [])

  const entry = useMemo(() => normalize(getDiary(date)), [date, tick])
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6)), [date])
  const weekHas = useMemo(() => week.map((d) => hasItems(getDiary(d))), [week, tick])
  const recordedDays = useMemo(() => listDiaryDates().length, [tick])

  /* 与个性化分析共用同一天记录与身体参考，直接在日记页就能看到对照与缺口 */
  const member = useMemo(() => currentMember(), [])
  const extra = useMemo(() => (member ? readExtra(member.id) : EMPTY_EXTRA), [member])
  const calc = useMemo(() => (member ? calcProfile(member, extra) : null), [member, extra])
  const profile = useMemo<AnalysisProfile | null>(() => {
    if (!calc) return null
    return {
      stage: calc.isMinor ? 'minor' : extra.special.length > 0 ? 'special' : 'adult',
      bmi: calc.bmi,
      bmiBand: calc.band?.label ?? null,
      goal: calc.goalLabel,
      activity: calc.activityLabel,
      energy: calc.energy,
      protein: calc.protein,
      fat: calc.fat,
      carb: calc.carb,
      fiber: profileTargets.macros.fiberG,
      sodiumMax: profileTargets.macros.sodiumMg,
      isMinor: calc.isMinor,
      special: extra.special.length > 0,
    }
  }, [calc, extra])
  const day = useMemo(() => summarizeDay(entry), [entry])
  const weekDays = useMemo(() => week.map((d) => summarizeDay(getDiary(d))), [week, tick])
  const weekStats = useMemo(
    () => buildWeekStats(weekDays, profile?.sodiumMax ?? profileTargets.macros.sodiumMg),
    [weekDays, profile],
  )
  const analysisRows = useMemo(() => (profile ? buildRows(day, profile) : []), [day, profile])
  const gapSuggestions = useMemo(() => buildGapSuggestions(analysisRows), [analysisRows])
  const analysisPreview = useMemo(() => {
    if (!profile) return null
    return localAnalysis(buildAnalyzePayload(profile, day, weekStats))
  }, [profile, day, weekStats])

  const totals = useMemo(() => {
    let kcal = 0
    let protein = 0
    let fat = 0
    let carb = 0
    let sodium = 0
    let matched = 0
    const unmatched: string[] = []
    for (const meal of entry.meals) {
      for (const it of meal.items) {
        kcal += it.kcal
        const m = matchFood(it.name)
        if (!m) {
          unmatched.push(it.name)
          continue
        }
        matched += 1
        const k = it.grams / 100
        protein += m.item.protein * k
        fat += m.item.fat * k
        carb += m.item.carb * k
        sodium += m.item.sodium * k
      }
    }
    return {
      kcal,
      items: entry.meals.reduce((s, m) => s + m.items.length, 0),
      matched,
      unmatched,
      protein: matched ? Number(protein.toFixed(1)) : null,
      fat: matched ? Number(fat.toFixed(1)) : null,
      carb: matched ? Number(carb.toFixed(1)) : null,
      sodium: matched ? Math.round(sodium) : null,
    }
  }, [entry])

  const persist = (next: DiaryEntry) => {
    const dates = listDiaryDates()
    if (hasItems(next)) {
      saveDiary(next)
      if (!dates.includes(next.date)) writeKV(DATES_KEY, [next.date, ...dates].slice(0, 400))
    } else {
      removeKV(`diary:${next.date}`)
      if (dates.includes(next.date)) writeKV(DATES_KEY, dates.filter((d) => d !== next.date))
    }
    setTick((t) => t + 1)
  }

  const setDate = (next: string) => {
    const p = new URLSearchParams(params)
    if (next === today) p.delete('date')
    else p.set('date', next)
    setParams(p, { replace: true })
    setMessage('')
  }

  const appendSnack = (name: string, grams: number, kcal: number) => {
    const item: Item = { name, grams: Math.round(grams), kcal: Math.round(kcal) }
    const meals = entry.meals.map((m) => (m.slot === '加餐' ? { ...m, items: [...m.items, item] } : m))
    persist({ date, meals })
    setMessage(`已把建议「${name} ${item.grams} g」记入加餐，约 ${item.kcal} kcal。`)
    toast(`已记入${date === today ? '今天' : date}加餐：${name} ${item.grams} g · 约 ${item.kcal} kcal`, {
      actionLabel: '看个性化分析',
      actionTo: `/analysis?date=${date}`,
    })
  }

  const addItem = () => {
    const g = Number(grams)
    if (!foodName || !Number.isFinite(g) || g <= 0) {
      setMessage('请先选一种食物，并填一个大于 0 的克数。')
      return
    }
    const kcal = kcalFor(foodName, g)
    if (kcal === null) {
      setMessage('这种食物在成分表里没有数据，换一种再记。')
      return
    }
    const item: Item = { name: foodName, grams: Math.round(g), kcal }
    const meals = entry.meals.map((m) => (m.slot === slot ? { ...m, items: [...m.items, item] } : m))
    persist({ date, meals })
    setMessage(`已记入${slot}：${foodName} ${Math.round(g)} g，约 ${kcal} kcal。`)
    toast(`已记入 ${date === today ? '今天' : date}${slot}：${foodName} ${Math.round(g)} g · 约 ${kcal} kcal`, {
      actionLabel: '看今日对照',
      actionTo: `/analysis${date === today ? '' : `?date=${date}`}`,
    })
  }

  const updateGrams = (target: Slot, index: number, nextGrams: number) => {
    if (!Number.isFinite(nextGrams) || nextGrams <= 0) return
    const targetItem = entry.meals.find((m) => m.slot === target)?.items[index]
    let nextKcal = 0
    const meals = entry.meals.map((m) => {
      if (m.slot !== target) return m
      const items = m.items.map((it, i) => {
        if (i !== index) return it
        const gramsRounded = Math.round(nextGrams)
        const fromRef = kcalFor(it.name, gramsRounded)
        const scaled = it.grams > 0 ? Math.round((it.kcal * gramsRounded) / it.grams) : it.kcal
        nextKcal = fromRef ?? scaled
        return { ...it, grams: gramsRounded, kcal: nextKcal }
      })
      return { ...m, items }
    })
    persist({ date, meals })
    if (targetItem) {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
      toastTimer.current = window.setTimeout(() => {
        toast(`已更新「${targetItem.name}」为 ${Math.round(nextGrams)} g · 约 ${nextKcal} kcal`)
      }, 600)
    }
  }

  const removeItem = (target: Slot, index: number) => {
    const targetItem = entry.meals.find((m) => m.slot === target)?.items[index]
    const meals = entry.meals.map((m) => (m.slot === target ? { ...m, items: m.items.filter((_, i) => i !== index) } : m))
    persist({ date, meals })
    if (targetItem) {
      setMessage(`已从${target}删除「${targetItem.name}」。`)
      toast(`已删除「${targetItem.name}」，今日汇总已更新`)
    }
  }

  const copyYesterday = () => {
    const yesterday = getDiary(shiftDate(date, -1))
    if (!hasItems(yesterday)) {
      setMessage('前一天没有记录可以复制。')
      return
    }
    const meals = normalize(yesterday).meals.map((m) => ({ slot: m.slot, items: m.items.map((it) => ({ ...it })) }))
    persist({ date, meals })
    setMessage('已复制前一天的记录到这一天。')
    toast(`已把前一天的记录复制到 ${date}`)
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="饮食日记" title="饮食日记" lead="把今天吃了什么变成可汇总的记录。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，日记内容只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const previewKcal = Number.isFinite(Number(grams)) && Number(grams) > 0 ? kcalFor(foodName, Number(grams)) : null

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="饮食日记"
        title="饮食日记"
        lead="按日期记三餐：食物名、克数、能量。这一页与个性化分析共用同一天的记录与身体参考，记完就能看对照与缺口。"
        right={
          <Link className="btn btn--soft btn--sm" to={`/analysis?date=${date}`}>
            看这一天的个性化分析
          </Link>
        }
      />

      <DayModeSwitch date={date} active="diary" />

      <Notice tone="sand">{COPY.localOnly} 记录仅你自己可见。</Notice>

      <Section title="日期" sub={`累计记录 ${recordedDays} 天`}>
        <Card className="stack stack--sm">
          <div className="row row--between ana-datenav">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDate(shiftDate(date, -1))} aria-label="前一天">
              <Icon name="arrow-left" size={18} />
              前一天
            </button>
            <strong className="num" style={{ fontSize: 'var(--fs-h3)' }}>
              {date}
              {date === today ? ' · 今天' : ''}
            </strong>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDate(shiftDate(date, 1))} aria-label="后一天">
              后一天
              <Icon name="arrow-right" size={18} />
            </button>
          </div>

          <div className="week" role="group" aria-label="最近 7 天">
            {week.map((d, i) => (
              <button key={d} type="button" className="week__day week__day--link" aria-pressed={d === date} onClick={() => setDate(d)}>
                <span className={`week__dot${weekHas[i] ? ' is-on' : ''}`}>{shortDate(d).split('/')[1]}</span>
                <span>{shortDate(d)}</span>
              </button>
            ))}
          </div>
          <p className="tiny">实心点表示那天有记录。点日期可以切换。</p>
          {date !== today ? (
            <div>
              <button type="button" className="link-btn" onClick={() => setDate(today)}>
                回到今天
              </button>
            </div>
          ) : null}
        </Card>
      </Section>

      <Section title="今日汇总" sub="点汇总可以跳到个性化分析">
        <Card className="stack stack--sm">
          <div className="u4-rows">
            <div className="u4-row">
              <span className="u4-row__k">能量</span>
              <span className="u4-row__v">{totals.kcal} kcal</span>
              <span className="u4-row__note">共 {totals.items} 条记录，按每条记录的能量相加。</span>
            </div>
            <div className="u4-row">
              <span className="u4-row__k">蛋白质 / 脂肪 / 碳水</span>
              <span className="u4-row__v">
                {totals.protein === null ? '未提供' : `${fmt(totals.protein)} / ${fmt(totals.fat)} / ${fmt(totals.carb)} g`}
              </span>
              <span className="u4-row__note">
                {totals.unmatched.length
                  ? `有 ${totals.unmatched.length} 项未匹配到成分数据（${totals.unmatched.join('、')}），未计入，不补 0。`
                  : '按食物成分表每 100 g 换算。'}
              </span>
            </div>
            <div className="u4-row">
              <span className="u4-row__k">钠</span>
              <span className="u4-row__v">{totals.sodium === null ? '未提供' : `${totals.sodium} mg`}</span>
              <span className="u4-row__note">来源：{foodReferenceSource} <SourceBadge kind="ref" /></span>
            </div>
          </div>
          <div className="btn-row">
            <Link className="btn btn--primary btn--sm" to={`/analysis?date=${date}`}>
              看这一天的对照
              <Icon name="arrow-right" size={18} />
            </Link>
            <button type="button" className="btn btn--ghost btn--sm" onClick={copyYesterday}>
              复制前一天
            </button>
          </div>
        </Card>
      </Section>

      <Section title="小据对照速览" sub="与个性化分析共用同一天的记录与目标">
        <Card className="stack stack--sm diary-preview">
          {!profile || !analysisPreview ? (
            <div className="stack stack--sm">
              <p className="muted" style={{ margin: 0 }}>
                填好身高体重，就能把这一天的摄入与你的参考目标逐项对照，并算出缺口和可以补的食物。
              </p>
              <div className="btn-row">
                <Link className="btn btn--primary btn--sm" to="/profile">
                  去身体档案
                </Link>
                <Link className="btn btn--soft btn--sm" to={`/analysis?date=${date}`}>
                  打开个性化分析
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="diary-preview__head">
                <div className="diary-preview__mascot" aria-hidden="true">
                  <Mascot pose="think" size={64} />
                </div>
                <div className="diary-preview__lead">
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <span className="tag tag--moss">小据即时解读</span>
                    <span className="tag tag--plain">与个性化分析同源</span>
                  </div>
                  <h2 className="diary-preview__headline">{analysisPreview.headline}</h2>
                  <p className="diary-preview__summary">{analysisPreview.summary}</p>
                </div>
              </div>

              <div className="diary-glance">
                {analysisRows
                  .filter((r) => ['energy', 'protein', 'fiber', 'sodium'].includes(r.key))
                  .map((r) => (
                    <div key={r.key} className="diary-glance__item">
                      <div className="row row--between">
                        <span>{r.name}</span>
                        <span className="tiny num">
                          {r.intakeText} / {r.targetText}
                        </span>
                      </div>
                      {r.fillPct !== null ? (
                        <div className="bar" role="img" aria-label={`${r.name} 已摄入占参考目标 ${Math.round(r.fillPct)}%`}>
                          <div className="bar__fill" style={{ width: `${r.fillPct}%` }} />
                          {r.markPct !== null ? <span className="bar__mark" style={{ left: `${Math.min(100, r.markPct)}%` }} /> : null}
                        </div>
                      ) : null}
                      <span className="tiny">{r.gapText}</span>
                    </div>
                  ))}
              </div>

              {day.items > 0 && analysisPreview.insights.length ? (
                <ul className="diary-preview__insights">
                  {analysisPreview.insights.slice(0, 2).map((it) => (
                    <li key={it.title}>
                      <strong>{it.title}</strong>：{it.text}
                    </li>
                  ))}
                </ul>
              ) : null}

              {day.items > 0 && gapSuggestions.length ? (
                <div className="diary-preview__gaps">
                  {gapSuggestions.slice(0, 2).map((s) => {
                    const food = s.items[0]
                    if (!food) return null
                    return (
                      <div key={s.key} className="diary-preview__gap">
                        <span>
                          <strong>{s.name}</strong> 还差约 {s.gap} {s.unit} · 参考 {food.name} {food.grams} g（约 {food.kcal} kcal）
                        </span>
                        <button type="button" className="btn btn--soft btn--sm" onClick={() => appendSnack(food.name, food.grams, food.kcal)}>
                          记入加餐
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : day.items > 0 ? (
                <p className="tiny" style={{ margin: 0 }}>
                  这一天的已有记录没有明显缺口；完整对照与饮食结构可到个性化分析查看。
                </p>
              ) : (
                <p className="tiny" style={{ margin: 0 }}>
                  记下第一餐后，这里会按参考目标给出缺口与可补的食物份量。
                </p>
              )}

              <div className="diary-preview__actions">
                <Link className="btn btn--primary btn--sm" to={`/analysis?date=${date}`}>
                  看完整分析与缺口清单
                  <Icon name="arrow-right" size={16} />
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/profile">
                  改身体档案
                </Link>
              </div>
            </>
          )}
        </Card>
      </Section>

      {message ? (
        <Notice tone="moss">
          {message}
        </Notice>
      ) : null}

      <Section title="四餐记录" sub="改克数后能量同步换算；删除只影响这一天">
        {totals.items ? (
          <div className="diary-meals">
            {entry.meals.map((meal) => (
              <Card key={meal.slot} className="stack stack--sm">
                <div className="row row--between">
                  <h2 className="card__title">{meal.slot}</h2>
                  <span className="tiny num">{meal.items.reduce((s, it) => s + it.kcal, 0)} kcal</span>
                </div>
                {meal.items.length ? (
                  <div>
                    {meal.items.map((it, i) => (
                      <div key={`${it.name}-${i}`} className="diary-item">
                        <span className="diary-item__name">{it.name}</span>
                        <span className="diary-item__kcal">{it.kcal} kcal</span>
                        <span className="diary-item__sub">
                          {it.grams} g
                          {matchFood(it.name) ? '' : ' · 成分表无此食物，营养素未提供'}
                        </span>
                        <div className="diary-item__tools">
                          <label className="tiny" htmlFor={`g-${meal.slot}-${i}`}>
                            克数
                          </label>
                          <input
                            id={`g-${meal.slot}-${i}`}
                            className="diary-item__grams"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={3000}
                            value={it.grams}
                            onChange={(e) => updateGrams(meal.slot, i, Number(e.target.value))}
                          />
                          <button type="button" className="link-btn" onClick={() => removeItem(meal.slot, i)}>
                            <Icon name="trash" size={16} />
                            删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="tiny">这一餐还没有记录。</p>
                )}
              </Card>
            ))}
          </div>
        ) : (
          <Card className="stack">
            <EmptyState
              art="board"
              title="这一天还没有记录"
              text="在下面选一种食物、填克数，记下第一餐。"
              actions={
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => document.getElementById('diary-add')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  记第一餐
                </button>
              }
            />
            <div className="stack stack--sm">
              <p className="tiny">示例：一天可以这样记（示例数据，非你的记录） <SourceBadge kind="demo" /></p>
              <div className="grid grid--3">
                {DEMO_MEALS.map((dm) => {
                  const r = recipes.find((x) => x.id === dm.recipeId)
                  if (!r) return null
                  return (
                    <div key={dm.recipeId} className="card card--flat stack stack--sm" style={{ padding: 12 }}>
                      <div className="row row--between">
                        <strong>{dm.slot}</strong>
                        <SourceBadge kind="demo" />
                      </div>
                      <span className="muted">{r.name}</span>
                      <span className="tiny">
                        {r.ingredients.map((i) => `${i.name} ${i.g} g`).join('、')}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </Card>
        )}
      </Section>

      <Section title="快速添加" sub="从成分表里选食物，点选就能带入能量与营养" id="diary-add">
        <Card className="stack">
          <Field label="餐次">
            <Segmented value={slot} ariaLabel="餐次" options={SLOTS.map((s) => ({ value: s, label: s }))} onChange={setSlot} />
          </Field>
          <div className="diary-add">
            <Field label="食物" htmlFor="d-food">
              <select id="d-food" className="select" value={foodName} onChange={(e) => setFoodName(e.target.value)}>
                {foodReference.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}（{f.energyKcal} kcal/100 g）
                  </option>
                ))}
              </select>
            </Field>
            <Field label="克数（g）" htmlFor="d-grams" hint={previewKcal === null ? '成分表无数据' : `约 ${previewKcal} kcal`}>
              <input
                id="d-grams"
                className="input num"
                type="number"
                inputMode="numeric"
                min={1}
                max={3000}
                value={grams}
                onChange={(e) => setGrams(e.target.value)}
              />
            </Field>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={addItem}>
              <Icon name="plus" size={18} />
              记入{slot}
            </button>
            <Link className="btn btn--soft" to="/cook">
              从来做菜加一餐
            </Link>
            <Link className="btn btn--ghost" to="/foods">
              去食物库查成分
            </Link>
          </div>
          <p className="tiny">能量按 {foodReferenceSource} 每 100 g 换算 <SourceBadge kind="ref" />，作为食物参考值展示。</p>
        </Card>
      </Section>

      <Card className="card--sunken">
        <MascotNote pose="write" text="记下来只是为了汇总和对照；成分表里没有的食物，我会写「未提供」，不会替它补一个 0。" />
      </Card>

      <Disclaimer kind="user" />
    </div>
  )
}
