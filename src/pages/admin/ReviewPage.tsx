import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/admin.css'
import { Icon, OUTCOME_LABEL, StateBadge } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { AllergenCard, IngredientFlow, NutritionTable, VerdictBar } from '../../components/domain'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { evaluateProduct } from '../../lib/engine'
import { allProductById } from '../../lib/seed'
import { listContributions } from '../../lib/models'
import { buildQueue, CHECK_ITEMS, decisionOf, saveDecision, STATUS_LABEL, type ReviewStatus } from '../../lib/review'
import { CLAIM_ID_BY_ALIAS } from '../../lib/payload'

/**
 * 逐项复核 /admin/review/:id —— 字段、声称、条款、缺数据输出；决定只写本机
 */
export default function ReviewPage() {
  const { id } = useParams()
  const queue = useMemo(() => buildQueue(), [])
  const item = queue.find((q) => q.id === id)
  const local = listContributions().find((c) => c.id === id)
  const demo = allProductById.get(id ?? '')

  const product = local?.product ?? demo
  const [checks, setChecks] = useState<string[]>(() => decisionOf(id ?? '')?.checks ?? [])
  const [status, setStatus] = useState<ReviewStatus>(() => decisionOf(id ?? '')?.status ?? 'pending')
  const [saved, setSaved] = useState('')

  const ev = useMemo(() => (product ? evaluateProduct(product) : null), [product])

  if (!item || !product || !ev) {
    return (
      <Card>
        <EmptyState
          art="frame"
          title="队列里没有这一条"
          text="可能是链接里的编号不对，或者这条记录已经不在本机。"
          actions={
            <Link className="btn btn--primary btn--sm" to="/admin">
              回队列
            </Link>
          }
        />
      </Card>
    )
  }

  const decide = (next: ReviewStatus) => {
    saveDecision({ targetId: product.id, targetName: product.name, status: next, checks })
    setStatus(next)
    setSaved(`已记为「${STATUS_LABEL[next]}」，只保存在这台设备。`)
  }

  const boundRules = ev.claims.map((c) => ({
    claim: c.claimText,
    ruleId: c.ruleId,
    expectedId: CLAIM_ID_BY_ALIAS[Object.keys(CLAIM_ID_BY_ALIAS).find((a) => c.claimText.includes(a)) ?? ''] ?? null,
  }))

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow={`复核 · ${item.kind}`}
        title={product.name}
        lead={`${product.spec ?? '未填规格'} · ${product.category ?? '未填品类'} · ${product.claims.length} 条声称`}
        right={
          <span className={`ad-badge ${status === 'approved' ? 'ad-badge--active' : status === 'pending' ? 'ad-badge--draft' : 'ad-badge--pending'}`}>
            {STATUS_LABEL[status]}
          </span>
        }
      />

      <div className="ad-actions">
        <Link className="btn btn--ghost btn--sm" to="/admin">
          <Icon name="arrow-left" size={16} />
          回队列
        </Link>
        <Link className="btn btn--ghost btn--sm" to={`/products/${product.id}`}>
          看前台档案
        </Link>
        <SourceBadge kind={item.kind === '示例档案' ? 'demo' : 'crowd'} label={item.kind} />
      </div>

      {saved ? <Notice tone="moss">{saved}</Notice> : null}

      <div className="ad-grid ad-grid--split">
        <div className="stack">
          <Section title="标签字段" sub="逐项与包装原文核对">
            <Card className="stack stack--sm">
              <div className="ad-row">
                <span className="ad-row__k">名称</span>
                <span className="ad-row__v">{product.name}</span>
              </div>
              <div className="ad-row">
                <span className="ad-row__k">规格</span>
                <span className="ad-row__v">{product.spec ?? '未填'}</span>
              </div>
              <div className="ad-row">
                <span className="ad-row__k">品类</span>
                <span className="ad-row__v">{product.category ?? '未填'}</span>
              </div>
              <div className="ad-row">
                <span className="ad-row__k">标示基准</span>
                <span className="ad-row__v">{product.basis.type}</span>
              </div>
              <div className="ad-row">
                <span className="ad-row__k">来源</span>
                <span className="ad-row__v">{ev.dataSource}</span>
              </div>
              <div className="ad-row">
                <span className="ad-row__k">配料表</span>
                <span className="ad-row__v" style={{ textAlign: 'left' }}>
                  {product.ingredientsText || '未提供'}
                </span>
              </div>
            </Card>
          </Section>

          <Section title="逐条声称与结论" sub="核对绑定是否正确、条款是否对得上">
            <div className="stack">
              {ev.claims.length ? (
                ev.claims.map((c) => (
                  <div key={c.claimText} className="stack stack--sm">
                    <div className="row row--between">
                      <span className="row" style={{ gap: 8 }}>
                        <StateBadge outcome={c.current.status} size={26} />
                        <strong>{c.claimText}</strong>
                      </span>
                      <span className="tag tag--plain">规则 {c.ruleId ?? '未收录'}</span>
                    </div>
                    <VerdictBar ev={c} defaultOpen />
                  </div>
                ))
              ) : (
                <Card>
                  <p className="muted">这件商品未标示含量声称，结果页会按配料表与营养成分表生成逐条解读。</p>
                </Card>
              )}
            </div>
          </Section>

          <Section title="声称绑定检查" sub="看写法和规则是否一一对上">
            <div className="ad-scroll">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>原文</th>
                    <th>绑定规则</th>
                    <th>别名推断</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {boundRules.map((b) => (
                    <tr key={b.claim}>
                      <td>{b.claim}</td>
                      <td className="ad-code">{b.ruleId ?? '—'}</td>
                      <td className="ad-code">{b.expectedId ?? '—'}</td>
                      <td>
                        {b.ruleId && b.expectedId && b.ruleId !== b.expectedId ? (
                          <span className="ad-badge ad-badge--pending">不一致</span>
                        ) : (
                          <span className="ad-badge ad-badge--active">一致</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="配料与致敏">
            <Card className="stack stack--sm">
              <IngredientFlow nodes={ev.ingredients} />
              <AllergenCard hits={ev.allergens} />
            </Card>
          </Section>

          <Section title="营养成分表">
            <Card>
              <NutritionTable product={product} evaluation={ev} />
            </Card>
          </Section>
        </div>

        <div className="stack">
          <Card className="stack stack--sm">
            <div className="row" style={{ gap: 8 }}>
              <Mascot pose="write" size={64} />
              <strong>复核清单</strong>
            </div>
            <div className="stack stack--sm">
              {CHECK_ITEMS.map((c) => (
                <label key={c} className="check">
                  <input
                    type="checkbox"
                    checked={checks.includes(c)}
                    onChange={() =>
                      setChecks((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
                    }
                  />
                  <span>{c}</span>
                </label>
              ))}
            </div>
            <p className="ad-note">
              四项都勾选才建议通过。通过表示这条记录在本机已完成核对。
            </p>
            <div className="ad-actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => decide('approved')} disabled={checks.length < CHECK_ITEMS.length}>
                通过
              </button>
              <button type="button" className="btn btn--soft btn--sm" onClick={() => decide('returned')}>
                退回
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => decide('flagged')}>
                标记待核验
              </button>
            </div>
            {checks.length < CHECK_ITEMS.length ? <p className="ad-note">还要勾选 {CHECK_ITEMS.length - checks.length} 项才能通过。</p> : null}
          </Card>

          <Card className="stack stack--sm">
            <strong>结论汇总</strong>
            <p className="muted">{ev.summary.sentence}</p>
            <div className="ad-row">
              <span className="ad-row__k">整体状态</span>
              <span className="ad-row__v row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                <StateBadge outcome={ev.summary.status} size={22} />
                {OUTCOME_LABEL[ev.summary.status]}
              </span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">判定基准日</span>
              <span className="ad-row__v">{ev.judgeDate}</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">规则版本</span>
              <span className="ad-row__v ad-code">{ev.ruleVersion}</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">数据来源</span>
              <span className="ad-row__v">{ev.dataSource}</span>
            </div>
          </Card>

          {item.kind === '本机贡献' && local ? (
            <Card className="card--flat stack stack--sm">
              <strong>本机贡献</strong>
              <p className="ad-note">
                提交于 {new Date(local.at).toLocaleString('zh-CN')}，状态「{local.status}」。贡献数据只在本机，没有上传。
              </p>
            </Card>
          ) : null}

          <Card className="card--flat stack stack--sm">
            <p className="ad-note">复核决定只写在本机，不修改种子数据，也不对外发布。</p>
            <Disclaimer kind="user" />
          </Card>
        </div>
      </div>
    </div>
  )
}
