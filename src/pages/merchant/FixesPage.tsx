import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { FixCard } from '../../components/merchant'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Filters } from '../../components/ui'
import { getBusiness, listProducts } from '../../lib/models'
import { LEVEL_LABEL, runSelfCheck, type FixLevel } from '../../lib/selfcheck'

/**
 * 修正清单 `/merchant/fixes` —— 三级（必改 / 建议改 / 提示），可打印
 */
export default function FixesPage() {
  const business = getBusiness()
  const products = listProducts()
  const [scope, setScope] = useState<string>('all')

  const all = useMemo(() => {
    const list = products.map((p) => ({ p, c: runSelfCheck(p, business) }))
    return scope === 'all' ? list : list.filter((x) => x.p.id === scope)
  }, [products, business, scope])

  const flat = all.flatMap((x) => x.c.fixes.map((f) => ({ ...f, productName: x.p.name, productId: x.p.id })))
  const groups: FixLevel[] = ['must', 'should', 'tip']
  const counts = { must: flat.filter((f) => f.level === 'must').length, should: flat.filter((f) => f.level === 'should').length, tip: flat.filter((f) => f.level === 'tip').length }

  return (
    <div className="stack stack--lg">
      <header className="row row--between">
        <div>
          <span className="tag tag--ochre">修正清单</span>
          <h1 style={{ marginTop: 6 }}>要改的地方</h1>
          <p className="lead">按“必改 → 建议改 → 提示”排序。每一项都写了问题、依据和建议。</p>
        </div>
        <button type="button" className="btn btn--soft btn--sm no-print" onClick={() => window.print()}>
          <Icon name="print" size={18} />
          打印
        </button>
      </header>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="think" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {flat.length
              ? `共 ${flat.length} 条待改：必改 ${counts.must}、建议改 ${counts.should}、提示 ${counts.tip}。先看必改的。`
              : '未发现需要修改的项，可以生成公示码了。'}
          </div>
        </div>
      </Card>

      {products.length ? (
        <Filters
          value={scope}
          options={[{ value: 'all', label: `全部产品（${products.length}）` }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
          onChange={setScope}
          ariaLabel="按产品筛选"
        />
      ) : null}

      <div className="row" style={{ gap: 8 }}>
        <span className="level level--must">必改 {counts.must}</span>
        <span className="level level--should">建议改 {counts.should}</span>
        <span className="level level--tip">提示 {counts.tip}</span>
      </div>

      {!products.length ? (
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="建一份档案后，这里会把必改、建议改、提示分三级列出来。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                  先建档
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/merchant">
                  回工作台
                </Link>
              </>
            }
          />
        </Card>
      ) : !flat.length ? (
        <Card className="card--sunken">
          <div className="mascot-slot">
            <div style={{ flex: 'none', width: 96 }}>
              <Mascot pose="thumb" size={96} />
            </div>
            <div className="bubble" style={{ marginBottom: 10 }}>
              未发现需要修改的项。可以生成公示码了。
            </div>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => window.print()}>
              <Icon name="print" size={18} />
              打印自查结果
            </button>
            <Link className="btn btn--ghost btn--sm" to="/merchant/public">
              去生成公示码
            </Link>
          </div>
        </Card>
      ) : (
        groups.map((g) => {
          const items = flat.filter((f) => f.level === g)
          if (!items.length) return null
          return (
            <section key={g} className="stack">
              <div className="row row--between">
                <h2 className="section__title">
                  {LEVEL_LABEL[g]}（{items.length}）
                </h2>
              </div>
              {items.map((f) => (
                <div key={`${f.productId}-${f.id}`} className="stack stack--sm">
                  {scope === 'all' ? <span className="tiny">{f.productName}</span> : null}
                  <FixCard item={f} />
                </div>
              ))}
            </section>
          )
        })
      )}

      <Card className="stack stack--sm">
        <p className="tiny">打印时建议用 A4 纵向，每项一条，不跨页。</p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
