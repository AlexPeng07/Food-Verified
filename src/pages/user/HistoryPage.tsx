import '../../styles/u3.css'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon, OUTCOME_LABEL, StateBadge, type Outcome } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ArchiveCard } from '../../components/domain'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { archiveProducts } from '../../lib/seed'
import { clearHistory, listHistory, newDraft, saveDraft, withLiveHistory, type HistoryDisplayRecord, type HistoryRecord } from '../../lib/models'
import { storageAvailable } from '../../lib/store'
import type { ProductData } from '../../lib/types'

/**
 * 核验历史 `/history`（09 §2.19）
 * 时间线（商品名、结论摘要、时间、来源）→ 筛选 → 重新核验（预填上次字段）→ 清空。
 * 记录只保存在这台设备的浏览器里。
 */

type FilterKey = 'all' | Outcome

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'not_meets', label: OUTCOME_LABEL.not_meets },
  { value: 'needs_check', label: OUTCOME_LABEL.needs_check },
  { value: 'insufficient_evidence', label: OUTCOME_LABEL.insufficient_evidence },
  { value: 'meets', label: OUTCOME_LABEL.meets },
  { value: 'not_applicable', label: OUTCOME_LABEL.not_applicable },
]

const SOURCE: Record<ProductData['source'], { kind: SourceKind; label: string }> = {
  demo: { kind: 'demo', label: '示例数据' },
  provided: { kind: 'provided', label: '社区上传档案' },
  photo: { kind: 'photo', label: '本次核验' },
  merchant: { kind: 'merchant', label: '扫码载荷' },
  off: { kind: 'off', label: 'Open Food Facts' },
  crowd: { kind: 'crowd', label: '众包上传' },
  scan: { kind: 'merchant', label: '扫码载荷' },
}

const STAT_ORDER: Outcome[] = ['not_meets', 'needs_check', 'insufficient_evidence', 'meets']

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function dayKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '未知日期'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function dayLabel(iso: string): string {
  const key = dayKey(iso)
  const now = new Date()
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const y = new Date(now.getTime() - 86400000)
  const yesterday = `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`
  if (key === today) return '今天'
  if (key === yesterday) return '昨天'
  return key
}

function timeLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '时间未知'
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function HistoryPage() {
  const navigate = useNavigate()
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const [filter, setFilter] = useState<FilterKey>('all')
  const [q, setQ] = useState('')
  const [confirming, setConfirming] = useState(false)

  const records = useMemo(() => (storageOk ? listHistory().map(withLiveHistory) : []), [storageOk, tick])

  const counts = useMemo(() => {
    const c: Record<Outcome, number> = { meets: 0, not_meets: 0, insufficient_evidence: 0, needs_check: 0, not_applicable: 0 }
    for (const r of records) c[r.liveStatus] += 1
    return c
  }, [records])

  const visible = useMemo(() => {
    const key = q.trim().toLowerCase()
    return records
      .filter((r) => (filter === 'all' || r.liveStatus === filter) && (!key || r.name.toLowerCase().includes(key)))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  }, [records, filter, q])

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: HistoryDisplayRecord[] }[] = []
    const byKey = new Map<string, { key: string; label: string; items: HistoryDisplayRecord[] }>()
    for (const r of visible) {
      const key = dayKey(r.at)
      let g = byKey.get(key)
      if (!g) {
        g = { key, label: dayLabel(r.at), items: [] }
        byKey.set(key, g)
        out.push(g)
      }
      g.items.push(r)
    }
    return out
  }, [visible])

  const reverify = (rec: HistoryRecord) => {
    const base = newDraft('manual')
    saveDraft({
      ...base,
      name: rec.product.name,
      spec: rec.product.spec ?? '',
      category: rec.product.category ?? '',
      basis: rec.product.basis,
      nutrition: rec.product.nutrition,
      ingredientsText: rec.product.ingredientsText,
      claims: rec.product.claims,
      confirmed: false,
    })
    navigate('/scan/review')
  }

  const clear = () => {
    clearHistory()
    setConfirming(false)
    setFilter('all')
    setQ('')
    setTick((t) => t + 1)
    toast('已清空全部核验历史')
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="核验记录" title="核验历史" lead="你做过的每一次核验，按时间倒序。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，历史记录读不出来，也写不进去。可能是隐私模式或站点数据被禁用。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
            actions={
              <Link className="btn btn--ghost btn--sm" to="/scan">
                先去拍照核验
              </Link>
            }
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="核验记录"
        title="核验历史"
        lead="你做过的每一次核验，按时间倒序。点一条可以回到结论页，或带着上次的字段重新核验。"
        right={<span className="tag tag--plain num">{records.length} 条</span>}
      />

      <Notice tone="sand">{COPY.localOnly}</Notice>

      <Card className="card--sunken">
        <MascotNote pose="magnifier" text="历史记录保存在你的个人空间；重要的记录也可以去“我的”导出备份。" />
      </Card>

      {records.length ? (
        <>
          <Section title="结论分布" sub="只统计你的核验记录，不做任何评价">
            <div className="u3-stats">
              {STAT_ORDER.map((k) => (
                <div className="u3-stat" key={k}>
                  <StateBadge outcome={k} size={30} />
                  <div>
                    <div className="u3-stat__num">{counts[k]}</div>
                    <div className="u3-stat__label">{OUTCOME_LABEL[k]}</div>
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="记录" sub="按结论状态筛选；搜索只匹配商品名">
            <div className="stack">
              <SearchBar value={q} onChange={setQ} placeholder="搜商品名" ariaLabel="在历史里搜商品名" />
              <Filters value={filter} options={FILTER_OPTIONS} onChange={setFilter} ariaLabel="按结论状态筛选" />

              {groups.length ? (
                <div className="timeline">
                  {groups.map((g) => (
                    <div className="timeline__item" key={g.key}>
                      <div className="u3-day">{g.label}</div>
                      <div className="stack stack--sm">
                        {g.items.map((r) => (
                          <Card key={r.id} className="stack stack--sm">
                            <div className="u3-rec">
                              <StateBadge outcome={r.liveStatus} size={34} label={r.ruledCount ? undefined : '配料与营养逐条解读'} />
                              <div className="u3-rec__main stack stack--sm">
                                <div className="row row--between">
                                  <span className="u3-rec__title">{r.name}</span>
                                  <span className="tiny num">{timeLabel(r.at)}</span>
                                </div>
                                <p className="muted u3-wrap-text">{r.liveSentence}</p>
                                <div className="row" style={{ gap: 6 }}>
                                  <span className="tag tag--plain">{r.ruledCount ? OUTCOME_LABEL[r.liveStatus] : '配料与营养逐条解读'}</span>
                                  <SourceBadge kind={SOURCE[r.source].kind} label={SOURCE[r.source].label} />
                                  {r.ruledCount ? <span className="tag tag--plain">{r.ruledCount} 条可核对声称</span> : null}
                                  {r.unruledCount ? <span className="tag tag--plain">{r.unruledCount} 条未收录规则</span> : null}
                                  {!r.ruledCount && !r.unruledCount ? <span className="tag tag--plain">未标示含量声称</span> : null}
                                  {r.category ? <span className="tag tag--plain">{r.category}</span> : null}
                                </div>
                                <div className="btn-row">
                                  <Link className="btn btn--soft btn--sm" to={`/result/${r.id}`}>
                                    看结论
                                    <Icon name="chevron-right" size={16} />
                                  </Link>
                                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => reverify(r)}>
                                    <Icon name="refresh" size={16} />
                                    重新核验
                                  </button>
                                  <Link className="btn btn--ghost btn--sm" to={`/share?id=${r.id}`}>
                                    <Icon name="share" size={16} />
                                    分享卡
                                  </Link>
                                </div>
                              </div>
                            </div>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Card>
                  <EmptyState
                    art="card"
                    title="这个筛选下没有记录"
                    text="换一个结论状态，或清空搜索词再看全部记录。"
                    actions={
                      <button
                        type="button"
                        className="btn btn--soft btn--sm"
                        onClick={() => {
                          setFilter('all')
                          setQ('')
                        }}
                      >
                        清除筛选
                      </button>
                    }
                  />
                </Card>
              )}
            </div>
          </Section>

          <Section title="清空" sub="清空后无法恢复，重要记录请先导出备份">
            {confirming ? (
              <div className="u3-confirm stack stack--sm">
                <strong>确定清空全部核验历史？</strong>
                <p className="tiny">会删掉 {records.length} 条记录，收藏、笔记、纠错与贡献草稿不受影响。</p>
                <div className="btn-row">
                  <button type="button" className="btn btn--primary btn--sm" onClick={clear}>
                    <Icon name="trash" size={16} />
                    确认清空
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirming(false)}>
                    先不清空
                  </button>
                </div>
              </div>
            ) : (
              <div className="btn-row">
                <button type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>
                  <Icon name="trash" size={18} />
                  清空核验历史
                </button>
                <Link className="btn btn--ghost" to="/me">
                  去导出备份
                </Link>
              </div>
            )}
          </Section>
        </>
      ) : (
        <>
          <Card>
            <EmptyState
              art="shelf"
              title="还没有核验记录"
              text="核验一次之后，这里会按时间列出每次的结论摘要。拍照不是必经流程，手动录入标签信息同样可以。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    去拍照核验
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/scan/review">
                    手动录入
                  </Link>
                </>
              }
            />
          </Card>

          <Section title="先看看社区上传档案" sub="来自社区用户的真实商品图与标签图">
            <div className="stack stack--sm">
              {archiveProducts.slice(0, 3).map((p) => (
                <ArchiveCard key={p.id} product={p} no={p.no} to={`/products/${p.id}`} claimCount={p.claims.length} />
              ))}
              <p className="tiny">
                档案按图转录 <SourceBadge kind="provided" />
              </p>
            </div>
          </Section>
        </>
      )}

      <Disclaimer kind="user" />
    </div>
  )
}
