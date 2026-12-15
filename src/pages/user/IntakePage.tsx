import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u2.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Bar, Card, Disclaimer, Notice, PageHead, Section } from '../../components/ui'
import { toast } from '../../components/Toast'
import { getIntake, listIntakeDates, saveIntake, todayStr, type IntakeRecord } from '../../lib/models'

const FIELDS: { key: keyof Omit<IntakeRecord, 'date'>; label: string; unit: string; step: number; hint: string }[] = [
  { key: 'waterMl', label: '饮水', unit: 'mL', step: 250, hint: '白水、茶都算，含糖饮料另记' },
  { key: 'fruitG', label: '水果', unit: 'g', step: 50, hint: '大致估重即可' },
  { key: 'vegG', label: '蔬菜', unit: 'g', step: 50, hint: '生重' },
  { key: 'saltG', label: '食盐', unit: 'g', step: 0.5, hint: '含酱油、酱料里的盐' },
  { key: 'oilG', label: '烹调油', unit: 'g', step: 5, hint: '全家用量按人均摊' },
]

function fmt(d: string): string {
  const [, m, day] = d.split('-')
  return `${Number(m)}/${Number(day)}`
}

function lastDays(n: number): string[] {
  const out: string[] = []
  const t = new Date()
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - i)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}

/**
 * 摄入记录 /intake —— 只记自己填的数值，与自己的过去比，不设外部目标
 */
