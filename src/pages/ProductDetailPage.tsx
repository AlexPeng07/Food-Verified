import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../components/Icons'
import { MascotNote } from '../components/Mascot'
import { EmptyState } from '../components/States'
import { AllergenCard, IngredientFlow, JudgeMeta, NutritionTable, SummaryCard, VerdictBar, type NutritionMode } from '../components/domain'
import { Card, Disclaimer, Notice, Section, Segmented, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { basisText, evaluateProduct, netContentOf, per100Text } from '../lib/engine'
import { demoProductById, demoProducts, labelFixtures, loadLabelImage, standards, topics } from '../lib/seed'
import { listFavorites, toggleFavorite } from '../lib/models'

/**
 * 档案详情 `/products/:id` —— 折角照片卡、逐条结论、配料流、营养表、来源与许可（15 §3.7）
 */
export default function ProductDetailPage() {
  const { id } = useParams()
  const product = id ? demoProductById.get(id) : undefined
  const [mode, setMode] = useState<NutritionMode>('per100')
  const [photos, setPhotos] = useState<{ front?: string; back?: string }>({})
  const [showBack, setShowBack] = useState(false)
  const [, setTick] = useState(0)

  const fixture = useMemo(() => (product ? labelFixtures.find((f) => f.productId === product.id) : undefined), [product])

  useEffect(() => {
    let alive = true
    if (!fixture) return
    Promise.all([loadLabelImage(fixture.front), loadLabelImage(fixture.back)]).then(([front, back]) => {
      if (!alive) return
      setPhotos({ front: front ?? undefined, back: back ?? undefined })
    })
    return () => {
      alive = false
    }
  }, [fixture])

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

  const ev = evaluateProduct(product)
  const no = `A-${1023 + demoProducts.indexOf(product)}`
  const isFav = listFavorites().includes(product.id)
  const photo = showBack ? photos.back : photos.front
  const related = topics.filter((t) => t.relatedClaims.some((c) => product.claims.some((pc) => pc.id === c))).slice(0, 3)

  return (
    <div className="stack stack--lg">
      <Notice tone="sand">
        {COPY.demoNote} <SourceBadge kind="demo" /> 这件商品是合成示例，不是真实商品。
      </Notice>

      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <span className="tag tag--ink num">{no}</span>
          <SourceBadge kind="demo" label="示例档案" />
          {product.category ? <span className="tag tag--plain">{product.category}</span> : null}
        </div>
        <h1>{product.name}</h1>
        <p className="lead">
          {product.spec ? `${product.spec} · ` : ''}标示基准 {basisText(product)} · {product.claims.length} 条声称
        </p>
      </header>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
        <Card fold className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">包装图</h2>
            <span className="row" style={{ gap: 6 }}>
              <SourceBadge kind="synthetic" label="合成图" />
              {photos.back ? (
                <button type="button" className="link-btn" onClick={() => setShowBack((v) => !v)}>
                  {showBack ? '看正面' : '看背面'}
                </button>
              ) : null}
            </span>
          </div>
          {photo ? (
            <div className="photo">
              <img src={photo} alt={`${product.name}${showBack ? '背面' : '正面'}合成标签图`} />
              <div className="photo__cap">合成标签图，仅用于演示，不是实拍。</div>
            </div>
          ) : (
            <div className="skeleton" style={{ height: 260 }} />
          )}
        </Card>

        <div className="stack">
          <SummaryCard evaluation={ev} />
          <Card className="stack stack--sm">
            <h2 className="card__title">档案信息</h2>
            <dl className="kv">
              <dt>档案编号</dt>
              <dd className="num">{no}</dd>
              <dt>品类</dt>
              <dd>{product.category ?? '未填'}</dd>
              <dt>规格</dt>
              <dd>{product.spec ?? '未填'}</dd>
              <dt>标示基准</dt>
              <dd>{basisText(product)}</dd>
              <dt>净含量</dt>
              <dd>{netContentOf(product) ? `${netContentOf(product)!.value} ${netContentOf(product)!.unit === 'ml' ? 'mL' : 'g'}` : '未填'}</dd>
              <dt>来源与版本</dt>
              <dd>
                {ev.dataSource} <SourceBadge kind="demo" /> · 示例档案 v1
              </dd>
              <dt>复核状态</dt>
              <dd>{product.reviewed ? `已复核（${product.reviewedAt ?? '—'}）` : '示例档案，未走复核流程'}</dd>
            </dl>
            {product.note ? <p className="tiny">{product.note}</p> : null}
          </Card>
        </div>
      </div>

      <Card className="card--sunken">
        <MascotNote
          pose={ev.summary.status === 'not_meets' ? 'alert' : ev.summary.status === 'insufficient_evidence' ? 'question' : 'magnifier'}
          text={`这份档案共 ${ev.claims.length} 条声称，逐条都能展开条款；配料点一下就有解释。`}
          size={88}
        />
      </Card>

      <Section title="逐条结论" sub="每条都能展开条款原文与官方检索渠道">
        {ev.claims.length ? (
          <div className="stack">
            {ev.claims.map((c) => (
              <VerdictBar key={c.claimText} ev={c} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="card"
              title={COPY.noClaims}
              text="这件商品的标签上没有可核对的含量声称。配料表与营养表仍然可以看。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to={`/products/${product.id}/nutrition`}>
                    看营养解读
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/result/${product.id}`}>
                    看完整核验结果
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="配料表" sub="点词条看解释">
        <Card>
          <IngredientFlow nodes={ev.ingredients} />
        </Card>
      </Section>

      <Section title="致敏物质" sub="只在配料表文本内匹配">
        <AllergenCard hits={ev.allergens} />
      </Section>

      <Section title="营养成分表" sub={`原始标示基准：${basisText(product)}`}>
        <Card className="stack">
          <Segmented
            value={mode}
            options={[
              { value: 'per100', label: `每 ${per100Text(product)}` },
              { value: 'label', label: '原始标示' },
              { value: 'pack', label: netContentOf(product) ? '整包' : '整包（缺净含量）' },
            ]}
            onChange={setMode}
            ariaLabel="营养成分表基准"
          />
          <NutritionTable product={product} evaluation={ev} mode={mode} />
          {ev.energyCheck?.tip ? <p className="change">{ev.energyCheck.tip}</p> : null}
        </Card>
      </Section>

      {ev.tips.length ? (
        <Section title="提示" sub="只提示，不作判定">
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {ev.tips.map((t) => (
              <li key={t} className="muted">
                {t}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="依据的标准" sub="条款与生效日期见标准库">
        <div className="grid grid--2">
          {Array.from(new Set(ev.claims.flatMap((c) => [...c.current.citations, ...c.next.citations].map((x) => x.standardCode)))).map((code) => {
            const std = standards.find((s) => s.code === code)
            if (!std) return null
            return (
              <Card key={code} className="card--flat stack stack--sm">
                <div className="row row--between">
                  <strong className="cite__code">{std.code}</strong>
                  <span className={`tag ${std.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{std.status === 'current' ? '现行' : `${std.effective} 实施`}</span>
                </div>
                <p className="muted">{std.name}</p>
                <p className="tiny">发布：{std.published} · 来源：{std.source}</p>
              </Card>
            )
          })}
        </div>
      </Section>

      {related.length ? (
        <Section title="相关专题" sub="先弄懂术语，再看数值">
          <div className="grid grid--3">
            {related.map((t) => (
              <Link key={t.id} to={`/topics/${t.id}`} className="card card--interactive stack stack--sm" style={{ textDecoration: 'none', color: 'inherit' }}>
                <strong className="card__title">{t.title}</strong>
                <p className="card__sub">{t.summary}</p>
              </Link>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="接下来">
        <div className="btn-row">
          <Link className="btn btn--primary" to={`/result/${product.id}`}>
            看核验结果页
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link className="btn btn--soft" to={`/compare?ids=${product.id}`}>
            <Icon name="compare" size={18} />
            同类对比
          </Link>
          <button
            type="button"
            className="btn btn--soft"
            aria-pressed={isFav}
            onClick={() => {
              toggleFavorite(product.id)
              setTick((t) => t + 1)
            }}
          >
            <Icon name="star" size={18} />
            {isFav ? '已收藏' : '收藏'}
          </button>
          <Link className="btn btn--soft" to={`/lists?add=${encodeURIComponent(product.name)}&productId=${product.id}`}>
            <Icon name="plus" size={18} />
            加入清单
          </Link>
          <Link className="btn btn--ghost" to={`/contribute?productId=${product.id}`}>
            纠错 / 补充
          </Link>
          <Link className="btn btn--ghost" to="/products">
            回档案库
          </Link>
        </div>
      </Section>

      <Card className="stack stack--sm">
        <JudgeMeta evaluation={ev} />
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
