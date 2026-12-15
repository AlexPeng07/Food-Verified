import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ProductReport } from '../components/ProductReport'
import { ErrorState } from '../components/States'
import { Card, PageHead } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct } from '../lib/engine'
import { decodePayload } from '../lib/payload'
import { allProductById } from '../lib/seed'
import { getHistory, getProduct, productToData, getBusiness } from '../lib/models'
import { withDemoMerchantImage } from '../lib/demoData'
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
  if (mp) return { product: productToData(withDemoMerchantImage(mp), getBusiness()) }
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
    const missing = resolved.error === 'missing'
    const title = missing ? '还没有可回看的核验记录' : broken ? '这张二维码暂时打不开' : '这份公示码没有对应到商品'
    const lead = missing
      ? '拍一件包装，或从商品档案里挑一件，就能看到逐条结论与条款依据。'
      : broken
        ? '可能是截图或转发过程中被改动，可以重新扫描完整二维码，或手动录入标签信息继续核验。'
        : '可以让商家重新出示公示二维码，或先手动录入标签信息再核验。'
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="核验结果" title={title} lead={lead} />
        <Card>
          <ErrorState
            title={missing ? '从档案库挑一件，或直接拍照录入' : broken ? COPY.qrDamaged : COPY.qrNoData}
            text={missing ? '也可以在下方换一种方式继续。' : '换一种方式继续：手动录入标签信息，同样能得到逐条结论。'}
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/scan/review">
                  手动录入
                </Link>
                <Link className="btn btn--soft btn--sm" to="/scan">
                  重新拍
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/products">
                  看商品档案
                </Link>
              </>
            }
          />
        </Card>
      </div>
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
