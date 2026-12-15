import { Link, useParams } from 'react-router-dom'
import { ProductReport } from '../components/ProductReport'
import { EmptyState } from '../components/States'
import { Card } from '../components/ui'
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
      <Card>
        <EmptyState
          art="shelf"
          title={COPY.noArchive}
          text="可以拍一件包装，走一遍核验流程。"
          actions={
            <>
              <Link className="btn btn--primary btn--sm" to="/scan">
                拍照核验
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/products">
                回到档案库
              </Link>
            </>
          }
        />
      </Card>
    )
  }

  const evaluation = evaluateProduct(product)
  return <ProductReport product={product} evaluation={evaluation} variant="archive" />
}
