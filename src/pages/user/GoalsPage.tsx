import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u4.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, ProgressRing, Section, SourceBadge } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { getDiary, listDiaryDates, listGoals, listHistory, saveGoals, todayStr, type DiaryEntry, type GoalProgress } from '../../lib/models'
import { badges, challenges, foodReferenceSource, profileTargets } from '../../lib/seed'
import { storageAvailable } from '../../lib/store'
import { foodRoot, matchFood } from './CookPage'
import { shiftDate, shortDate } from './DiaryPage'
import { calcProfile, currentMember, fmt, readExtra } from './ProfilePage'

/**
 * 目标与挑战 `/goals` —— 09 §2.35
 * 7 天小挑战只用来把记录坚持下来：日历实心点＝那天有饮食记录。
 * 不承诺任何效果；徽章只在本机记录，不做排行榜，也不做成奖状。
 */

/** 种子里 metric 是英文键，展示时换成中文 */
const METRIC_LABEL: Record<string, string> = {
  addedSugar: '添加糖',
  sodium: '钠',
  protein: '蛋白质',
  foodGroups: '食物类别',
}

function hasItems(entry: DiaryEntry): boolean {
  return entry.meals.some((m) => m.items.length > 0)
}

/** 种子文案里含不适合展示的措辞，展示时换成中性说法 */
function ruleText(raw: string): string {
  return raw.replace(/达标/g, '达到')
}

function dayTotals(entry: DiaryEntry) {
  let kcal = 0
  let protein = 0
  let sodium = 0
  let matched = 0
  let items = 0
  const groups = new Set<string>()
  for (const meal of entry.meals) {
    for (const it of meal.items) {
      items += 1
      kcal += it.kcal
      const m = matchFood(it.name)
      if (!m) continue
      matched += 1
      const k = it.grams / 100
      protein += m.item.protein * k
      sodium += m.item.sodium * k
      const root = foodRoot(m.item.category)
      if (root === '1' || root === '2') groups.add('谷薯')
      else if (['4', '5', '6'].includes(root)) groups.add('蔬果')
      else if (['3', '8', '9', '11', '12'].includes(root)) groups.add('蛋白')
      else if (root === '10') groups.add('乳')
      else if (root === '7') groups.add('坚果')
    }
  }
  return {
    kcal,
    items,
    matched,
    protein: matched ? Number(protein.toFixed(1)) : null,
    sodium: matched ? Math.round(sodium) : null,
    groups: groups.size,
  }
}

function longestStreak(dates: string[]): number {
  const set = new Set(dates)
  let best = 0
  for (const d of set) {
    if (set.has(shiftDate(d, -1))) continue
    let len = 0
    let cur = d
    while (set.has(cur)) {
      len += 1
      cur = shiftDate(cur, 1)
    }
    best = Math.max(best, len)
  }
  return best
}

