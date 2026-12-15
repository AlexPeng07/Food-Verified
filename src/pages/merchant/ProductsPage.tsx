import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { ProductRow } from '../../components/merchant'
import { Card } from '../../components/ui'
import { getBusiness, listProducts } from '../../lib/models'
import { withDemoMerchantImage } from '../../lib/demoData'
import { runSelfCheck } from '../../lib/selfcheck'

/**
 * 产品列表 `/merchant/products`
 */
export default function MerchantProductsPage() {
  const business = getBusiness()
  const products = useMemo(() => listProducts().map(withDemoMerchantImage), [])

  return (
    <div className="stack stack--lg">
      <header className="row row--between">
        <div>
          <span className="tag tag--ochre">产品</span>
          <h1 style={{ marginTop: 6 }}>产品列表</h1>
          <p className="lead">每次保存都会生成一个版本，可以回看。</p>
        </div>
        <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
          <Icon name="plus" size={18} />
          新建
        </Link>
      </header>

      {products.length ? (
        <>
          <Card className="card--sunken">
            <MascotNote
              pose="magnifier"
              text={`共 ${products.length} 件产品。每保存一次就多一个版本，可以回看改了哪些字段。`}
              size={84}
            />
          </Card>
          <div className="list">
            {products.map((p) => {
              const c = runSelfCheck(p, business)
              const summary = c.counts.must ? `${c.counts.must} 项必改` : c.counts.should ? `${c.counts.should} 项建议改` : '无待改项'
              return <ProductRow key={p.id} product={p} summary={summary} />
            })}
          </div>
        </>
      ) : (
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="拍照不是必须的，照着标签填也能建档。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                  建第一个档案
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/merchant">
                  回工作台
                </Link>
              </>
            }
          />
        </Card>
      )}

      <div className="btn-row">
        <Link className="btn btn--ghost btn--sm" to="/merchant/import">
          批量导入
        </Link>
        <Link className="btn btn--ghost btn--sm" to="/merchant/export">
          导出备份
        </Link>
      </div>
    </div>
  )
}
