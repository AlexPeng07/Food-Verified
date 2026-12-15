import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ProductReport } from '../components/ProductReport'
import { ErrorState } from '../components/States'
import { Card } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct } from '../lib/engine'
import { decodePayload } from '../lib/payload'
import { allProductById } from '../lib/seed'
import { getHistory, getProduct, productToData, getBusiness } from '../lib/models'
import type { ProductData } from '../lib/types'

function resolveProduct(id?: string, d?: string): { product?: ProductData; faq?: { q: string; a: string }[]; hashOk?: boolean; error?: 'broken' | 'version' | 'alias' | 'missing' } {
  if (d) {
    const dec = decodePayload(d)
    if (!dec.ok || !dec.product) return { error: dec.reason === 'version' ? 'version' : dec.reason === 'alias-missing' ? 'alias' : 'broken' }
    return { product: dec.product, faq: dec.faq, hashOk: dec.hashOk }
  }
  if (!id) return { error: 'missing' }
  const hist = getHistory(id)
  if (hist) return { product: hist.product }
  const known = allProductById.get(id)
  if (known) return { product: known }
  const mp = getProduct(id)
  if (mp) return { product: productToData(mp, getBusiness()) }
  return { error: 'missing' }
}

/**
 * 核验结果 `/result/:id` 与 `/result?d=`（15 §3.5）
 * 与商品档案共用完整的报告展示；顶部文案与操作入口略有差异。
 */
export default function ResultPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const d = params.get('d') ?? undefined

  const resolved = useMemo(() => resolveProduct(id, d), [id, d])
  const product = resolved.product
  const evaluation = useMemo(() => (product ? evaluateProduct(product) : null), [product])

  if (!product || !evaluation) {
    const broken = resolved.error === 'broken' || resolved.error === 'version'
    return (
      <Card>
        <ErrorState
          title={broken ? COPY.qrDamaged : resolved.error === 'alias' ? COPY.qrNoData : '没有找到这件商品的核验记录'}
          text={broken ? '可能是截图或转发过程中被改动。可以手动录入标签信息继续核验。' : resolved.error === 'alias' ? undefined : '这次核验已记入你的历史记录，可随时回看。'}
          actions={
            <>
              <Link className="btn btn--primary btn--sm" to="/scan/review">
                手动录入
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/scan">
                重新拍
              </Link>
            </>
          }
          detail={`解析结果：${resolved.error ?? 'missing'}${resolved.hashOk === false ? '（载荷哈希不匹配）' : ''}`}
        />
      </Card>
    )
  }

  return (
    <ProductReport
      product={product}
      evaluation={evaluation}
      variant="result"
      faq={resolved.faq}
      hashOk={resolved.hashOk}
      d={d}
    />
  )
}
