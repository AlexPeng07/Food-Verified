import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u4.css'
import '../../styles/analysis.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { getDiary, listDiaryDates, listLists, saveDiary, saveLists, todayStr } from '../../lib/models'
import { foodReferenceSource, JUDGE_DATE, profileTargets } from '../../lib/seed'
import { storageAvailable, uid, writeKV } from '../../lib/store'
import {
  buildAnalyzePayload,
  buildGapSuggestions,
  buildRows,
  buildWeekStats,
  fmtNum,
  localAnalysis,
  summarizeDay,
  type AnalysisProfile,
  type AnalyzePayload,
  type AnalyzeResult,
} from '../../lib/analysis'
import { requestAnalysis } from '../../lib/analyzeService'
import { shiftDate, shortDate } from './DiaryPage'
import { calcProfile, currentMember, EMPTY_EXTRA, readExtra } from './ProfilePage'

/**
 * 个性化分析 `/analysis` —— 09 §2.32
 * 把「今天吃了什么」与身体参考放在一张卡上：逐项对照、饮食结构、缺口清单与本周小结；
 * 小据先在本机即时生成解读，再由 /api/analyze 用 DeepSeek 实时替换为更贴合当天记录的解读，并支持追问。
 */

const SUGGESTED_QUESTIONS = ['晚餐怎么搭配？', '蛋白质怎么补？', '钠主要来自哪里？']

interface AnswerState {
  q: string
  text: string
  source: 'ai' | 'local'
}

