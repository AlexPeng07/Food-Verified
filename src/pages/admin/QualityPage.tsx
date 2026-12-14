import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/admin.css'
import { StateBadge } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Bar, Card, Disclaimer, Notice, PageHead, Section } from '../../components/ui'
import { evaluateProduct, OUTCOME_WORD } from '../../lib/engine'
import { activeClaimCount, additives, archiveProducts, claims, demoProducts, draftClaimCount, ingredients, labelFixtures, standards } from '../../lib/seed'
import { buildQueue, listDecisions } from '../../lib/review'
import type { Outcome } from '../../lib/types'

/**
 * 质量看板 /admin/quality —— 只展示由种子现算的数字，每项都写口径
 */
export default function QualityPage() {
  const consistency = useMemo(() => {
    let matched = 0
    let total = 0
    const mismatches: { product: string; claim: string; got: Outcome; want: Outcome }[] = []
    for (const p of demoProducts) {
      const ev = evaluateProduct(p)
      for (const claim of p.claims) {
        const exp = p.expected?.[claim.id ?? '']
        if (!exp) continue
        total += 1
        const got = ev.claims.find((c) => c.claimText === claim.text)?.current.status
        if (got === exp.current) matched += 1
        else if (got) mismatches.push({ product: p.name, claim: claim.text, got, want: exp.current as Outcome })
      }
    }
    return { matched, total, mismatches, rate: total ? (matched / total) * 100 : 0 }
  }, [])

  const distribution = useMemo(() => {
    const counts: Record<string, number> = { meets: 0, not_meets: 0, insufficient_evidence: 0, needs_check: 0 }
    for (const p of demoProducts) {
      for (const c of evaluateProduct(p).claims) counts[c.current.status] = (counts[c.current.status] ?? 0) + 1
    }
    return counts
  }, [])

  const totalClaims = Object.values(distribution).reduce((a, b) => a + b, 0)

  const coverage = useMemo(() => {
    const all = demoProducts.flatMap((p) => p.claims.map((c) => c.text))
    const bound = demoProducts.flatMap((p) => evaluateProduct(p).claims).filter((c) => c.ruleId !== null).length
    return { all: all.length, bound, unbound: all.length - bound }
  }, [])

  const decisionStats = useMemo(() => {
    const ds = listDecisions()
    return {
      total: ds.length,
      approved: ds.filter((d) => d.status === 'approved').length,
      returned: ds.filter((d) => d.status === 'returned').length,
      flagged: ds.filter((d) => d.status === 'flagged').length,
    }
  }, [])

  const queue = buildQueue()
  const draftRules = draftClaimCount
  const reviewedRules = activeClaimCount

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="质量看板"
        title="数据口径与一致性"
        lead={`这一页不放行业数字，只放由种子数据现算出来的指标，每项都写清口径与算法。档案共 ${archiveProducts.length + demoProducts.length} 件（用户提供 ${archiveProducts.length} + 示例 ${demoProducts.length}）。`}
        right={
          <span className={`ad-badge ${draftRules === 0 ? 'ad-badge--active' : 'ad-badge--draft'}`}>
            规则 active {reviewedRules} / {claims.length}
          </span>
        }
      />

      <div className="ad-stats">
        <div className="ad-stat ad-stat--moss">
          <span className="ad-stat__k">示例结论一致性</span>
          <span className="ad-stat__v">
            {consistency.matched}/{consistency.total}
          </span>
          <span className="ad-stat__n">引擎结果 = 种子预期</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat__k">声称绑定覆盖</span>
          <span className="ad-stat__v">
            {coverage.bound}/{coverage.all}
          </span>
          <span className="ad-stat__n">示例声称中能对上规则的</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat__k">配料词条</span>
          <span className="ad-stat__v">{ingredients.length}</span>
          <span className="ad-stat__n">可解释的配料</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat__k">添加剂词条</span>
          <span className="ad-stat__v">{additives.filter((a) => a.displayable).length}</span>
          <span className="ad-stat__n">另有待复核词条不展示</span>
        </div>
      </div>

      <Card className="card--sunken">
        <div className="row" style={{ gap: 14 }}>
          <Mascot pose="write" size={84} />
          <p className="muted" style={{ flex: 1 }}>
            一致性检查的做法：把每个示例商品的声称重新跑一遍规则引擎，和种子里写好的预期结论逐条对比。不一致就说明规则或数据有一边错了。
          </p>
        </div>
      </Card>

      <Section title="示例结论一致性" sub={`${consistency.total} 条带预期结论的声称`}>
        <Card className="stack">
          <Bar value={consistency.rate} label={`一致率 ${consistency.rate.toFixed(0)}%`} />
          <p className="tiny">
            一致 {consistency.matched} 条，不一致 {consistency.mismatches.length} 条。口径：只看种子里同时给了 expected 的声称，不含自由录入的商品。
          </p>
          {consistency.mismatches.length ? (
            <div className="ad-scroll">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>商品</th>
                    <th>声称</th>
                    <th>引擎给出</th>
                    <th>种子预期</th>
                  </tr>
                </thead>
                <tbody>
                  {consistency.mismatches.map((m, i) => (
                    <tr key={`${m.product}-${m.claim}-${i}`}>
                      <td>{m.product}</td>
                      <td>{m.claim}</td>
                      <td>{OUTCOME_WORD[m.got]}</td>
                      <td>{OUTCOME_WORD[m.want]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Notice tone="moss">全部一致。有改动后请重跑测试再回到这页确认。</Notice>
          )}
        </Card>
      </Section>

      <Section title="示例商品的结论分布" sub={`${totalClaims} 条声称`}>
        <Card className="stack">
          {(['meets', 'not_meets', 'insufficient_evidence', 'needs_check'] as Outcome[]).map((k) => (
            <div key={k} className="row" style={{ gap: 10 }}>
              <StateBadge outcome={k} size={24} />
              <span style={{ width: 84 }}>{OUTCOME_WORD[k]}</span>
              <span style={{ flex: 1 }}>
                <Bar value={totalClaims ? ((distribution[k] ?? 0) / totalClaims) * 100 : 0} label={`${OUTCOME_WORD[k]}占比`} />
              </span>
              <span className="num" style={{ width: 40, textAlign: 'right' }}>
                {distribution[k] ?? 0}
              </span>
            </div>
          ))}
          <p className="tiny">
            口径：8 件合成示例商品的全部声称。这个分布只反映示例集的设计，不代表真实商品的比例。
          </p>
        </Card>
      </Section>

      <Section title="规则与标准" sub="状态如实显示">
        <div className="ad-grid ad-grid--split">
          <Card className="stack stack--sm">
            <div className="ad-row">
              <span className="ad-row__k">规则总数</span>
              <span className="ad-row__v">{claims.length}</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">active 规则</span>
              <span className="ad-row__v">{reviewedRules}</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">draft 规则</span>
              <span className="ad-row__v">{draftRules}</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">标准份数</span>
              <span className="ad-row__v">{standards.length}</span>
            </div>
            <p className="tiny">
              {draftRules === 0
                ? `规则库 ${claims.length} 条均已按标准原文核对（active），对外结论附规则版本与核对日期，仅供参考。`
                : `仍有 ${draftRules} 条 draft 规则，相关结论附「规则待核验，仅供参考」。`}
            </p>
          </Card>
          <Card className="stack stack--sm">
            <div className="ad-row">
              <span className="ad-row__k">合成标签图</span>
              <span className="ad-row__v">{labelFixtures.length} 张</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">复核队列</span>
              <span className="ad-row__v">{queue.length} 条</span>
            </div>
            <div className="ad-row">
              <span className="ad-row__k">已作出决定</span>
              <span className="ad-row__v">
                {decisionStats.total}（通过 {decisionStats.approved} / 退回 {decisionStats.returned} / 待核验 {decisionStats.flagged}）
              </span>
            </div>
            <p className="tiny">复核决定只写在本机，不进入种子，也不影响对外结论。</p>
          </Card>
        </div>
      </Section>

      <Section title="回归测试口径" sub="代码级，不在页面里跑">
        <Card className="stack stack--sm">
          <p className="muted">
            边界测试写在 tests/engine.test.ts：覆盖 0.49 / 0.50 / 0.51 这类临界值、按份折算、措辞变体、配料括号归并、致敏置信度、载荷编解码同源，共 50 项。
          </p>
          <p className="tiny">口径说明：测试跑在开发机上，用种子数据与合成输入；页面不展示“准确率”，因为没有真实标注集。</p>
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn btn--ghost btn--sm" to="/admin/rules">
              看规则库
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/admin">
              回队列
            </Link>
          </div>
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <Notice tone="sand">本页所有数字都由本机种子现算，刷新后重算。没有服务端埋点，也没有用户行为统计。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
