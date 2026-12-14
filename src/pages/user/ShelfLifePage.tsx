import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { FeatureIcon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Field, Filters, Notice, PageHead, Section } from '../../components/ui'
import { storageGuide } from '../../lib/seed'

const TIPS: string[] = [
  'GB 7718—2025 要求标示「保质期到期日」，2027-03-16 起实施（现行版仍按「生产日期 + 保质期」推算）。',
  '开封后的日期和包装上的保质期不是一回事：包装保质期通常指未开封状态。',
  '冷冻 ≠ 永久保存；反复解冻会改变品质。',
  '「保质期」是商家对品质的承诺期限，不是可食用截止的绝对分界。',
]

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime())
  d.setDate(d.getDate() + days)
  return d
}

function dayDiff(a: Date, b: Date): number {
  const ms = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime() - new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()
  return Math.round(ms / 86400000)
}

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * 保质期与储存 /shelf-life —— 到期日推算 + 20 类食物储存参考
 */
export default function ShelfLifePage() {
  const [produced, setProduced] = useState('')
  const [days, setDays] = useState('')
  const [group, setGroup] = useState('全部')

  const groups = useMemo(() => ['全部', ...Array.from(new Set(storageGuide.map((s) => s.category)))], [])
  const list = useMemo(() => (group === '全部' ? storageGuide : storageGuide.filter((s) => s.category === group)), [group])

  const today = new Date()
  const base = produced ? new Date(`${produced}T00:00:00`) : null
  const n = Number(days)
  const valid = base && !Number.isNaN(base.getTime()) && n > 0
  const end = valid ? addDays(base, n) : null
  const left = end ? dayDiff(end, today) : null
  const tone = left === null ? '' : left < 0 ? 'u1-count--over' : left <= 7 ? 'u1-count--soon' : ''

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="保质期与储存"
        title="什么时候到期，怎么放更稳"
        lead="算日期是纯算术；储存参考只写常见做法，不针对具体产品，也不保证品质。"
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">先算一下：填生产日期和保质期，得到到期日与剩余天数。日期只在你的浏览器里算。</p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="milk" size={84} />
          </div>
        </div>
      </Card>

      <Section title="到期日推算" sub="按「生产日期 + 保质期天数」计算">
        <Card className="stack">
          <div className="u2-form">
            <Field label="生产日期" htmlFor="sl-date">
              <input id="sl-date" className="input" type="date" value={produced} onChange={(e) => setProduced(e.target.value)} />
            </Field>
            <Field label="保质期（天）" htmlFor="sl-days" hint="包装上写「12 个月」时按 365 天算">
              <input id="sl-days" className="input" type="number" min="1" step="1" inputMode="numeric" value={days} placeholder="如 270" onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Field label="快速填" htmlFor="sl-quick">
              <div className="u1-chiprow">
                {[7, 30, 90, 180, 270, 365].map((d) => (
                  <button key={d} type="button" className="filter" aria-pressed={Number(days) === d} onClick={() => setDays(String(d))}>
                    {d} 天
                  </button>
                ))}
              </div>
            </Field>
          </div>

          <div className="u1-days">
            <div className={`u1-count ${tone}`}>
              <span className="u1-count__label">到期日</span>
              <span className="u1-count__num">{end ? fmtDate(end) : '—'}</span>
              <span className="tiny">{end ? `从 ${fmtDate(base!)} 起算` : '填好日期与天数后显示'}</span>
            </div>
            <div className={`u1-count ${tone}`}>
              <span className="u1-count__label">{left !== null && left < 0 ? '已过期' : '还剩'}</span>
              <span className="u1-count__num">{left === null ? '—' : Math.abs(left)}</span>
              <span className="tiny">{left === null ? '天' : left < 0 ? '天（按整日计算）' : '天'}</span>
            </div>
            <div className="u1-count">
              <span className="u1-count__label">今天</span>
              <span className="u1-count__num">{fmtDate(today)}</span>
              <span className="tiny">按本机时区</span>
            </div>
          </div>

          {left !== null ? (
            <p className={left < 0 ? 'change' : 'tiny'}>
              {left < 0
                ? '按整日计算已过到期日。是否还能食用取决于储存条件与实际状态，本页不作判断。'
                : left <= 7
                  ? '不到一周。开封状态与储存条件会明显改变实际品质。'
                  : '日期还宽裕，但请按包装上的储存条件保存。'}
            </p>
          ) : null}

          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {TIPS.map((t) => (
              <li key={t} className="tiny">
                {t}
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      <Section title="20 类食物怎么放" sub="常见做法参考，不针对具体产品">
        <div className="stack stack--sm">
          <Filters value={group} options={groups.map((g) => ({ value: g, label: g }))} onChange={setGroup} ariaLabel="按类别筛选" />
          {list.length ? (
            <div className="table-scroll">
              <table className="u1-store">
                <thead>
                  <tr>
                    <th scope="col">类别</th>
                    <th scope="col">常温</th>
                    <th scope="col">冷藏</th>
                    <th scope="col">冷冻</th>
                    <th scope="col">开封后</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => (
                    <tr key={s.category}>
                      <th scope="row">{s.category}</th>
                      <td>{s.room}</td>
                      <td>{s.fridge}</td>
                      <td>{s.freezer}</td>
                      <td>
                        {s.afterOpen}
                        {s.tips ? (
                          <span className="tiny" style={{ display: 'block', marginTop: 4 }}>
                            {s.tips}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Card>
              <EmptyState art="shelf" title="这一类还没有储存参考" text="换一个类别，或者看全部。" />
            </Card>
          )}
        </div>
      </Section>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 96 }}>
            <Mascot pose="magnifier" size={96} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            包装上的储存条件要照着做：写「0–4 ℃」就真的别放常温。写「开封后冷藏 3 天内食用完」就按开封日重新算。
          </div>
        </div>
      </Card>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <FeatureIcon name="apple" size={26} />
          <Link className="link-btn" to="/foods">
            去食物库查怎么存放更细
          </Link>
        </div>
        <Notice tone="sand">储存参考是通用做法汇总，不构成对具体产品品质的判断，也不替代包装上的储存说明。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
