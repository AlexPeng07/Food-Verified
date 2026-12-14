import { Link } from 'react-router-dom'
import { Mascot } from '../../components/Mascot'
import { VerdictBar } from '../../components/domain'
import { FixCard, LevelCounts, ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, Section } from '../../components/ui'
import { EmptyState } from '../../components/States'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 声称自查 `/merchant/check/claim`
 */
export default function CheckClaimPage() {
  const { id, setId, product, check } = useMerchantProduct()

  if (!product || !check) {
    return <ProductPicker value={id} onChange={setId} />
  }

  const claimFixes = check.fixes.filter((f) => f.area === 'claim')

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">三项自查 · 一</span>
        <h1>声称自查</h1>
        <p className="lead">把包装上的宣传语逐条和标示值对一遍。每条都能展开条款。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <div className="row row--between" style={{ gap: 8 }}>
        <span className="tiny">
          {product.name} · {check.evaluation.claims.length} 条声称
        </span>
        <LevelCounts fixes={claimFixes} label="声称风险计数" />
      </div>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose={check.evaluation.claims.some((c) => c.current.status === 'not_meets') ? 'alert' : 'magnifier'} size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {check.evaluation.claims.length
              ? `共 ${check.evaluation.claims.length} 条声称：${check.evaluation.summary.sentence}`
              : '还没有声称。可以在建档页把宣传语加进来。'}
          </div>
        </div>
      </Card>

      <Section title="逐条结论" sub="点击“这条判断的依据”看条款原文">
        {check.evaluation.claims.length ? (
          <div className="stack">
            {check.evaluation.claims.map((c) => (
              <VerdictBar key={c.claimText} ev={c} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="frame"
              title="未识别到声称"
              text="这件产品的档案里还没有宣传语。可以到建档页把包装上的声称加进来，再回来核对。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                    去加声称
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/merchant/check/label">
                    下一步：标签完整性
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="怎么改" sub="问题—依据—建议">
        {claimFixes.length ? (
          <div className="stack">
            {claimFixes.map((f) => (
              <FixCard key={f.id} item={f} />
            ))}
          </div>
        ) : (
          <Notice tone="moss">声称这一项没有待改项。</Notice>
        )}
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/merchant/label-studio">
          去标签文案工坊改写
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看全部修正清单
        </Link>
        <Link className="btn btn--ghost" to="/merchant/check/label">
          下一步：标签完整性
        </Link>
      </div>

      <Disclaimer kind="merchant" />
    </div>
  )
}
