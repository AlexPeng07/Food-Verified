import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/admin.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Filters, PageHead, Section } from '../../components/ui'
import { buildQueue, decisionOf, listDecisions, STATUS_LABEL, type ReviewStatus } from '../../lib/review'
import { activeClaimCount, archiveProducts, claims, claimsUpdatedAt, demoProducts, draftClaimCount, labelFixtures } from '../../lib/seed'
import { evaluateProduct } from '../../lib/engine'

/**
 * 复核队列 /admin —— 本机贡献 + 示例档案，按状态筛选
 */
export default function QueuePage() {
  const [, setTick] = useState(0)
  const [filter, setFilter] = useState<'all' | ReviewStatus>('all')

  const queue = useMemo(() => buildQueue(), [])
  const decisions = listDecisions()

  const rows = queue
    .map((q) => ({ ...q, decision: decisionOf(q.id) }))
    .filter((r) => (filter === 'all' ? true : (r.decision?.status ?? 'pending') === filter))

  const counts = {
    all: queue.length,
    pending: queue.filter((q) => !decisionOf(q.id) || decisionOf(q.id)?.status === 'pending').length,
    approved: queue.filter((q) => decisionOf(q.id)?.status === 'approved').length,
    returned: queue.filter((q) => decisionOf(q.id)?.status === 'returned').length,
    flagged: queue.filter((q) => decisionOf(q.id)?.status === 'flagged').length,
  }

  const activeRules = activeClaimCount
  const draftRules = draftClaimCount
  const fixtures = labelFixtures.length

  const consistency = useMemo(() => {
    let matched = 0
    let total = 0
    for (const p of demoProducts) {
      for (const claim of p.claims) {
        const exp = p.expected?.[claim.id ?? '']
        if (!exp) continue
        total += 1
        const ev = evaluateProduct(p).claims.find((c) => c.claimText === claim.text)
        if (ev && ev.current.status === exp.current) matched += 1
      }
    }
    return { matched, total }
  }, [])

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="复核台"
        title="待复核队列"
        lead={`离线工具，只在这台设备上工作。当前规则库 ${claims.length} 条：已核对 ${activeRules} 条、待核验 ${draftRules} 条；对外结论只使用 active 规则。`}
        right={
          <span className={`ad-badge ${draftRules === 0 ? 'ad-badge--active' : 'ad-badge--draft'}`}>
            规则库 active {activeRules}/{claims.length}
          </span>
        }
      />

      <div className="ad-stats">
        <div className="ad-stat">
          <span className="ad-stat__k">队列总数</span>
          <span className="ad-stat__v">{counts.all}</span>
          <span className="ad-stat__n">档案 {archiveProducts.length + demoProducts.length} 件（用户提供 {archiveProducts.length} + 示例 {demoProducts.length}）· 队列基于示例 {demoProducts.length}</span>
        </div>
        <div className="ad-stat ad-stat--ochre">
          <span className="ad-stat__k">待复核</span>
          <span className="ad-stat__v">{counts.pending}</span>
          <span className="ad-stat__n">未作出决定</span>
        </div>
        <div className="ad-stat ad-stat--moss">
          <span className="ad-stat__k">已通过</span>
          <span className="ad-stat__v">{counts.approved}</span>
          <span className="ad-stat__n">仅记在本机</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat__k">示例一致性</span>
          <span className="ad-stat__v">
            {consistency.matched}/{consistency.total}
          </span>
          <span className="ad-stat__n">与种子预期结论一致</span>
        </div>
      </div>

      <Card className="card--sunken">
        <div className="ad-grid ad-grid--split">
          <div className="stack stack--sm">
            <p className="muted">
              这一版复核台用来核对「标签字段 → 声称绑定 → 条款引用 → 缺数据输出」四件事。它不改种子、不改规则，也不需要登录。
            </p>
            <div className="ad-actions">
              <Link className="btn btn--soft btn--sm" to="/admin/rules">
                看规则库（{activeRules} 条 active{draftRules ? ` / ${draftRules} 条 draft` : ''}）
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/admin/standards">
                看标准库
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/admin/quality">
                看质量看板
              </Link>
            </div>
            <p className="ad-note">
              规则核对日期 {claimsUpdatedAt} · 合成标签图 {fixtures} 张 · 已作出的复核决定 {decisions.length} 条（本机）
            </p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="magnifier" size={104} />
          </div>
        </div>
      </Card>

      <Filters
        value={filter}
        options={[
          { value: 'all', label: `全部 ${counts.all}` },
          { value: 'pending', label: `待复核 ${counts.pending}` },
          { value: 'approved', label: `已通过 ${counts.approved}` },
          { value: 'returned', label: `已退回 ${counts.returned}` },
          { value: 'flagged', label: `待核验 ${counts.flagged}` },
        ]}
        onChange={(v) => {
          setFilter(v)
          setTick((t) => t + 1)
        }}
        ariaLabel="按复核状态筛选"
      />

      <Section title={`${rows.length} 条`} sub="点进去逐项核对">
        {rows.length ? (
          <div className="ad-scroll">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>来源</th>
                  <th className="num">声称</th>
                  <th>状态</th>
                  <th>最近决定</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>
                      <span className={`ad-badge ${r.kind === '示例档案' ? 'ad-badge--done' : 'ad-badge--pending'}`}>{r.kind}</span>
                      <div className="ad-note">{r.note}</div>
                    </td>
                    <td className="num">{r.claims}</td>
                    <td>
                      <span className={`ad-badge ${r.decision?.status === 'approved' ? 'ad-badge--active' : r.decision ? 'ad-badge--pending' : 'ad-badge--draft'}`}>
                        {STATUS_LABEL[r.decision?.status ?? 'pending']}
                      </span>
                    </td>
                    <td className="ad-note">{r.decision ? new Date(r.decision.at).toLocaleString('zh-CN') : '—'}</td>
                    <td>
                      <Link className="link-btn" to={`/admin/review/${r.id}`}>
                        进入复核
                        <Icon name="chevron-right" size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card>
            <EmptyState art="frame" title="这个筛选下没有条目" text="换一个状态，或看全部。" />
          </Card>
        )}
      </Section>

      <Card className="card--flat stack stack--sm">
        <p className="ad-note">
          复核台不连接服务端，所有决定只写在本机。它不构成合规认证，也不替代监管判定。
        </p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
