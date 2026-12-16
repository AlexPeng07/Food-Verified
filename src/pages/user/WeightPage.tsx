import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u2.css'
import '../../styles/u4.css'
import { Icon } from '../../components/Icons'
import { Mascot, MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import {
  getProfile,
  listWeightRecords,
  saveProfile,
  saveWeightRecords,
  todayStr,
  type WeightRecord,
} from '../../lib/models'
import { storageAvailable } from '../../lib/store'
import {
  formatDelta,
  memberWeightRecords,
  removeWeightRecord,
  summarizeWeights,
  upsertWeightRecord,
} from '../../lib/weightTrend'
import { calcProfile, currentMember, EMPTY_EXTRA, fmt, readExtra } from './ProfilePage'

type Range = '7' | '30' | 'all'

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: '7', label: '近 7 次' },
  { value: '30', label: '近 30 次' },
  { value: 'all', label: '全部' },
]

function shortDate(date: string): string {
  const [, m, d] = date.split('-')
  return `${Number(m)}/${Number(d)}`
}

function deltaTone(delta: number | null): 'moss' | 'ochre' | 'stone' {
  if (delta === null || Math.abs(delta) < 0.05) return 'stone'
  return delta > 0 ? 'ochre' : 'moss'
}

/** 体重折线图：只画点与线，悬停/读屏用每点的 title 提供日期与数值 */
function WeightChart({ records }: { records: WeightRecord[] }) {
  const W = 640
  const H = 200
  const PAD_L = 46
  const PAD_R = 20
  const PAD_T = 18
  const PAD_B = 30
  if (!records.length) return null

  const values = records.map((r) => r.weightKg)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(0.6, max - min)
  const lo = min - span * 0.22
  const hi = max + span * 0.22
  const innerW = W - PAD_L - PAD_R
  const innerH = H - PAD_T - PAD_B
  const x = (i: number) => PAD_L + (records.length === 1 ? innerW / 2 : (i / (records.length - 1)) * innerW)
  const y = (v: number) => PAD_T + (1 - (v - lo) / (hi - lo)) * innerH
  const points = records.map((r, i) => ({ ...r, x: x(i), y: y(r.weightKg) }))
  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const area = `${PAD_L},${PAD_T + innerH} ${line} ${points[points.length - 1].x.toFixed(1)},${PAD_T + innerH}`
  const gridVals = min === max ? [min] : [max, (min + max) / 2, min]
  const first = records[0]
  const last = records[records.length - 1]
  const mid = records.length > 2 ? records[Math.floor((records.length - 1) / 2)] : null

  return (
    <figure className="wt-chart">
      <svg
        className="wt-chart__svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`体重变化曲线：${records.length} 条记录，从 ${first.weightKg} kg 到 ${last.weightKg} kg`}
        preserveAspectRatio="xMidYMid meet"
      >
        {gridVals.map((v) => (
          <g key={v}>
            <line className="wt-chart__grid" x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} />
            <text className="wt-chart__axis" x={PAD_L - 8} y={y(v) + 4} textAnchor="end">
              {fmt(v)}
            </text>
          </g>
        ))}
        {points.length > 1 ? <polygon className="wt-chart__area" points={area} /> : null}
        {points.length > 1 ? <polyline className="wt-chart__line" points={line} fill="none" /> : null}
        {points.map((p, i) => (
          <circle
            key={p.id}
            className={`wt-chart__dot${i === points.length - 1 ? ' wt-chart__dot--last' : ''}`}
            cx={p.x}
            cy={p.y}
            r={i === points.length - 1 ? 5.2 : 3.6}
          >
            <title>{`${p.date} · ${fmt(p.weightKg)} kg`}</title>
          </circle>
        ))}
        <text className="wt-chart__axis" x={PAD_L} y={H - 8} textAnchor="start">
          {shortDate(first.date)}
        </text>
        {mid ? (
          <text className="wt-chart__axis" x={W / 2} y={H - 8} textAnchor="middle">
            {shortDate(mid.date)}
          </text>
        ) : null}
        <text className="wt-chart__axis" x={W - PAD_R} y={H - 8} textAnchor="end">
          {shortDate(last.date)}
        </text>
      </svg>
      <figcaption className="tiny">
        横轴为记录日期，纵轴为体重（kg）。折线只连接你保存过的记录，没有记录的日子不补点。
      </figcaption>
    </figure>
  )
}

/**
 * 体重趋势 `/weight` —— 按天记录体重与腰围，看自己的变化与 BMI 对照。
 * 只做记录、算术差值与参考区间对照；不做身体评价，不给减重方案。
 */