export default function GoalsPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [goals, setGoals] = useState<GoalProgress[]>(() => listGoals())
  const [selectedId, setSelectedId] = useState<string>('')
  const [message, setMessage] = useState<string>('')

  const member = useMemo(() => currentMember(), [])
  const calc = useMemo(() => (member ? calcProfile(member, readExtra(member.id)) : null), [member])

  /* 日历实心点只来自真实记录：把窗口内有记录的日子同步进本机进度 */
  useEffect(() => {
    const next = goals.map((g) => {
      const ch = challenges.find((c) => c.id === g.goalId)
      if (!ch) return g
      const window = Array.from({ length: ch.days }, (_, i) => shiftDate(g.startedAt, i))
      const days = window.filter((d) => hasItems(getDiary(d)))
      return { ...g, days }
    })
    if (JSON.stringify(next) !== JSON.stringify(goals)) {
      saveGoals(next)
      setGoals(next)
    }
  }, [goals])

  const joined = useMemo(() => goals.map((g) => g.goalId), [goals])
  const selected = challenges.find((c) => c.id === selectedId) ?? challenges.find((c) => joined.includes(c.id)) ?? challenges[0]
  const selectedProgress = goals.find((g) => g.goalId === selected?.id)

  const calendar = useMemo(() => {
    if (!selected || !selectedProgress) return []
    return Array.from({ length: selected.days }, (_, i) => {
      const date = shiftDate(selectedProgress.startedAt, i)
      const entry = getDiary(date)
      return { date, recorded: hasItems(entry), totals: dayTotals(entry) }
    })
  }, [selected, selectedProgress])

  const streak = useMemo(() => {
    if (!calendar.length) return 0
    let n = 0
    for (let i = calendar.length - 1; i >= 0; i -= 1) {
      if (calendar[i].recorded) n += 1
      else if (n > 0) break
    }
    return n
  }, [calendar])

  const diaryStreak = useMemo(() => longestStreak(listDiaryDates()), [])
  const anyDone = useMemo(
    () =>
      goals.some((g) => {
        const ch = challenges.find((c) => c.id === g.goalId)
        return ch ? g.days.length >= ch.days : false
      }),
    [goals],
  )
  const historyCount = useMemo(() => listHistory().length, [])

  const badgeState = useMemo(() => {
    const map: Record<string, 'on' | 'off' | 'unknown'> = {}
    for (const b of badges) {
      if (b.id === 'b-first-scan') map[b.id] = historyCount >= 1 ? 'on' : 'off'
      else if (b.id === 'b-3days') map[b.id] = diaryStreak >= 3 ? 'on' : 'off'
      else if (b.id === 'b-7days') map[b.id] = diaryStreak >= 7 ? 'on' : 'off'
      else if (b.id === 'b-goal') map[b.id] = anyDone ? 'on' : 'off'
      else map[b.id] = 'unknown'
    }
    return map
  }, [historyCount, diaryStreak, anyDone])

  const join = (id: string) => {
    const next: GoalProgress[] = [...goals, { goalId: id, startedAt: todayStr(), days: [] }]
    saveGoals(next)
    setGoals(next)
    setSelectedId(id)
    setMessage('已加入挑战。从今天起，有记录的那天会在日历上亮起。')
    toast('已加入挑战')
  }

  const leave = (id: string) => {
    const next = goals.filter((g) => g.goalId !== id)
    saveGoals(next)
    setGoals(next)
    setMessage('已退出挑战，挑战进度一并清除。')
    toast('已退出挑战')
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="目标挑战" title="目标与挑战" lead="用 7 天小挑战把记录坚持下来。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，挑战进度只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const dayMetric = (totals: ReturnType<typeof dayTotals>) => {
    if (!selected) return { text: '', tone: 'stone' as const }
    if (!totals.items) return { text: '未记录', tone: 'stone' as const }
    if (selected.id === 'g-sodium') {
      if (totals.sodium === null) return { text: '钠数据不足，未对照', tone: 'stone' as const }
      const limit = selected.target ?? profileTargets.macros.sodiumMg
      return { text: `记录钠 ${totals.sodium} mg（规则上限 ${limit} mg）`, tone: totals.sodium <= limit ? ('moss' as const) : ('ochre' as const) }
    }
    if (selected.id === 'g-protein') {
      if (totals.protein === null) return { text: '蛋白质数据不足，未对照', tone: 'stone' as const }
      if (!calc?.protein) return { text: `记录蛋白质 ${fmt(totals.protein)} g（先填身体档案才有个人目标）`, tone: 'stone' as const }
      const lo = calc.protein[0]
      return { text: `记录蛋白质 ${fmt(totals.protein)} g（参考下限 ${lo} g）`, tone: totals.protein >= lo ? ('moss' as const) : ('ochre' as const) }
    }
    if (selected.id === 'g-variety') {
      const need = selected.target ?? 5
      return { text: `记录到 ${totals.groups} 类食物（规则 ${need} 类）`, tone: totals.groups >= need ? ('moss' as const) : ('ochre' as const) }
    }
    return { text: '添加糖数据不足，无法按规则计算', tone: 'stone' as const }
  }

  const done = selectedProgress && selected ? selectedProgress.days.length >= selected.days : false

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="目标挑战"
        title="目标与挑战"
        lead="7 天小挑战只做一件事：让记录别断。规则来自公开标准与平台题库，进度实时计算。"
        right={
          <Link className="btn btn--soft btn--sm" to="/diary">
            去记一餐
          </Link>
        }
      />

      <Notice tone="sand">{COPY.localOnly} 挑战进度与徽章保存在个人空间，按自己的节奏慢慢来。</Notice>

      {!member ? (
        <Card>
          <EmptyState
            art="box"
            title="先填一个身体档案"
            text="高蛋白挑战需要个人参考目标；其它挑战不填也能加入。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/profile">
                去身体档案
              </Link>
            }
          />
        </Card>
      ) : null}

      <Section title="四个挑战" sub="加入后从今天开始计 7 天；实心点＝那天有饮食记录">
        <div className="goal-cards">
          {challenges.map((ch) => {
            const progress = goals.find((g) => g.goalId === ch.id)
            const isJoined = Boolean(progress)
            const recorded = progress?.days.length ?? 0
            const pct = Math.round((recorded / ch.days) * 100)
            return (
              <article key={ch.id} className={`goal-card${isJoined ? ' is-joined' : ''}`}>
                <div className="goal-card__head">
                  <div>
                    <h3 className="goal-card__title">{ch.name}</h3>
                    <span className="tiny">
                      {ch.days} 天 · {METRIC_LABEL[ch.metric] ?? ch.metric} {ch.unit}
                      {ch.target !== null ? ` · 阈值 ${ch.target} ${ch.unit}` : ''}
                    </span>
                  </div>
                  <ProgressRing value={pct} size={64} label={`${ch.name} 已记录 ${recorded} 天`} />
                </div>
                <p className="goal-card__rule">完成条件：{ruleText(ch.rule)}</p>
                <div className="goal-card__foot">
                  {isJoined ? (
                    <>
                      <button type="button" className="btn btn--soft btn--sm" onClick={() => setSelectedId(ch.id)}>
                        {selected?.id === ch.id ? '正在查看' : '看日历'}
                      </button>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => leave(ch.id)}>
                        退出
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => join(ch.id)}>
                      <Icon name="plus" size={18} />
                      加入挑战
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </Section>

      {message ? (
        <Notice tone="moss">
          {message}
        </Notice>
      ) : null}

      {selected ? (
        <Section title={`${selected.name} · 7 天日历`} sub={selectedProgress ? `从 ${selectedProgress.startedAt} 开始` : '还没有加入这个挑战'}>
          <Card className="stack stack--sm">
            {selectedProgress ? (
              <>
                <div className="row row--between">
                  <div>
                    <strong>
                      已记录 {selectedProgress.days.length} / {selected.days} 天
                    </strong>
                    <span className="tiny"> · 连续 {streak} 天</span>
                  </div>
                  <SourceBadge kind="ref" />
                </div>

                <div className="week" role="group" aria-label="挑战 7 天日历">
                  {calendar.map((d) => (
                    <Link key={d.date} to={`/diary?date=${d.date}`} className="week__day week__day--link">
                      <span className={`week__dot${d.recorded ? ' is-on' : ''}`}>{shortDate(d.date).split('/')[1]}</span>
                      <span>{shortDate(d.date)}</span>
                    </Link>
                  ))}
                </div>
                <p className="tiny">点某一天可以跳到当天的饮食日记。</p>

                {selectedProgress.days.length === 0 ? (
                  <Notice tone="sand">记录后开始计算：这 7 天里还没有任何饮食记录。</Notice>
                ) : null}

                <div className="u4-rows">
                  {calendar.map((d) => {
                    const m = dayMetric(d.totals)
                    return (
                      <div key={d.date} className="u4-row">
                        <span className="u4-row__k">
                          {shortDate(d.date)} {d.recorded ? '已记录' : '未记录'}
                        </span>
                        <span className="u4-row__v">
                          <span className={`tag tag--${m.tone}`}>{m.tone === 'moss' ? '阈值内' : m.tone === 'ochre' ? '高于阈值' : '数据不足'}</span>
                        </span>
                        <span className="u4-row__note">{m.text}</span>
                      </div>
                    )
                  })}
                </div>

                <p className="tiny">
                  阈值来自挑战规则与 {profileTargets.sources.join('、')}；成分数据来自 {foodReferenceSource}。记录不全时只写「数据不足」，不替你补数。
                </p>

                {done ? (
                  <Notice tone="moss">
                    7 天都有记录，挑战完成，徽章已点亮。
                  </Notice>
                ) : null}
              </>
            ) : (
              <EmptyState
                art="board"
                title="还没有加入这个挑战"
                text="加入后从今天开始计 7 天，有记录的那天会在日历上亮起。"
                actions={
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => join(selected.id)}>
                    加入挑战
                  </button>
                }
              />
            )}
          </Card>
        </Section>
      ) : null}

      <Card className="card--sunken">
        <MascotNote
          pose={done ? 'thumb' : 'ring'}
          text={done ? '7 天都记下来了，徽章亮了。' : '记录后开始计算；没记录的那天我不会替你补。'}
        />
      </Card>

      <Section title="徽章" sub="记入个人记录，不含任何评价，也不做成奖状">
        <div className="badges">
          {badges.map((b) => {
            const state = badgeState[b.id]
            return (
              <div key={b.id} className={`badge${state === 'on' ? ' badge--on' : ''}`}>
                <span className="badge__name">{b.name}</span>
                <span className="badge__rule">{b.rule}</span>
                <span className={`tag ${state === 'on' ? 'tag--moss' : 'tag--stone'}`}>
                  {state === 'on' ? '已点亮' : state === 'off' ? '未点亮' : '本页无法确认'}
                </span>
              </div>
            )
          })}
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          「本页无法确认」的徽章要看其它页面的记录，这里不猜，也不替你点亮。
        </p>
      </Section>

      <Section title="接下来">
        <div className="btn-row">
          <Link className="btn btn--primary" to="/diary">
            去记一餐
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link className="btn btn--soft" to="/analysis">
            看今日对照
          </Link>
          <Link className="btn btn--ghost" to="/share">
            生成一张分享卡
          </Link>
        </div>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
