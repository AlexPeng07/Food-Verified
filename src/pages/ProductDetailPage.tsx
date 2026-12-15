import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../components/Icons'
import { MascotNote } from '../components/Mascot'
import { EmptyState } from '../components/States'
import { AllergenCard, IngredientFlow, JudgeMeta, NutritionTable, SummaryCard, type NutritionMode } from '../components/domain'
import { ProductConclusions } from '../components/AiProductConclusions'
import { Card, Disclaimer, Notice, Section, Segmented, SourceBadge } from '../components/ui'
import { toast } from '../components/Toast'
import { COPY } from '../lib/copy'
import { basisText, evaluateProduct, netContentOf, per100Text } from '../lib/engine'
import { allProductById, demoProducts, labelFixtures, loadLabelImage, standards, topics } from '../lib/seed'
import { listFavorites, toggleFavorite } from '../lib/models'

/**
 * 档案详情 `/products/:id` —— 折角照片卡、逐条结论、配料流、营养表、来源与许可（15 §3.7）
 * 支持两类档案：社区上传（arch-*，商品图 + 标签图）与合成示例（demo-*，合成标签图）。
 */
export default function ProductDetailPage() {
  const { id } = useParams()
  const product = id ? allProductById.get(id) : undefined
  const [mode, setMode] = useState<NutritionMode>('per100')
  const [photos, setPhotos] = useState<{ front?: string; back?: string }>({})
  const [showBack, setShowBack] = useState(false)
  const [, setTick] = useState(0)

  const isDemo = product?.source === 'demo'
  const fixture = useMemo(() => (product && isDemo ? labelFixtures.find((f) => f.productId === product.id) : undefined), [product, isDemo])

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
  const no = product.no ?? `A-${1023 + demoProducts.indexOf(product)}`
  const isFav = listFavorites().includes(product.id)
  const demoPhoto = showBack ? photos.back : photos.front
  const archivePhoto = product.images ? `/archive/${showBack ? product.images.back ?? product.images.front : product.images.front}` : undefined
  const photo = isDemo ? demoPhoto : archivePhoto
  const hasBack = isDemo ? Boolean(photos.back) : Boolean(product.images?.back)
  const toggleLabel = isDemo ? (showBack ? '看正面' : '看背面') : showBack ? '看食品图' : '看标签图'
  const photoCaption = isDemo
    ? '合成标签图，用于对照查看。'
    : showBack
      ? `社区用户 ${product.uploaderName ?? '我爱吃吃'} 上传的标签图（按图转录）。`
      : `社区用户 ${product.uploaderName ?? '我爱吃吃'} 上传的商品图（按图转录）。`
  const photoAlt = isDemo ? `${product.name}${showBack ? '背面' : '正面'}合成标签图` : `${product.name}${showBack ? '标签图' : '商品图'}`
  const related = topics.filter((t) => t.relatedClaims.some((c) => product.claims.some((pc) => pc.id === c))).slice(0, 3)
  const rawTables = product.nutritionTables ?? []

  return (
    <div className="stack stack--lg">
      {isDemo ? (
        <Notice tone="sand">
          {COPY.demoNote} <SourceBadge kind="demo" /> 合成示例商品，用于完整流程对照。
        </Notice>
      ) : (
        <Notice tone="sand">
          由社区用户 {product.uploaderName ?? '我爱吃吃'} 上传的商品图与标签图，平台按图转录；结论依据标签标示值与公开标准文本。 <SourceBadge kind="provided" />
        </Notice>
      )}

      <header className="stack stack--sm">
        <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="tag tag--ink num">{no}</span>
            <SourceBadge kind={isDemo ? 'demo' : 'provided'} label={isDemo ? '示例档案' : '社区上传'} />
            {product.category ? <span className="tag tag--plain">{product.category}</span> : null}
            {product.reviewed ? <span className="tag tag--moss">已复核</span> : <span className="tag tag--stone">按图转录</span>}
          </div>
          <Link className="btn btn--soft btn--sm" to="/scan">
            拍照录入
          </Link>
        </div>
        <h1>{product.name}</h1>
        <p className="lead">
          {product.brand ? `${product.brand} · ` : ''}
          {product.spec ? `${product.spec} · ` : ''}标示基准 {basisText(product)} · {product.claims.length} 条声称
        </p>
      </header>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
        <Card fold className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">{isDemo ? '包装图' : '商品图与标签图'}</h2>
            <span className="row" style={{ gap: 6 }}>
              {isDemo ? <SourceBadge kind="synthetic" label="合成图" /> : <SourceBadge kind="provided" label="社区上传图" />}
              {hasBack ? (
                <button type="button" className="link-btn" onClick={() => setShowBack((v) => !v)}>
                  {toggleLabel}
                </button>
              ) : null}
            </span>
          </div>
          {photo ? (
            <div className="photo photo--fit">
              <img src={photo} alt={photoAlt} />
              <div className="photo__cap">
                <span>{photoCaption}</span>
                <a className="link-btn" href={photo} target="_blank" rel="noreferrer">
                  查看原图
                </a>
              </div>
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
              {product.brand ? (
                <>
                  <dt>品牌</dt>
                  <dd>{product.brand}</dd>
                </>
              ) : null}
              {!isDemo ? (
                <>
                  <dt>上传者</dt>
                  <dd>{product.uploaderName ?? '我爱吃吃'}</dd>
                </>
              ) : null}
              <dt>品类</dt>
              <dd>{product.category ?? '未填'}</dd>
              <dt>规格</dt>
              <dd>{product.spec ?? '未填'}</dd>
              <dt>标示基准</dt>
              <dd>{basisText(product)}</dd>
              <dt>净含量</dt>
              <dd>{netContentOf(product) ? `${netContentOf(product)!.value} ${netContentOf(product)!.unit === 'ml' ? 'mL' : 'g'}` : '未填'}</dd>
              {product.barcode ? (
                <>
                  <dt>商品条码</dt>
                  <dd className="num">{product.barcode}</dd>
                </>
              ) : null}
              <dt>来源与版本</dt>
              <dd>
                {ev.dataSource} <SourceBadge kind={isDemo ? 'demo' : 'provided'} /> · {isDemo ? '示例档案 v1' : `社区上传（${product.uploaderName ?? '我爱吃吃'}）v1`}
              </dd>
              <dt>复核状态</dt>
              <dd>{product.reviewed ? `已复核（${product.reviewedAt ?? '—'}）` : isDemo ? '合成示例档案' : '按图转录'}</dd>
            </dl>
            {product.note ? <p className="tiny">{product.note}</p> : null}
          </Card>

          {product.labelNotes ? (
            <Card className="stack stack--sm">
              <details>
                <summary className="link-btn">标签上的其他信息（原文，{product.labelNotes.length} 字）</summary>
                <p className="tiny" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
                  {product.labelNotes}
                </p>
              </details>
            </Card>
          ) : null}
        </div>
      </div>

      <Card className="card--sunken">
        <MascotNote
          pose={ev.summary.status === 'not_meets' ? 'alert' : ev.summary.status === 'insufficient_evidence' ? 'question' : 'magnifier'}
          text={
            ev.claims.length
              ? `这份档案共 ${ev.claims.length} 条声称，逐条都能展开条款；配料点一下就有解释。`
              : '这份标签未标示含量声称，已按配料表与营养成分表生成逐条解读；配料点一下也有解释。'
          }
          size={88}
        />
      </Card>

      <Section
        title="逐条结论"
        sub={ev.claims.length ? '每条都能展开条款原文与官方检索渠道' : '按配料表与营养成分表生成的逐条解读 · 对照包装原文阅读'}
      >
        <ProductConclusions product={product} evaluation={ev} />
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

      {rawTables.length ? (
        <Section title="标签原始营养表（全部）" sub="按标签图原文保留；多表商品与主表并列展示">
          <div className="stack stack--sm">
            {rawTables.map((t, ti) => (
              <Card key={`${t.表名 ?? 'table'}-${ti}`} className="card--flat stack stack--sm">
                <details>
                  <summary className="link-btn">
                    {t.表名 || `表 ${ti + 1}`} · {t.基准 || '基准未写'}（{t.项目?.length ?? 0} 项）
                  </summary>
                  <div className="ntable-wrap" style={{ marginTop: 10 }}>
                    <table className="ntable">
                      <thead>
                        <tr>
                          <th>项目</th>
                          <th>含量</th>
                          <th>NRV%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(t.项目 ?? []).map((row, ri) => (
                          <tr key={`${row.项目 ?? 'row'}-${ri}`}>
                            <td>{row.项目 ?? '—'}</td>
                            <td className="num">{row.含量 ?? '—'}</td>
                            <td className="num">{row['NRV%'] || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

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

      <Section
        title="依据的标准"
        sub={ev.claims.length ? '条款与生效日期见标准库' : '标签配料表与营养成分表对应的公开标准'}
      >
        <div className="grid grid--2">
          {(ev.claims.length
            ? Array.from(new Set(ev.claims.flatMap((c) => [...c.current.citations, ...c.next.citations].map((x) => x.standardCode))))
            : ['GB 7718—2011', 'GB 28050—2011']
          )
            .map((code) => standards.find((s) => s.code === code))
            .filter((s): s is (typeof standards)[number] => Boolean(s))
            .map((std) => (
              <Card key={std.code} className="card--flat stack stack--sm">
                <div className="row row--between">
                  <strong className="cite__code">{std.code}</strong>
                  <span className={`tag ${std.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{std.status === 'current' ? '现行' : `${std.effective} 实施`}</span>
                </div>
                <p className="muted">{std.name}</p>
                <p className="tiny">发布：{std.published} · 来源：{std.source}</p>
              </Card>
            ))}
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
              toast(isFav ? `已取消收藏：${product.name}` : `已收藏：${product.name}`, { actionLabel: '去收藏夹', actionTo: '/favorites' })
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
