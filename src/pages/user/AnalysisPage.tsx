import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u4.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { getDiary, listDiaryDates, listLists, saveDiary, saveLists, todayStr, type DiaryEntry } from '../../lib/models'
import { foodReference, foodReferenceSource, JUDGE_DATE, profileTargets } from '../../lib/seed'
import { storageAvailable, uid, writeKV } from '../../lib/store'
import { foodRoot, matchFood } from './CookPage'
import { shiftDate, shortDate } from './DiaryPage'
import { calcProfile, currentMember, fmt, readExtra } from './ProfilePage'

/**
 * 个性化分析 `/analysis` —— 09 §2.32
 * 把「今天吃了什么」与参考目标放在一张卡上；只做差额与参考区间对照，
 * 不出现「超标 / 建议少吃」这类判断，不给诊断。
 */

type NutrientKey = 'energy' | 'protein' | 'fat' | 'carb'

interface Row {
  key: string
  name: string
  unit: string
  targetText: string
  intakeText: string
  gapText: string
  fillPct: number | null
  markPct: number | null
  gap: number | null
  rel: number
  nutrient: NutrientKey | null
}

interface Totals {
  kcal: number
  items: number
  protein: number | null
  fat: number | null
  carb: number | null
  sodium: number | null
  unmatched: string[]
}