export default function WeightPage() {
  const today = todayStr()
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const member = useMemo(() => currentMember(), [tick])
  const extra = useMemo(() => (member ? readExtra(member.id) : EMPTY_EXTRA), [member, tick])
  const [records, setRecords] = useState<WeightRecord[]>(() => listWeightRecords())

  const sorted = useMemo(() => (member ? memberWeightRecords(records, member.id) : []), [records, member])
  const summary = useMemo(() => summarizeWeights(records, member?.id ?? ''), [records, member])
  const calc = useMemo(() => {
    if (!member || !summary.latest) return null
    return calcProfile({ ...member, weightKg: summary.latest.weightKg }, extra)
  }, [member, extra, summary.latest])

  const [range, setRange] = useState<Range>('30')
  const chartRecords = useMemo(() => (range === 'all' ? sorted : sorted.slice(-Number(range))), [sorted, range])

  const [date, setDate] = useState(today)
  const [weight, setWeight] = useState(() => {
    const m = currentMember()
    if (!m) return ''
    const s = summarizeWeights(listWeightRecords(), m.id)
    return s.latest ? String(s.latest.weightKg) : m.weightKg !== null ? String(m.weightKg) : ''
  })
  const [waist, setWaist] = useState('')
  const [syncProfile, setSyncProfile] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pendingDelete, setPendingDelete] = useState('')

  useEffect(() => {
    const hit = member ? records.find((r) => r.memberId === member.id && r.date === date) : undefined
    if (hit) {
      setWeight(String(hit.weightKg))
      setWaist(hit.waistCm === null ? '' : String(hit.waistCm))
    }
    // 只在切换日期或成员时回填，避免保存后覆盖正在输入的数值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, member?.id])

  const save = () => {
    if (!member) return
    const w = Number(weight)
    if (weight.trim() === '' || !Number.isFinite(w) || w < 2 || w > 300) {
      setError('体重请填 2–300 kg 之间的数字。')
      return
    }
    const waistNum = waist.trim() === '' ? null : Number(waist)
    if (waist.trim() !== '' && (waistNum === null || !Number.isFinite(waistNum) || waistNum < 20 || waistNum > 200)) {
      setError('腰围选填，填的话请在 20–200 cm 之间。')
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      setError('请选择一个不晚于今天的日期。')
      return
    }
    const res = upsertWeightRecord(records, { memberId: member.id, date, weightKg: w, waistCm: waistNum })
    saveWeightRecords(res.records)
    setRecords(res.records)
    setError('')
    setMessage(res.updated ? `已更新 ${date} 的记录。` : `已记下 ${date} 的体重。`)
    toast(res.updated ? '已更新体重记录' : '已记下体重')
    if (syncProfile) {
      const latest = summarizeWeights(res.records, member.id).latest
      if (latest) {
        const profile = getProfile()
        saveProfile({
          ...profile,
          members: profile.members.map((m) => (m.id === member.id ? { ...m, weightKg: latest.weightKg } : m)),
        })
        setTick((t) => t + 1)
      }
    }
  }

  const remove = (id: string) => {
    const next = removeWeightRecord(records, id)
    saveWeightRecords(next)
    setRecords(next)
    setPendingDelete('')
    setMessage('')
    toast('已删除这条记录')
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="体重趋势" title="称重记录与变化" lead="只记录你填的体重与腰围，按时间看变化。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，体重记录只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const rowsDesc = sorted.slice().reverse()

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="体重趋势"
        title="称重记录与变化"
        lead="按天记下体重与腰围，和自己之前的记录对照；只看变化本身，不做身体评价，也不给减重方案。"
        right={
          <Link className="btn btn--soft btn--sm" to="/profile">
            身体档案
          </Link>
        }
      />

      <Notice tone="sand">
        {COPY.localOnly} 体重与腰围记录只保存在这台设备；同一成员同一天只保留一条，可随时覆盖或删除。
      </Notice>

      {!member ? (
        <Card>
          <EmptyState
            art="box"
            title="先建一个身体档案"
            text="体重趋势按成员保存记录；先填上身高、体重，就能在这里接着记并看到 BMI 对照。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/profile">
                去身体档案
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="card--sunken">
            <div className="u2-band">
              <div className="u2-band__text">
                <p className="muted">
                  当前成员：<strong>{member.label}</strong>
                  {member.heightCm ? ` · 身高 ${member.heightCm} cm` : ' · 身高未填'} · 记录按日期保存，补记也可以。
                </p>
              </div>
              <div className="u2-band__mascot" aria-hidden="true">
                <Mascot pose="write" size={84} />
              </div>
            </div>
          </Card>

          <Section title="记录这一次" sub={subForForm(summary.count)}>
            <Card className="stack">
              <div className="u2-form">
                <Field label="日期" htmlFor="wt-date" hint="补记选过去的日期，一天一条">
                  <input
                    id="wt-date"
                    className="input"
                    type="date"
                    value={date}
                    max={today}
                    onChange={(e) => {
                      setDate(e.target.value || today)
                      setError('')
                      setMessage('')
                    }}
                  />
                </Field>
                <Field label="体重（kg）" htmlFor="wt-weight" hint="建议同一时间、相近状态下称重">
                  <input
                    id="wt-weight"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={2}
                    max={300}
                    step={0.1}
                    value={weight}
                    placeholder="如 55.0"
                    onChange={(e) => {
                      setWeight(e.target.value)
                      if (error) setError('')
                    }}
                  />
                </Field>
                <Field label="腰围（cm，选填）" htmlFor="wt-waist" hint="肚脐一圈，平静呼气末量">
                  <input
                    id="wt-waist"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={20}
                    max={200}
                    step={0.5}
                    value={waist}
                    placeholder="如 68"
                    onChange={(e) => {
                      setWaist(e.target.value)
                      if (error) setError('')
                    }}
                  />
                </Field>
              </div>

              <label className="check">
                <input type="checkbox" checked={syncProfile} onChange={(e) => setSyncProfile(e.target.checked)} />
                <span>同时把最新一条体重写回身体档案（用于更新 BMI 与每日参考）</span>
              </label>

              {error ? (
                <p className="field__error" role="alert">
                  {error}
                </p>
              ) : null}
              {message ? <Notice tone="moss">{message}</Notice> : null}

              <div className="row row--between" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn--primary btn--sm" onClick={save}>
                  <Icon name="check" size={16} />
                  保存这次记录
                </button>
                <span className="tiny">
                  {summary.latest ? `最近一条：${summary.latest.date} · ${fmt(summary.latest.weightKg)} kg` : '还没有记录，填好后点保存'}
                </span>
              </div>
            </Card>
          </Section>

          {summary.count === 0 ? (
            <Section title="变化曲线" sub="有记录后才会出现">
              <Card>
                <EmptyState
                  art="card"
                  title="还没有称重记录"
                  text="先在上面记下今天或过去某天的体重；两条以上记录就能看到变化曲线与平均、最高、最低。"
                />
              </Card>
            </Section>
          ) : (
            <>
              <Section title="当前汇总" sub={`共 ${summary.count} 条记录 · 最新一条 ${summary.latest?.date ?? ''}`}>
                <Card className="stack stack--sm">
                  <div className="u2-stats">
                    <div className="u2-stat">
                      <div className="u2-stat__k">最新体重</div>
                      <div className="u2-stat__v">
                        {summary.latest ? fmt(summary.latest.weightKg) : '—'}
                        <span className="u2-stat__u">kg</span>
                      </div>
                    </div>
                    <div className="u2-stat">
                      <div className="u2-stat__k">较上次</div>
                      <div className="u2-stat__v">{formatDelta(summary.delta)}</div>
                    </div>
                    <div className="u2-stat">
                      <div className="u2-stat__k">区间变化</div>
                      <div className="u2-stat__v">{formatDelta(summary.spanDelta)}</div>
                    </div>
                    <div className="u2-stat">
                      <div className="u2-stat__k">平均值</div>
                      <div className="u2-stat__v">
                        {summary.avg === null ? '—' : fmt(summary.avg)}
                        <span className="u2-stat__u">kg</span>
                      </div>
                    </div>
                    <div className="u2-stat">
                      <div className="u2-stat__k">最低 – 最高</div>
                      <div className="u2-stat__v">
                        {summary.min === null || summary.max === null ? '—' : `${fmt(summary.min)}–${fmt(summary.max)}`}
                        <span className="u2-stat__u">kg</span>
                      </div>
                    </div>
                    <div className="u2-stat">
                      <div className="u2-stat__k">腰围（最新）</div>
                      <div className="u2-stat__v">
                        {summary.waistLatest === null ? '—' : fmt(summary.waistLatest)}
                        {summary.waistLatest !== null ? <span className="u2-stat__u">cm</span> : null}
                      </div>
                    </div>
                  </div>
                  {summary.waistLatest !== null ? (
                    <p className="tiny">
                      腰围较上次 {formatDelta(summary.waistDelta, 'cm')}。腰围只作记录与对照，体脂率估算仍以「身体档案」里的围度为准。
                    </p>
                  ) : (
                    <p className="tiny">腰围为选填；填上后会在汇总里单独显示，不参与 BMI 计算。</p>
                  )}
                </Card>
              </Section>

              <Section title="BMI 对照" sub="按最新一条体重与身体档案里的身高折算">
                <Card className="stack stack--sm">
                  {member.heightCm === null ? (
                    <Notice tone="sand">
                      身体档案里还没有身高，暂时算不出 BMI。<Link to="/profile">去补身高</Link>
                    </Notice>
                  ) : calc && calc.bmi !== null ? (
                    <>
                      <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                        <div className="u4-big">
                          {calc.bmi.toFixed(1)}
                          <span className="u4-big__u">BMI（kg/m²）</span>
                        </div>
                        <SourceBadge kind="ref" />
                      </div>
                      {calc.band ? (
                        <p className="muted">
                          对照区间：{calc.band.note} · 标准用词「{calc.band.label}」
                        </p>
                      ) : (
                        <p className="muted">{calc.bmiNote}</p>
                      )}
                      {calc.weightRange ? (
                        <p className="tiny">
                          按「身体档案」身高折算的体重区间：{calc.weightRange[0]}–{calc.weightRange[1]} kg（按成人 BMI 界值折算，仅作对照）。
                        </p>
                      ) : (
                        <p className="tiny">{calc.isMinor ? '未满 18 岁按儿童青少年界值对照，不折算体重区间。' : '补全身高后可以查看体重区间对照。'}</p>
                      )}
                    </>
                  ) : (
                    <p className="muted">填上身高与最新体重后，这里会显示 BMI 与对照区间。</p>
                  )}
                </Card>
              </Section>

              <Section
                title="变化曲线"
                sub={`当前显示 ${chartRecords.length} 条${range === 'all' ? '（全部）' : `（${RANGE_OPTIONS.find((o) => o.value === range)?.label ?? ''}）`}`}
              >
                <Card className="stack stack--sm">
                  <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <Segmented
                      value={range}
                      ariaLabel="曲线显示范围"
                      options={RANGE_OPTIONS}
                      onChange={(v) => setRange(v)}
                    />
                    <span className="tiny">
                      最新 {fmt(summary.latest?.weightKg ?? null)} kg · 较上次 {formatDelta(summary.delta)}
                    </span>
                  </div>
                  <WeightChart records={chartRecords} />
                </Card>
              </Section>

              <Section title="历史记录" sub="最新的在上面；同一天重复保存会覆盖旧值">
                <Card className="stack stack--sm">
                  <div className="u2-tablewrap">
                    <table className="u2-table">
                      <thead>
                        <tr>
                          <th scope="col">日期</th>
                          <th scope="col" className="num">
                            体重（kg）
                          </th>
                          <th scope="col" className="num">
                            较上次
                          </th>
                          <th scope="col" className="num">
                            腰围（cm）
                          </th>
                          <th scope="col">操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rowsDesc.map((r, i) => {
                          const prev = rowsDesc[i + 1]
                          const d = prev ? Number((r.weightKg - prev.weightKg).toFixed(1)) : null
                          return (
                            <tr key={r.id} className={r.date === today ? 'is-on' : undefined}>
                              <th scope="row" style={{ fontWeight: 400 }}>
                                {r.date}
                                {r.date === today ? <span className="tiny" style={{ display: 'block' }}>今天</span> : null}
                              </th>
                              <td className="num">{fmt(r.weightKg)}</td>
                              <td className="num">
                                {d === null ? (
                                  '—'
                                ) : (
                                  <span className={`tag tag--${deltaTone(d)}`}>{formatDelta(d)}</span>
                                )}
                              </td>
                              <td className="num">{r.waistCm === null ? '—' : fmt(r.waistCm)}</td>
                              <td>
                                {pendingDelete === r.id ? (
                                  <span className="row" style={{ gap: 6 }}>
                                    <button type="button" className="link-btn" onClick={() => remove(r.id)}>
                                      确认删除
                                    </button>
                                    <button type="button" className="link-btn" onClick={() => setPendingDelete('')}>
                                      取消
                                    </button>
                                  </span>
                                ) : (
                                  <button type="button" className="link-btn" onClick={() => setPendingDelete(r.id)}>
                                    删除
                                  </button>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="tiny">表格里的“较上次”是与前一条更早的记录相比；第一条记录没有可比的上一条。</p>
                </Card>
              </Section>
            </>
          )}

          <Card className="card--sunken">
            <MascotNote
              pose="write"
              text="体重会随水分、进食与作息在小范围内波动，单次变化不用紧张；按自己的节奏记录，看一段时间的方向更有意义。"
            />
          </Card>

          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/profile">
              看身体档案
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/diary">
              去饮食日记
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/analysis">
              看今日分析
            </Link>
          </div>
        </>
      )}

      <Notice tone="sand">
        本页只做记录、算术差值与 BMI 对照；BMI 是筛查用的参考指标，不区分肌肉与脂肪，也不能替代专业评估。
      </Notice>
      <Disclaimer kind="user" />
    </div>
  )
}

function subForForm(count: number): string {
  if (count === 0) return '第一条记录可以从今天开始，也可以补记过去的日期'
  return `已有 ${count} 条记录；同一天再保存会更新这一天的数值`
}
