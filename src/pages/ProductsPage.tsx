import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../components/States'
import { Icon } from '../components/Icons'
import { MascotNote } from '../components/Mascot'
import { ArchiveCard } from '../components/domain'
import { Card, Filters, Notice, SearchBar, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct } from '../lib/engine'
import { allProducts, archiveProducts, archiveProductsNote, demoProducts, demoProductsNote } from '../lib/seed'

type SourceFilter = '全部来源' | '社区上传' | '示例'

/**
 * 商品档案库 `/products` —— 搜索、品类/来源/声称筛选、来源角标（15 §3.6）
 * 档案 = 社区上传（按图转录）+ 合成示例（示例模式用），数量从种子数据实时统计。
 */
export default function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const sourceParam = params.get('source') ?? ''
  const sourceFromParam = (s: string): SourceFilter => (s === 'provided' ? '社区上传' : s === 'demo' ? '示例' : '全部来源')
  const [q, setQ] = useState(qParam)
  const [cat, setCat] = useState('全部')
  const [source, setSource] = useState<SourceFilter>(() => sourceFromParam(sourceParam))
  const [claimFilter, setClaimFilter] = useState('全部声称')
  const [claimMore, setClaimMore] = useState(false)

  useEffect(() => {
    setQ(qParam)
    setSource(sourceFromParam(sourceParam))
  }, [qParam, sourceParam])

  const categories = useMemo(() => ['全部', ...Array.from(new Set(allProducts.map((p) => p.category).filter(Boolean) as string[]))], [])
  const claimOptions = useMemo(() => Array.from(new Set(allProducts.flatMap((p) => p.claims.map((c) => c.text)))), [])

  const list = useMemo(() => {
    const key = q.trim().toLowerCase()
    return allProducts.filter((p) => {
      if (source === '社区上传' && p.source !== 'provided') return false
      if (source === '示例' && p.source !== 'demo') return false
      if (cat !== '全部' && p.category !== cat) return false
      if (claimFilter !== '全部声称' && !p.claims.some((c) => c.text === claimFilter)) return false
      if (!key) return true
      return (
        p.name.toLowerCase().includes(key) ||
        (p.brand ?? '').toLowerCase().includes(key) ||
        (p.category ?? '').toLowerCase().includes(key) ||
        p.claims.some((c) => c.text.toLowerCase().includes(key)) ||
        p.ingredientsText.toLowerCase().includes(key)
      )
    })
  }, [q, cat, source, claimFilter])

  const submit = () => {
    const next = new URLSearchParams(params)
    if (q.trim()) next.set('q', q.trim())
    else next.delete('q')
    if (source === '社区上传') next.set('source', 'provided')
    else if (source === '示例') next.set('source', 'demo')
    else next.delete('source')
    setParams(next, { replace: true })
  }

  const noOf = (p: (typeof allProducts)[number], fallbackIdx: number) =>
    p.no ?? `A-${1023 + (p.source === 'demo' ? demoProducts.indexOf(p) : fallbackIdx)}`

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="tag tag--moss">档案库</span>
          <SourceBadge kind="provided" label={`社区上传 ${archiveProducts.length}`} />
          <SourceBadge kind="demo" label={`示例 ${demoProducts.length}`} />
        </div>
        <h1>商品档案</h1>
        <p className="lead">
          {archiveProducts.length} 件社区上传档案（商品图与标签图按图转录）和 {demoProducts.length} 件合成示例。可按商品名、品类、来源、声称或配料搜索。
        </p>
        <div className="btn-row">
          <Link className="btn btn--primary btn--sm" to="/scan">
            <Icon name="scan" size={16} />
            扫码 / 拍照
          </Link>
          <Link className="btn btn--soft btn--sm" to="/foods">
            食物速查
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/home">
            回用户页
          </Link>
        </div>
      </header>

      <Notice tone="sand">
        带 <SourceBadge kind="demo" /> 的是合成示例（非真实商品），其中出现的「不满足」用于演示规则如何判定，不对应真实商品；带 <SourceBadge kind="provided" /> 的是社区用户上传的商品图与标签图，按图转录、按标示值逐条核对。
      </Notice>

      <div className="toolbar">
        <div style={{ flex: '1 1 280px' }}>
          <SearchBar value={q} onChange={setQ} onSubmit={submit} placeholder="搜商品名、品牌、声称或配料" ariaLabel="搜索档案" />
        </div>
        <span className="count">{list.length} 件</span>
      </div>

      <Card className="card--sunken">
        <MascotNote
          pose="magnifier"
          text={`共 ${allProducts.length} 件档案：${archiveProducts.length} 件社区上传、${demoProducts.length} 件示例。点进档案能看到逐条结论、条款与标签图；也可以点上方“扫码 / 拍照”识别新包装。`}
          size={84}
        />
      </Card>

      <Filters
        value={source}
        options={[
          { value: '全部来源', label: `全部来源 ${allProducts.length}` },
          { value: '社区上传', label: `社区上传 ${archiveProducts.length}` },
          { value: '示例', label: `示例 ${demoProducts.length}` },
        ]}
        onChange={(v) => setSource(v as SourceFilter)}
        ariaLabel="按来源筛选"
      />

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
          {list.map((p, i) => {
            const ev = evaluateProduct(p)
            return (
              <ArchiveCard
                key={p.id}
                product={p}
                no={noOf(p, i)}
                to={`/products/${p.id}`}
                claimCount={p.claims.length}
                summary={
                  p.claims.length
                    ? p.source === 'demo'
                      ? '合成示例 · 非真实商品，用于演示规则判定'
                      : ev.summary.sentence
                    : undefined
                }
                showMedia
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
              text="换个关键词或筛选条件，或者先看看下面三件示例。"
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setCat('全部')
                      setSource('全部来源')
                      setClaimFilter('全部声称')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    扫码 / 拍照
                  </Link>
                </>
              }
            />
          </Card>
          <div className="stack stack--sm" style={{ marginTop: 'var(--sp-3)' }}>
            <div className="row row--between">
              <span className="tiny">先看这三件社区上传档案</span>
              <SourceBadge kind="provided" />
            </div>
            {archiveProducts.slice(0, 3).map((p) => (
              <ArchiveCard key={p.id} product={p} no={p.no} to={`/products/${p.id}`} claimCount={p.claims.length} />
            ))}
          </div>
        </>
      )}

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span className="tiny">来源角标：</span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="provided" /> <span className="tiny">商品图与标签图由社区上传，按图转录</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="demo" /> <span className="tiny">合成示例，用于对照查看</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="photo" /> <span className="tiny">包装照片</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="synthetic" /> <span className="tiny">合成标签图，用于对照查看</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <SourceBadge kind="ref" /> <span className="tiny">参考值，供日常对照</span>
          </span>
        </div>
        <p className="tiny">{archiveProductsNote}</p>
        <p className="tiny">{demoProductsNote}</p>
        <p className="tiny">{COPY.demoNote}</p>
      </Card>
    </div>
  )
}