export default function AnalysisPage() {
  const [params, setParams] = useSearchParams()
  const dateParam = params.get('date')
  const today = todayStr()
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today

  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const [message, setMessage] = useState('')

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

  const entry = useMemo(() => getDiary(date), [date, tick])
  const day = useMemo(() => summarizeDay(entry), [entry])
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6)), [date])
  const weekDays = useMemo(() => weekDates.map((d) => summarizeDay(getDiary(d))), [weekDates, tick])
  const weekStats = useMemo(
    () => buildWeekStats(weekDays, profile?.sodiumMax ?? profileTargets.macros.sodiumMg),
    [weekDays, profile],
  )
  const rows = useMemo(() => (profile ? buildRows(day, profile) : []), [day, profile])
  const suggestions = useMemo(() => buildGapSuggestions(rows), [rows])
  const payload = useMemo<AnalyzePayload | null>(
    () => (profile ? buildAnalyzePayload(profile, day, weekStats) : null),
    [profile, day, weekStats],
  )
  const localResult = useMemo<AnalyzeResult | null>(() => (payload ? localAnalysis(payload) : null), [payload])

  const [ai, setAi] = useState<{ result: AnalyzeResult; source: 'local' | 'ai' } | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [answer, setAnswer] = useState<AnswerState | null>(null)
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const aiSeqRef = useRef(0)
  const askSeqRef = useRef(0)

  useEffect(() => {
    if (!payload || !localResult) {
      setAi(null)
      setAiLoading(false)
      setAnswer(null)
      return
    }
    const seq = ++aiSeqRef.current
    askSeqRef.current += 1
    setAi({ result: localResult, source: 'local' })
    setAiLoading(true)
    setAnswer(null)
    setAsking(false)
    requestAnalysis(payload)
      .then((res) => {
        if (seq !== aiSeqRef.current) return
        if (res.ok && res.source === 'ai') setAi({ result: res.result, source: 'ai' })
        setAiLoading(false)
      })
      .catch(() => {
        if (seq === aiSeqRef.current) setAiLoading(false)
      })
    return () => {
      aiSeqRef.current += 1
    }
  }, [payload, localResult])

  const regenerate = async () => {
    if (!payload) return
    const seq = ++aiSeqRef.current
    setAiLoading(true)
    try {
      const res = await requestAnalysis(payload, { refresh: true })
      if (seq !== aiSeqRef.current) return
      if (res.ok && res.source === 'ai') setAi({ result: res.result, source: 'ai' })
    } finally {
      if (seq === aiSeqRef.current) setAiLoading(false)
    }
  }

  const askQuestion = async (raw: string) => {
    const q = raw.trim().slice(0, 120)
    if (!q || !payload) return
    setQuestion(q)
    setAsking(true)
    const seq = ++askSeqRef.current
    const full: AnalyzePayload = { ...payload, question: q }
    const localText = localAnalysis(full).answer ?? ''
    try {
      const res = await requestAnalysis(full)
      if (seq !== askSeqRef.current) return
      if (res.ok && res.source === 'ai' && res.result.answer) {
        setAnswer({ q, text: res.result.answer, source: 'ai' })
      } else {
        setAnswer({ q, text: localText, source: 'local' })
      }
    } catch {
      if (seq === askSeqRef.current) setAnswer({ q, text: localText, source: 'local' })
    } finally {
      if (seq === askSeqRef.current) setAsking(false)
    }
  }

  const submitQuestion = (e: FormEvent) => {
    e.preventDefault()
    void askQuestion(question)
  }

  const setDate = (next: string) => {
    const p = new URLSearchParams(params)
    if (next === today) p.delete('date')
    else p.set('date', next)
    setParams(p, { replace: true })
    setMessage('')
  }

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
      </div>
    )
  }

  const maxKcal = Math.max(calc?.energy ?? 0, ...weekDays.map((d) => d.kcal), 1)
  const aiResult = ai?.result ?? localResult
  const aiSource = ai?.source ?? 'local'

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="个性化分析"
        title="个性化分析"
        lead="把这一天的饮食记录与身体参考并排看：小据先给出本机解读，再结合记录实时生成更具体的分析和搭配建议。"
        right={
          <Link className="btn btn--soft btn--sm" to="/profile">
            改身体档案
          </Link>
        }
      />

      <Notice tone="sand">{COPY.localOnly} 记录与档案都只在这台设备上，AI 解读只发送汇总数字。</Notice>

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
            {weekDates.map((d, i) => (
              <button key={d} type="button" className="week__day week__day--link" aria-pressed={d === date} onClick={() => setDate(d)}>
                <span className={`week__dot${weekDays[i].items ? ' is-on' : ''}`}>{shortDate(d).split('/')[1]}</span>
                <span>{shortDate(d)}</span>
              </button>
            ))}
          </div>
        </Card>
      </Section>

      {!member || !calc || !profile || !aiResult ? (
        <Card>
          <EmptyState
            art="box"
            title="还没有身体档案"
            text="填好身高和体重，就能生成每日参考，开始记录与对照。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/profile">
                去身体档案
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Section title="小据 AI 解读" sub="结合身体参考与当天记录实时生成，可追问、可换一版">
            <Card className="ana-ai stack stack--sm">
              <div className="ana-ai__head">
                <div className="ana-ai__mascot" aria-hidden="true">
                  <Mascot pose="think" size={72} />
                </div>
                <div className="ana-ai__lead">
                  <div className="ana-ai__meta">
                    <span className="tag tag--moss">实时解读</span>
                    <span className="tag tag--plain">{aiSource === 'ai' ? 'DeepSeek 生成' : '本机即时生成'}</span>
                    {aiLoading ? <span className="ana-ai__sync">正在结合记录更新…</span> : null}
                  </div>
                  <h2 className="ana-ai__headline">{aiResult.headline}</h2>
                  <p className="ana-ai__summary">{aiResult.summary}</p>
                </div>
              </div>

              <ul className="ana-ai__list">
                {aiResult.insights.map((it, i) => (
                  <li key={`${it.title}-${i}`} className="ana-ai__item">
                    <span className="ana-ai__num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <strong>{it.title}</strong>
                      <p>{it.text}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="ana-ai__actions">
                {aiResult.actions.map((a) => (
                  <Link key={a.to} className="btn btn--soft btn--sm" to={a.to}>
                    {a.label}
                    <Icon name="arrow-right" size={16} />
                  </Link>
                ))}
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => void regenerate()} disabled={aiLoading}>
                  {aiLoading ? '更新中…' : '换一版'}
                </button>
              </div>

              <form className="ana-ai__ask" role="form" onSubmit={submitQuestion}>
                <label className="sr-only" htmlFor="ana-ask">
                  追问小据
                </label>
                <input
                  id="ana-ask"
                  className="input"
                  type="text"
                  value={question}
                  maxLength={120}
                  placeholder="问问小据：晚餐怎么搭配？"
                  onChange={(e) => setQuestion(e.target.value)}
                />
                <button type="submit" className="btn btn--primary btn--sm" disabled={asking || !question.trim() || !payload}>
                  {asking ? '整理中…' : '问小据'}
                </button>
              </form>
              {day.items > 0 ? (
                <div className="chiprow">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button key={q} type="button" className="filter" disabled={asking} onClick={() => void askQuestion(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              ) : null}

              {answer ? (
                <div className="ana-ai__answer" role="status">
                  <span className="tag tag--moss">{answer.source === 'ai' ? '小据回答' : '本机回答'}</span>
                  <p className="ana-ai__q">问：{answer.q}</p>
                  <p>{answer.text}</p>
                </div>
              ) : null}

              <p className="tiny ana-ai__foot">
                只发送身体参考与当天汇总数字，不包含姓名等个人信息；数值来自本机日记与食物成分表，AI 内容实时整理。
              </p>
            </Card>
          </Section>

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
              {day.unmatched.length ? (
                <p className="tiny">有 {day.unmatched.length} 项不在精选成分表里（{day.unmatched.join('、')}），这些未计入营养汇总；换用成分表里的食物会自动纳入。</p>
              ) : null}
              <p className="tiny">
                参考值来源：{profileTargets.sources.join('、')}；成分数据来源：{foodReferenceSource}。添加糖可按包装上的声称与标示对照：
                <Link className="link-btn" to="/claims">
                  看声称条件
                </Link>
              </p>
            </Card>
          </Section>

          {message ? <Notice tone="moss">{message}</Notice> : null}

          {day.items > 0 ? (
            <Section title="今日饮食结构" sub="餐次分布与主要能量、钠来源">
              <Card className="stack stack--sm">
                <div className="ana-struct">
                  <div className="ana-struct__block">
                    <h3 className="ana-struct__title">餐次分布</h3>
                    <div className="ana-meals">
                      {day.meals.map((m) => (
                        <div key={m.slot} className="ana-meal">
                          <span className="ana-meal__slot">{m.slot}</span>
                          <span className="ana-meal__bar" aria-hidden="true">
                            <span className="ana-meal__fill" style={{ width: `${Math.round(m.share * 100)}%` }} />
                          </span>
                          <span className="ana-meal__val num">
                            {m.kcal} kcal · {Math.round(m.share * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="ana-struct__block">
                    <h3 className="ana-struct__title">主要能量来源</h3>
                    {day.topEnergy.length ? (
                      <ol className="ana-src-list">
                        {day.topEnergy.map((t, i) => (
                          <li key={`${t.name}-${i}`}>
                            <span>{t.name}</span>
                            <b className="num">
                              {t.kcal} kcal · {Math.round(t.share * 100)}%
                            </b>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="tiny">再记一餐后，这里会列出主要的能量来源。</p>
                    )}
                    {day.topSodium.length ? (
                      <>
                        <h3 className="ana-struct__title" style={{ marginTop: 10 }}>
                          主要钠来源
                        </h3>
                        <div className="chiprow">
                          {day.topSodium.map((t, i) => (
                            <span key={`${t.name}-${i}`} className="tag tag--plain">
                              {t.name} · {t.mg} mg
                            </span>
                          ))}
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              </Card>
            </Section>
          ) : null}

          <Section title="缺口清单" sub="按参考差额排序，给出食物类别与克数">
            {suggestions.length ? (
              <div className="stack">
                {suggestions.map((s) => (
                  <div key={s.key} className="ana-gap">
                    <div className="ana-gap__title">
                      {s.name}还差 {s.gap} {s.unit}
                    </div>
                    <div className="stack stack--sm">
                      {s.items.map((it) => (
                        <div key={it.name} className="ana-suggest">
                          <div className="ana-suggest__head">
                            <strong>{it.name}</strong>
                            <span className="num">{it.grams} g</span>
                          </div>
                          <span className="tiny">
                            每 100 g 含 {s.name} {fmtNum(it.per100)} {s.unit} · 这份约 {it.kcal} kcal <SourceBadge kind="ref" />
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
                    {s.key === 'fiber' ? <p className="tiny">膳食纤维按常见 100 g 一份给出参考，方便直接放进一餐。</p> : null}
                    <p className="tiny">给出食物类别与克数，数值来自 {foodReferenceSource}。</p>
                  </div>
                ))}
              </div>
            ) : (
              <Card>
                <EmptyState
                  art="card"
                  title={day.items ? '这一天的记录没有缺口' : '记一餐后更新'}
                  text={
                    day.items
                      ? '已记录的量都在参考区间内，或者记录的食物还没有匹配到成分数据。'
                      : '这一天还没有记录，先去饮食日记记一餐，小据就能算出你的缺口清单。'
                  }
                  actions={
                    <Link className="btn btn--primary btn--sm" to={`/diary?date=${date}`}>
                      去饮食日记
                    </Link>
                  }
                />
              </Card>
            )}
          </Section>

          <Section title="本周趋势" sub="最近 7 天的记录能量与小结">
            <Card className="stack stack--sm">
              <div className="ana-weekstats">
                <div>
                  <span>记录天数</span>
                  <b className="num">{weekStats.recordedDays} 天</b>
                </div>
                <div>
                  <span>日均能量</span>
                  <b className="num">{weekStats.avgKcal !== null ? `${weekStats.avgKcal} kcal` : '—'}</b>
                </div>
                <div>
                  <span>日均蛋白质</span>
                  <b className="num">{weekStats.avgProtein !== null ? `${weekStats.avgProtein} g` : '—'}</b>
                </div>
                <div>
                  <span>钠在参考内</span>
                  <b className="num">{weekStats.sodiumDays ? `${weekStats.sodiumInDays}/${weekStats.sodiumDays} 天` : '—'}</b>
                </div>
              </div>
              <div className="ana-trend" role="group" aria-label="最近 7 天能量">
                {weekDates.map((d, i) => {
                  const t = weekDays[i]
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
                柱高按本周最大值等比；{calc.energy ? `个性化参考目标 ${calc.energy} kcal/天。` : '当前按通用参考对照。'}日均值只按有记录的天数计算。
              </p>
            </Card>
          </Section>
        </>
      )}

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
    </div>
  )
}