export default function IntakePage() {
  const today = todayStr()
  const [date, setDate] = useState(today)
  const [record, setRecord] = useState<IntakeRecord>(() => getIntake(today))
  const [dates, setDates] = useState<string[]>(() => listIntakeDates())
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setRecord(getIntake(date))
    setSaved(false)
  }, [date])

  const week = useMemo(() => lastDays(7), [])
  const filled = useMemo(() => new Set(listIntakeDates()), [dates])

  const bump = (key: keyof Omit<IntakeRecord, 'date'>, delta: number) => {
    setRecord((prev) => {
      const next = { ...prev, [key]: Math.max(0, Number(((prev[key] as number) + delta).toFixed(1))) }
      return next
    })
    setSaved(false)
  }

  const persist = () => {
    saveIntake(record)
    setDates(listIntakeDates())
    setSaved(true)
    toast(`已保存 ${record.date} 的摄入记录`)
  }

  const history = useMemo(() => {
    return week
      .map((d) => ({ date: d, rec: d === date ? record : getIntake(d) }))
      .filter((x) => x.date !== date && listIntakeDates().includes(x.date) || x.date === date)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, record, dates, date])

  const avg = (key: keyof Omit<IntakeRecord, 'date'>) => {
    const vals = history.filter((h) => h.date !== date).map((h) => h.rec[key] as number).filter((v) => v > 0)
    if (!vals.length) return null
    return vals.reduce((a, b) => a + b, 0) / vals.length
  }

  const totals = FIELDS.reduce((s, f) => s + (record[f.key] as number), 0)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="摄入记录"
        title="今天吃了多少，自己记一下"
        lead="只记你填的数值，只跟你自己的过去比。不设外部目标，也不判断吃得对不对。"
        right={
          <button type="button" className="btn btn--soft btn--sm" onClick={() => setDate(today)}>
            回到今天
          </button>
        }
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">记录的意义在于看见自己的常态，而不是每天打卡。数值都是估的，能看趋势就够了。</p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="write" size={84} />
          </div>
        </div>
      </Card>

      <Section title="日期" sub="点一下切换日期；有记录的日期会标出来">
        <Card className="stack stack--sm">
          <div className="u2-week">
            {week.map((d) => (
              <button
                key={d}
                type="button"
                className={`u2-week__day${filled.has(d) ? ' is-on' : ''}`}
                aria-pressed={date === d}
                onClick={() => setDate(d)}
              >
                <span className="u2-week__dot">{Number(d.split('-')[2])}</span>
                {d === today ? '今天' : fmt(d)}
              </button>
            ))}
          </div>
          <div className="row row--between">
            <input className="input" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} aria-label="选择日期" style={{ maxWidth: 190 }} />
            <span className="tiny">{date === today ? '正在记录今天' : `正在补记 ${date}`}</span>
          </div>
        </Card>
      </Section>

      <Section title="五项数值" sub="用加减按钮或直接输入">
        <Card className="stack">
          {FIELDS.map((f) => {
            const v = record[f.key] as number
            const a = avg(f.key)
            return (
              <div key={f.key} className="stack stack--sm">
                <div className="row row--between">
                  <span className="field__label">
                    {f.label}
                    <span className="tiny">{f.hint}</span>
                  </span>
                  <span className="tiny">
                    {a === null ? '暂无过去记录可比' : `过去 7 天平均 ${a.toFixed(1)} ${f.unit}`}
                  </span>
                </div>
                <div className="u2-step">
                  <button type="button" className="u2-step__btn" aria-label={`减少${f.label}`} disabled={v <= 0} onClick={() => bump(f.key, -f.step)}>
                    <Icon name="minus" size={18} />
                  </button>
                  <input
                    className="u2-step__val input"
                    value={v}
                    inputMode="decimal"
                    aria-label={`${f.label}（${f.unit}）`}
                    onChange={(e) => {
                      const num = Number(e.target.value)
                      setRecord((prev) => ({ ...prev, [f.key]: Number.isNaN(num) ? 0 : Math.max(0, num) }))
                      setSaved(false)
                    }}
                  />
                  <button type="button" className="u2-step__btn" aria-label={`增加${f.label}`} onClick={() => bump(f.key, f.step)}>
                    <Icon name="plus" size={18} />
                  </button>
                  <span className="tiny" style={{ flex: 'none' }}>
                    {f.unit}
                  </span>
                </div>
                {a !== null && a > 0 ? <Bar value={(v / (a * 2)) * 100} mark={50} label={`${f.label} 与过去平均的对照`} /> : null}
              </div>
            )
          })}

          <div className="row row--between">
            <span className="tiny">条形满格 = 过去平均的 2 倍；竖线 = 过去平均。</span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" onClick={persist}>
                <Icon name="check" size={16} />
                保存这一天
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setRecord({ date, waterMl: 0, fruitG: 0, vegG: 0, saltG: 0, oilG: 0 })
                  setSaved(false)
                }}
              >
                清零
              </button>
            </div>
          </div>
          {saved ? <Notice tone="moss">已保存笔记。换浏览器就看不到这份记录。</Notice> : null}
          {totals === 0 ? <p className="tiny">这一天还没填任何数值。</p> : null}
        </Card>
      </Section>

      <Section title="最近 7 天" sub="逐项看趋势，不做评价">
        <Card className="stack">
          {dates.length === 0 && !saved ? (
            <EmptyState art="card" title="还没有保存过任何记录" text="先填今天，点“保存这一天”，这里就会有趋势。" />
          ) : (
            <>
              <div className="u2-tablewrap">
                <table className="u2-table">
                  <thead>
                    <tr>
                      <th scope="col">日期</th>
                      {FIELDS.map((f) => (
                        <th key={f.key} scope="col" className="num">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lastDays(7)
                      .slice()
                      .reverse()
                      .map((d) => {
                        const r = d === date ? record : getIntake(d)
                        const has = d === date || listIntakeDates().includes(d)
                        return (
                          <tr key={d} className={d === date ? 'is-on' : undefined}>
                            <th scope="row" style={{ fontWeight: 400 }}>
                              {fmt(d)}
                              {!has ? <span className="tiny" style={{ display: 'block' }}>未记录</span> : null}
                            </th>
                            {FIELDS.map((f) => (
                              <td key={f.key} className="num">
                                {has ? (r[f.key] as number) || '—' : '—'}
                              </td>
                            ))}
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
              <p className="tiny">只统计你保存过记录的日期。空着的格子表示那天没记。</p>
            </>
          )}
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn--ghost btn--sm" to="/diary">
            去饮食日记记三餐
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/analysis">
            看参考区间对照
          </Link>
        </div>
        <Notice tone="sand">
          本页不设外部目标值：每个人的情况差别很大，需要的量也不一样。想定目标可以看「身体档案」里的参考区间，或咨询营养师。
        </Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
