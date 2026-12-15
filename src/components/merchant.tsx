import { Link } from 'react-router-dom'
import { Icon } from './Icons'
import { EmptyState } from './States'
import { Card } from './ui'
import { LEVEL_LABEL, type FixItem } from '../lib/selfcheck'
import { listProducts, type MerchantProduct } from '../lib/models'

export function ProductPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (id: string) => void
}) {
  const products = listProducts()
  if (!products.length) {
    return (
      <Card>
        <EmptyState
          art="box"
          title="还没有产品档案"
          text="先选一个业态、建一份档案，才能做三项自查。"
          actions={
            <>
              <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                去建档
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/merchant">
                回工作台
              </Link>
            </>
          }
        />
      </Card>
    )
  }
  return (
    <div className="row" style={{ gap: 8 }}>
      <label className="field__label" htmlFor="product-picker">
        当前产品
      </label>
      <select id="product-picker" className="select" style={{ maxWidth: 360 }} value={value} onChange={(e) => onChange(e.target.value)}>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}（v{p.version}）
          </option>
        ))}
      </select>
      <Link className="link-btn" to={`/merchant/products/new?id=${value}`}>
        编辑
      </Link>
    </div>
  )
}

export function FixCard({ item }: { item: FixItem }) {
  return (
    <article className="fix">
      <div className="fix__head">
        <strong className="fix__title">{item.title}</strong>
        <span className={`level level--${item.level}`}>{LEVEL_LABEL[item.level]}</span>
      </div>
      <div className="tri">
        <span className="tri__k">问题</span>
        <p>{item.problem}</p>
        <span className="tri__k">依据</span>
        <p className="cite__code">{item.basis}</p>
        <span className="tri__k">建议</span>
        <p>{item.suggestion}</p>
      </div>
      {item.citations.length ? (
        <p className="tiny">
          条款：{item.citations.map((c) => `${c.standardCode} ${c.clause}`).join('；')}
        </p>
      ) : null}
    </article>
  )
}

/** 某项自查的风险计数（必改 / 建议改 / 提示），用于首屏概览 */
export function LevelCounts({ fixes, label }: { fixes: FixItem[]; label?: string }) {
  const counts = { must: 0, should: 0, tip: 0 }
  for (const f of fixes) counts[f.level] += 1
  return (
    <div className="row" style={{ gap: 8 }} aria-label={label ?? '待改项统计'}>
      <span className="level level--must">必改 {counts.must}</span>
      <span className="level level--should">建议改 {counts.should}</span>
      <span className="level level--tip">提示 {counts.tip}</span>
    </div>
  )
}

export function ProductRow({ product, summary }: { product: MerchantProduct; summary?: string }) {
  return (
    <Link to={`/merchant/products/new?id=${product.id}`} className="list__item">
      {product.images?.front ? (
        <span className="prod-thumb">
          <img src={product.images.front} alt={`${product.name} 商品图`} loading="lazy" />
        </span>
      ) : null}
      <span className="list__main">
        <span className="list__title">
          {product.name}
          <span className="tag tag--plain num" style={{ marginLeft: 6 }}>
            v{product.version}
          </span>
          {product.sample ? <span className="tag tag--stone" style={{ marginLeft: 6 }}>示例</span> : null}
          {product.public ? <span className="tag tag--moss" style={{ marginLeft: 6 }}>已公示</span> : <span className="tag tag--stone" style={{ marginLeft: 6 }}>未公示</span>}
        </span>
        <span className="list__sub">
          {product.spec ? `${product.spec} · ` : ''}
          {product.category ? `${product.category} · ` : ''}
          {product.claims.length} 条声称 · 更新于 {new Date(product.updatedAt).toLocaleString('zh-CN')}
          {summary ? ` · ${summary}` : ''}
        </span>
      </span>
      <Icon name="chevron-right" size={18} />
    </Link>
  )
}
