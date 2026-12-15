import { Link, useParams } from 'react-router-dom'
import { ProductReport } from '../components/ProductReport'
import { EmptyState } from '../components/States'
import { Card, PageHead } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct } from '../lib/engine'
import { allProductById } from '../lib/seed'

/**
 * 档案详情 `/products/:id` —— 与核验结果共用完整的报告展示；
 * 支持社区上传（arch-*，商品图 + 标签图）与合成示例（demo-*，合成标签图）。
 */
export default function ProductDetailPage() {
  const { id } = useParams()
  const product = id ? allProductById.get(id) : undefined

  if (!product) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="商品档案" title="没有找到这件档案" lead="可能编号有误，或这件档案已经调整。可以回档案库换一件，也可以拍一件包装走一遍核验流程。" />
        <Card>
          <EmptyState
            art="shelf"
            title={COPY.noArchive}
            text="从下方入口继续即可。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/scan">
                  拍照核验
                </Link>
                <Link className="btn btn--soft btn--sm" to="/products">
                  回到档案库
                </Link>
              </>
            }
          />
        </Card>
      </div>
    )
  }

  const evaluation = evaluateProduct(product)
  return <ProductReport product={product} evaluation={evaluation} variant="archive" />
}