function sumEntry(entry: DiaryEntry): Totals {
  let kcal = 0
  let protein = 0
  let fat = 0
  let carb = 0
  let sodium = 0
  let matched = 0
  let items = 0
  const unmatched: string[] = []
  for (const meal of entry.meals) {
    for (const it of meal.items) {
      items += 1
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
    items,
    protein: matched ? Number(protein.toFixed(1)) : null,
    fat: matched ? Number(fat.toFixed(1)) : null,
    carb: matched ? Number(carb.toFixed(1)) : null,
    sodium: matched ? Math.round(sodium) : null,
    unmatched,
  }
}

const SUGGEST_ROOTS: Record<NutrientKey, string[]> = {
  energy: ['1', '2'],
  protein: ['3', '8', '9', '10', '11', '12'],
  fat: ['7', '19'],
  carb: ['1', '2'],
}

const NUTRIENT_FIELD: Record<NutrientKey, 'energyKcal' | 'protein' | 'fat' | 'carb'> = {
  energy: 'energyKcal',
  protein: 'protein',
  fat: 'fat',
  carb: 'carb',
}

const NUTRIENT_NAME: Record<NutrientKey, string> = { energy: '能量', protein: '蛋白质', fat: '脂肪', carb: '碳水化合物' }
const NUTRIENT_UNIT: Record<NutrientKey, string> = { energy: 'kcal', protein: 'g', fat: 'g', carb: 'g' }

function round5(v: number): number {
  return Math.max(5, Math.round(v / 5) * 5)
}

export default function AnalysisPage() {
  const [params, setParams] = useSearchParams()
  const dateParam = params.get('date')
  const today = todayStr()
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today

  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const [message, setMessage] = useState<string>('')

  const member = useMemo(() => currentMember(), [])
  const calc = useMemo(() => (member ? calcProfile(member, readExtra(member.id)) : null), [member])

  const entry = useMemo(() => getDiary(date), [date, tick])
  const totals = useMemo(() => sumEntry(entry), [entry])
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6)), [date])
  const weekTotals = useMemo(() => week.map((d) => sumEntry(getDiary(d))), [week, tick])

  const setDate = (next: string) => {
    const p = new URLSearchParams(params)
    if (next === today) p.delete('date')
    else p.set('date', next)
    setParams(p, { replace: true })
    setMessage('')
  }

  const rows: Row[] = useMemo(() => {
    const out: Row[] = []
    const macros = profileTargets.macros

    const energyTarget = calc?.energy ?? null
    out.push({
      key: 'energy',
      name: '能量',
      unit: 'kcal',
      targetText: energyTarget === null ? '仅参考值' : `${energyTarget} kcal`,
      intakeText: `${totals.kcal} kcal`,
      gapText:
        energyTarget === null
          ? '没有个性化能量目标，只显示已摄入。'
          : totals.kcal <= energyTarget
            ? `还可摄入 ${energyTarget - totals.kcal} kcal`
            : `超出参考目标 ${totals.kcal - energyTarget} kcal（仅提示）`,
      fillPct: energyTarget ? Math.min(100, (totals.kcal / energyTarget) * 100) : null,
      markPct: energyTarget ? 100 : null,
      gap: energyTarget === null ? null : energyTarget - totals.kcal,
      rel: energyTarget ? (energyTarget - totals.kcal) / energyTarget : 0,
      nutrient: 'energy',
    })

    const macroRow = (key: NutrientKey, intake: number | null, range: [number, number] | null, pctText: string) => {
      const [lo, hi] = range ?? [0, 0]
      const gap = intake !== null && range ? lo - intake : null
      out.push({
        key,
        name: NUTRIENT_NAME[key],
        unit: 'g',
        targetText: range ? `${lo}–${hi} g` : `供能比 ${pctText}`,
        intakeText: intake === null ? '未提供' : `${fmt(intake)} g`,
        gapText:
          intake === null
            ? '没有可换算的成分数据，不补 0。'
            : !range
              ? '需要能量参考值才能折算克数。'
              : intake < lo
                ? `还差 ${fmt(lo - intake)} g`
                : intake > hi
                  ? `高出上限 ${fmt(intake - hi)} g（仅提示）`
                  : '在参考区间内',
        fillPct: intake !== null && hi > 0 ? Math.min(100, (intake / hi) * 100) : null,
        markPct: range && hi > 0 ? (lo / hi) * 100 : null,
        gap,
        rel: gap !== null && lo > 0 ? gap / lo : 0,
        nutrient: key,
      })
    }

    macroRow('protein', totals.protein, calc?.protein ?? null, `${macros.proteinPct.join('–')}%`)
    macroRow('fat', totals.fat, calc?.fat ?? null, `${macros.fatPct.join('–')}%`)
    macroRow('carb', totals.carb, calc?.carb ?? null, `${macros.carbPct.join('–')}%`)

    const sodiumMax = macros.sodiumMg
    out.push({
      key: 'sodium',
      name: '钠',
      unit: 'mg',
      targetText: `≤ ${sodiumMax} mg`,
      intakeText: totals.sodium === null ? '未提供' : `${totals.sodium} mg`,
      gapText:
        totals.sodium === null
          ? '没有可换算的成分数据，不补 0。'
          : totals.sodium <= sodiumMax
            ? `距上限还有 ${sodiumMax - totals.sodium} mg`
            : `超出参考上限 ${totals.sodium - sodiumMax} mg（仅提示）`,
      fillPct: totals.sodium === null ? null : Math.min(100, (totals.sodium / sodiumMax) * 100),
      markPct: 100,
      gap: null,
      rel: 0,
      nutrient: null,
    })

    out.push({
      key: 'addedSugar',
      name: '添加糖',
      unit: 'g',
      targetText: calc?.addedSugarMax ? `≤ ${calc.addedSugarMax} g` : `≤ ${macros.addedSugarPctMax}% 能量`,
      intakeText: '未提供',
      gapText: '日记与食物成分表都不含添加糖数据，无法计算，不补 0。',
      fillPct: null,
      markPct: null,
      gap: null,
      rel: 0,
      nutrient: null,
    })

    return out
  }, [calc, totals])

  const gaps = useMemo(
    () =>
      rows
        .filter((r) => r.gap !== null && r.gap > 0 && r.nutrient)
        .sort((a, b) => b.rel - a.rel),
    [rows],
  )

  const suggestions = useMemo(() => {
    const out: { key: NutrientKey; gap: number; items: { name: string; grams: number; per100: number; kcal: number; fuzzy: boolean }[] }[] = []
    for (const g of gaps) {
      const n = g.nutrient as NutrientKey
      const field = NUTRIENT_FIELD[n]
      const pool = foodReference
        .filter((f) => SUGGEST_ROOTS[n].includes(foodRoot(f.category)))
        .sort((a, b) => (b[field] as number) - (a[field] as number))
        .slice(0, 3)
      out.push({
        key: n,
        gap: Math.round(g.gap ?? 0),
        items: pool.map((f) => {
          const per100 = f[field] as number
          const grams = round5(((g.gap ?? 0) / per100) * 100)
          return { name: f.name, grams, per100, kcal: Math.round((f.energyKcal * grams) / 100), fuzzy: false }
        }),
      })
    }
    return out
  }, [gaps])

  const addFoodToList = (name: string, grams: number) => {
    const lists = listLists()
    const listName = '缺口清单'
    const item = { id: uid(), name: `${name} ${grams} g`, done: false }
    const existing = lists.find((l) => l.name === listName)
    if (existing) saveLists(lists.map((l) => (l.name === listName ? { ...l, items: [...l.items, item] } : l)))
    else saveLists([{ id: uid(), name: listName, items: [item] }, ...lists])
    setMessage(`已把「${name} ${grams} g」加入本机清单「${listName}」。`)
  }

  const addFoodToDiary = (name: string, grams: number, kcal: number) => {
    const current = getDiary(date)
    const meals = current.meals.map((m) => ({ ...m, items: [...m.items] }))
    const snack = meals.find((m) => m.slot === '加餐')
    if (snack) snack.items.push({ name, grams, kcal })
    else meals.push({ slot: '加餐', items: [{ name, grams, kcal }] })
    saveDiary({ date, meals })
    const dates = listDiaryDates()
    if (!dates.includes(date)) writeKV('diary:dates', [date, ...dates].slice(0, 400))
    setTick((t) => t + 1)
    setMessage(`已把「${name} ${grams} g」记入 ${date} 的加餐，约 ${kcal} kcal。`)
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="个性化分析" title="个性化分析" lead="把今天吃了什么与参考目标放在一张卡上。" />
        <Card>
          <ErrorState
            title="这台设备暂时读不到本机存储"
            text="浏览器禁用了本地存储，分析结果只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const maxKcal = Math.max(calc?.energy ?? 0, ...weekTotals.map((t) => t.kcal), 1)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="个性化分析"
        title="个性化分析"
        lead="把这一天的记录与参考目标并排看：目标、已摄入、还差多少。只做对照，不做判定。"
        right={
          <Link className="btn btn--soft btn--sm" to="/profile">
            改身体档案
          </Link>
        }
      />

      <Notice tone="sand">{COPY.localOnly} 记录与档案都只在这台设备上。</Notice>

      <Section title="日期" sub={`判定基准日 ${JUDGE_DATE}`}>
        <Card className="stack stack--sm">
          <div className="row row--between ana-datenav">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDate(shiftDate(date, -1))}>
              <Icon name="arrow-left" size={18} />
              前一天
            </button>
            <strong className="num" style={{ fontSize: 'var(--fs-h3)' }}>
              {date}
              {date === today ? ' · 今天' : ''}
            </strong>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDate(shiftDate(date, 1))}>
              后一天
              <Icon name="arrow-right" size={18} />
            </button>
          </div>
          <div className="week" role="group" aria-label="最近 7 天">
            {week.map((d, i) => (
              <button key={d} type="button" className="week__day week__day--link" aria-pressed={d === date} onClick={() => setDate(d)}>
                <span className={`week__dot${weekTotals[i].items ? ' is-on' : ''}`}>{shortDate(d).split('/')[1]}</span>
                <span>{shortDate(d)}</span>
              </button>
            ))}
          </div>
        </Card>
      </Section>

      {!member || !calc ? (
        <Card>
          <EmptyState
            art="box"
            title="还没有身体档案"
            text="填好身高、体重和年龄，才能把记录与参考目标对照。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/profile">
                去身体档案
              </Link>
            }
          />
        </Card>
      ) : (
        <Section title="今日对照" sub={`${member.label} · 目标来自身体档案的参考值`}>
          <Card className="stack stack--sm">
            <div className="row row--between">
              <h2 className="card__title">{date}</h2>
              <SourceBadge kind="ref" />
            </div>
            <div>
              {rows.map((r) => (
                <div key={r.key} className="ana-row">
                  <div className="ana-row__head">
                    <span className="ana-row__name">{r.name}</span>
                    <span className="tiny">{r.targetText}</span>
                  </div>
                  {r.fillPct !== null ? (
                    <div className="bar" role="img" aria-label={`${r.name} 已摄入占参考目标 ${Math.round(r.fillPct)}%`}>
                      <div className="bar__fill" style={{ width: `${r.fillPct}%` }} />
                      {r.markPct !== null ? <span className="bar__mark" style={{ left: `${Math.min(100, r.markPct)}%` }} /> : null}
                    </div>
                  ) : null}
                  <div className="ana-row__nums">
                    <span>
                      目标 <b>{r.targetText}</b>
                    </span>
                    <span>
                      已摄入 <b>{r.intakeText}</b>
                    </span>
                    <span>{r.gapText}</span>
                  </div>
                </div>
              ))}
            </div>
            {totals.unmatched.length ? (
              <p className="tiny">未匹配到成分数据的记录：{totals.unmatched.join('、')}，对应营养素未计入。</p>
            ) : null}
            <p className="tiny">
              参考值来源：{profileTargets.sources.join('、')}；成分数据来源：{foodReferenceSource}。以上仅为对照，请咨询专业人士。
            </p>
          </Card>
        </Section>
      )}

      {message ? (
        <Notice tone="moss">
          {message}
        </Notice>
      ) : null}

      {member && calc ? (
        <Section title="缺口清单" sub="按差额排序，只列还可以补的部分">
          {gaps.length ? (
            <div className="stack">
              {suggestions.map((s) => (
                <div key={s.key} className="ana-gap">
                  <div className="ana-gap__title">
                    {NUTRIENT_NAME[s.key]}还差 {s.gap} {NUTRIENT_UNIT[s.key]}
                  </div>
                  {suggestions.length ? (
                    <div className="stack stack--sm">
                      {s.items.map((it) => (
                        <div key={it.name} className="ana-suggest">
                          <div className="ana-suggest__head">
                            <strong>{it.name}</strong>
                            <span className="num">{it.grams} g</span>
                          </div>
                          <span className="tiny">
                            每 100 g 含 {NUTRIENT_NAME[s.key]} {fmt(it.per100)} {NUTRIENT_UNIT[s.key]} · 这份约 {it.kcal} kcal <SourceBadge kind="ref" />
                          </span>
                          <div className="btn-row">
                            <button type="button" className="btn btn--soft btn--sm" onClick={() => addFoodToList(it.name, it.grams)}>
                              加入清单
                            </button>
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => addFoodToDiary(it.name, it.grams, it.kcal)}>
                              记一餐
                            </button>
                            <Link className="link-btn" to={`/foods?q=${encodeURIComponent(it.name)}`}>
                              看成分
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <p className="tiny">只给食物类别与克数，不推品牌；数值来自 {foodReferenceSource}，仅供参考。</p>
                </div>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState
                art="card"
                title={totals.items ? '这一天的记录没有缺口' : '记一餐后更新'}
                text={totals.items ? '已记录的量都在参考区间内，或者没有可对照的参考值。' : '这一天还没有记录，先去饮食日记记一餐。'}
                actions={
                  <Link className="btn btn--primary btn--sm" to={`/diary?date=${date}`}>
                    去饮食日记
                  </Link>
                }
              />
            </Card>
          )}
        </Section>
      ) : null}

      <Card className="card--sunken">
        <MascotNote pose="think" text="我只会算差额，不会说「该少吃」或「超标」。要调整饮食，请咨询专业人士。" />
      </Card>

      <Section title="本周趋势" sub="最近 7 天的记录能量">
        <Card className="stack stack--sm">
          <div className="ana-trend" role="group" aria-label="最近 7 天能量">
            {week.map((d, i) => {
              const t = weekTotals[i]
              const pct = t.items ? Math.max(4, Math.round((t.kcal / maxKcal) * 100)) : 0
              return (
                <button key={d} type="button" className="ana-trend__col" aria-pressed={d === date} onClick={() => setDate(d)}>
                  <span className="ana-trend__track">
                    <span className={`ana-trend__fill${t.items ? '' : ' is-empty'}`} style={{ height: `${pct}%` }} />
                  </span>
                  <span className="ana-trend__val">{t.items ? t.kcal : '—'}</span>
                  <span className="ana-trend__lab">{shortDate(d)}</span>
                </button>
              )
            })}
          </div>
          <p className="tiny">
            柱高按本周最大值等比；{calc?.energy ? `个性化参考目标 ${calc.energy} kcal/天。` : '还没有个性化能量目标。'}
          </p>
        </Card>
      </Section>

      <Section title="接下来">
        <div className="btn-row">
          <Link className="btn btn--primary" to={`/diary?date=${date}`}>
            去饮食日记
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link className="btn btn--soft" to="/profile">
            改身体档案
          </Link>
          <Link className="btn btn--ghost" to="/foods">
            去食物库
          </Link>
        </div>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
