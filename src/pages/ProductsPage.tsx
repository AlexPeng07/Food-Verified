import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../components/States'
import { MascotNote } from '../components/Mascot'
import { ArchiveCard } from '../components/domain'
import { Card, Filters, SearchBar, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct } from '../lib/engine'
import { demoProducts, demoProductsNote } from '../lib/seed'

/**
 * 商品档案库 `/products` —— 搜索、品类筛选、来源角标（15 §3.6）
 * 现有档案全部为合成示例，真实包装实拍尚未入库。
 */
export default function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [cat, setCat] = useState('全部')
  const [claimFilter, setClaimFilter] = useState('全部声称')
  const [claimMore, setClaimMore] = useState(false)

  const categories = useMemo(() => ['全部', ...Array.from(new Set(demoProducts.map((p) => p.category).filter(Boolean) as string[]))], [])
  const claimOptions = useMemo(() => Array.from(new Set(demoProducts.flatMap((p) => p.claims.map((c) => c.text)))), [])

  const list = useMemo(() => {
    const key = q.trim().toLowerCase()
    return demoProducts.filter((p) => {
      if (cat !== '全部' && p.category !== cat) return false
      if (claimFilter !== '全部声称' && !p.claims.some((c) => c.text === claimFilter)) return false
      if (!key) return true
      return (
        p.name.toLowerCase().includes(key) ||
        (p.category ?? '').toLowerCase().includes(key) ||
        p.claims.some((c) => c.text.toLowerCase().includes(key)) ||
        p.ingredientsText.toLowerCase().includes(key)
      )
    })
  }, [q, cat, claimFilter])

  const submit = () => {
    const next = new URLSearchParams(params)
    if (q.trim()) next.set('q', q.trim())
    else next.delete('q')
    setParams(next, { replace: true })
  }

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <span className="tag tag--moss">档案库</span>
          <SourceBadge kind="demo" />
        </div>
        <h1>商品档案</h1>
        <p className="lead">可按商品名、品类、声称或配料搜索。点进档案可以看到逐条结论、条款与营养表。</p>
      </header>

      <div className="toolbar">
        <div style={{ flex: '1 1 280px' }}>
          <SearchBar value={q} onChange={setQ} onSubmit={submit} placeholder="搜商品名、声称或配料" ariaLabel="搜索档案" />
        </div>
        <span className="count">{list.length} 件</span>
      </div>

      <Card className="card--sunken">
        <MascotNote
          pose="magnifier"
          text={`${demoProducts.length} 件示例档案，可以按品类、声称或配料搜。点进档案能看到逐条结论与条款。`}
          size={84}
        />
      </Card>

      <Filters value={cat} options={categories.map((c) => ({ value: c, label: c }))} onChange={setCat} ariaLabel="按品类筛选" />

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Filters
          value={claimFilter}
          options={[{ value: '全部声称', label: '全部声称' }, ...claimOptions.slice(0, claimMore ? claimOptions.length : 6).map((c) => ({ value: c, label: c }))]}
          onChange={setClaimFilter}
          ariaLabel="按声称筛选"
        />
        {claimOptions.length > 6 ? (
          <button type="button" className="link-btn" aria-expanded={claimMore} onClick={() => setClaimMore((v) => !v)}>
            {claimMore ? '收起声称' : `更多声称（${claimOptions.length - 6}）`}
          </button>
        ) : null}
      </div>

      {list.length ? (
        <div className="stack stack--sm">
          {list.map((p) => {
            const ev = evaluateProduct(p)
            return (
              <ArchiveCard
                key={p.id}
                product={p}
                no={`A-${1023 + demoProducts.indexOf(p)}`}
                to={`/products/${p.id}`}
                claimCount={p.claims.length}
                summary={ev.summary.sentence}
              />
            )
          })}
        </div>
      ) : (
        <>
          <Card>
            <EmptyState
              art="card"
              title="没有匹配的档案"
              text="换个关键词，或者先看看下面三件示例。"
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setCat('全部')
                      setClaimFilter('全部声称')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    拍照核验
                  </Link>
                </>
              }
            />
          </Card>
          <div className="stack stack--sm" style={{ marginTop: 'var(--sp-3)' }}>
            <div className="row row--between">
              <span className="tiny">先看这三件示例</span>
              <SourceBadge kind="demo" />
            </div>
            {demoProducts.slice(0, 3).map((p, i) => (
              <ArchiveCard key={p.id} product={p} no={`A-${1023 + i}`} to={`/products/${p.id}`} claimCount={p.claims.length} />
            ))}
          </div>
        </>
      )}

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span className="tiny">四类角标：</span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="demo" /> <span className="tiny">合成示例，不是真实商品</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="photo" /> <span className="tiny">真实包装照片</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="synthetic" /> <span className="tiny">合成标签图，仅演示</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="ref" /> <span className="tiny">参考值，不是标签标示值</span>
          </span>
        </div>
        <p className="tiny">{demoProductsNote}</p>
        <p className="tiny">{COPY.demoNote}</p>
      </Card>
    </div>
  )
}
