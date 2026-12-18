import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, OUTCOME_LABEL } from './Icons'
import { Mascot, type MascotPose } from './Mascot'
import { ProductConclusions } from './AiProductConclusions'
import { AllergenCard, IngredientFlow, JudgeMeta, NutritionTable, SummaryCard, type NutritionMode } from './domain'
import { Card, Notice, Section, Segmented, SourceBadge, type SourceKind } from './ui'
import { toast } from './Toast'
import { COPY } from '../lib/copy'
import { basisText, netContentOf, per100Text } from '../lib/engine'
import { allProductById, demoProducts, hasDraftRules, labelFixtures, loadLabelImage, RULE_VERSION, standards, topics } from '../lib/seed'
import { listFavorites, listNotes, toggleFavorite } from '../lib/models'
import { recordLabelView } from '../lib/achievements'
import { DEMO_COMMUNITY_NOTES } from '../lib/demoData'
import type { ProductData, ProductEvaluation } from '../lib/types'
import '../styles/u3.css'

const MASCOT_BY_STATUS: Record<string, { pose: MascotPose; line: string }> = {
  meets: { pose: 'wave', line: '按标签标示值，这几条都能对上条件。' },
  not_meets: { pose: 'alert', line: '有一条和标签信息对不上，我把条款和数值都摆出来了。' },
  insufficient_evidence: { pose: 'question', line: '缺几项信息，我没法判断。缺什么我都写清楚了。' },
  needs_check: { pose: 'think', line: '数值够了，但还有附加条件要核对。' },
  not_applicable: { pose: 'stand', line: '这件商品未标示含量声称，我已把配料表和营养表拆成逐条解读。' },
}

const SOURCE_LABEL: Record<ProductData['source'], { kind: SourceKind; label: string }> = {
  demo: { kind: 'demo', label: '示例数据' },
  provided: { kind: 'provided', label: '社区上传档案' },
  photo: { kind: 'photo', label: '本次核验' },
  merchant: { kind: 'merchant', label: '扫码载荷' },
  off: { kind: 'off', label: 'Open Food Facts' },
  crowd: { kind: 'crowd', label: '众包上传' },
  scan: { kind: 'merchant', label: '扫码载荷' },
}

/**
 * 商品档案 / 核验结果共用的完整展示：
 * 商品图与标签图、摘要、档案信息、逐条结论、配料流、致敏提示、营养表、原始营养表、
 * 标签原文、提示、标准依据、相关专题、预设问答与操作入口。
 * 两个页面仅顶部文案与少量跳转按钮按 variant 区分。
 */
export function ProductReport({
  product,
  evaluation,
  variant,
  faq,
  hashOk,
  d,
}: {
  product: ProductData
  evaluation: ProductEvaluation
  variant: 'result' | 'archive'
  faq?: { q: string; a: string }[]
  hashOk?: boolean
  d?: string
}) {
  const [mode, setMode] = useState<NutritionMode>('per100')
  const [showBack, setShowBack] = useState(false)
  const [photos, setPhotos] = useState<{ front?: string; back?: string }>({})
  const [favTick, setFavTick] = useState(0)

  useEffect(() => {
    recordLabelView(product.id)
  }, [product.id])

  const isDemo = product.source === 'demo'
  const source = SOURCE_LABEL[product.source] ?? SOURCE_LABEL.photo
  const fixture = useMemo(
    () => (isDemo ? labelFixtures.find((f) => f.productId === product.id) : undefined),
    [isDemo, product.id],
  )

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

  const evaluationResult = evaluation
  const ruledClaimCount = evaluationResult.claims.filter((c) => Boolean(c.ruleId)).length
  const hasRuledClaims = ruledClaimCount > 0
  const mascot =
    evaluationResult.claims.length > 0 && !hasRuledClaims
      ? { pose: 'stand' as const, line: '包装上的说法暂未收录到核对规则，我先把配料表和营养表拆成逐条解读。' }
      : MASCOT_BY_STATUS[evaluationResult.summary.status] ?? MASCOT_BY_STATUS.not_applicable
  const demoIndex = demoProducts.findIndex((p) => p.id === product.id)
  const no =
    product.no ??
    (isDemo && demoIndex >= 0 ? `A-${1023 + demoIndex}` : product.id.slice(0, 8).toUpperCase())
  const favorites = listFavorites()
  const isFav = favorites.includes(product.id)
  const netOk = Boolean(netContentOf(product))
  const inCompare = allProductById.has(product.id)
  const askQuery = product.claims[0]?.text?.trim() ?? ''
  const demoPhoto = showBack ? photos.back : photos.front
  const mediaUrl = (file?: string) => (file ? (/^(?:\/|data:|blob:|https?:)/.test(file) ? file : `/archive/${file}`) : undefined)
  const archivePhoto = product.images
    ? mediaUrl(showBack ? product.images.back ?? product.images.front : product.images.front)
    : undefined
  const photo = isDemo ? demoPhoto : archivePhoto
  const hasMedia = isDemo || Boolean(product.images?.front || product.images?.back)
  const hasBack = isDemo ? Boolean(photos.back) : Boolean(product.images?.back)
  const toggleLabel = isDemo ? (showBack ? '看正面' : '看背面') : showBack ? '看食品图' : '看标签图'
  const photoCaption = isDemo
    ? showBack
      ? '标签图，用于对照查看。'
      : '商品包装图，用于对照查看。'
    : product.source === 'provided'
      ? showBack
        ? `社区用户 ${product.uploaderName ?? '我爱吃吃'} 上传的标签图（按图转录）。`
        : `社区用户 ${product.uploaderName ?? '我爱吃吃'} 上传的商品图（按图转录）。`
      : showBack
        ? '标签图。'
        : '商品图。'
  const photoAlt = isDemo ? `${product.name}${showBack ? '背面' : '正面'}包装图` : `${product.name}${showBack ? '标签图' : '商品图'}`
  const related = topics.filter((t) => t.relatedClaims.some((c) => product.claims.some((pc) => pc.id === c))).slice(0, 3)
  const productNotes = useMemo(() => {
    const seen = new Set<string>()
    return [...DEMO_COMMUNITY_NOTES.filter((n) => n.productId === product.id), ...listNotes().filter((n) => n.productId === product.id)]
      .filter((n) => {
        if (seen.has(n.id)) return false
        seen.add(n.id)
        return true
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 4)
  }, [product.id])
  const rawTables = product.nutritionTables ?? []
  const claimStandardCodes = evaluationResult.claims.length
    ? Array.from(
        new Set(
          evaluationResult.claims.flatMap((c) =>
            [...c.current.citations, ...c.next.citations].map((x) => x.standardCode),
          ),
        ),
      )
    : []
  const standardCodes = claimStandardCodes.length ? claimStandardCodes : ['GB 7718—2011', 'GB 28050—2011']
  const relatedStandards = standardCodes
    .map((code) => standards.find((s) => s.code === code))
    .filter((s): s is (typeof standards)[number] => Boolean(s))
  const versionText = isDemo
    ? '示例档案 v1'
    : product.source === 'provided'
      ? `社区上传（${product.uploaderName ?? '我爱吃吃'}）v1`
      : product.version
        ? `版本 v${product.version}`
        : '本次核验'

  return (
    <div className="stack stack--lg page-report">
      {isDemo ? (
        <Notice tone="sand">
          {COPY.demoNote} <SourceBadge kind="demo" /> 合成示例商品，用于完整流程对照。
        </Notice>
      ) : product.source === 'provided' ? (
        <Notice tone="sand">
          {variant === 'archive'
            ? `由社区用户 ${product.uploaderName ?? '我爱吃吃'} 上传的商品图与标签图，平台按图转录；结论依据标签标示值与公开标准文本。`
            : '基于社区上传的商品图与标签图按图转录，结论依据标签标示值与公开标准文本。'}{' '}
          <SourceBadge kind="provided" />
        </Notice>
      ) : product.source === 'merchant' ? (
        <Notice tone="ochre">
          {COPY.publicDisclaimer} {COPY.merchantSelf} {COPY.packFirst}。
        </Notice>
      ) : (
        <Notice tone="sand">{COPY.userDisclaimer}</Notice>
      )}
      {hashOk === false ? <Notice tone="ochre">{COPY.qrDamaged}。</Notice> : null}

      {variant === 'archive' ? (
        <header className="stack stack--sm">
          <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {product.no ? <span className="tag tag--ink num">{product.no}</span> : null}
              <SourceBadge kind={isDemo ? 'demo' : source.kind} label={isDemo ? '示例档案' : product.source === 'provided' ? '社区上传' : source.label} />
              {product.category ? <span className="tag tag--plain">{product.category}</span> : null}
              {product.reviewed ? <span className="tag tag--moss">已复核</span> : <span className="tag tag--stone">按图转录</span>}
            </div>
            <Link className="btn btn--soft btn--sm" to="/scan">
              扫码 / 拍照
            </Link>
          </div>
          <h1>{product.name}</h1>
          <p className="lead">
            {product.brand ? `${product.brand} · ` : ''}
            {product.spec ? `${product.spec} · ` : ''}标示基准 {basisText(product)} · {product.claims.length} 条声称
          </p>
        </header>
      ) : (
        <header className="stack stack--sm">
          <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="tag tag--moss">核验结果</span>
              <SourceBadge kind={source.kind} label={source.label} />
              {hasDraftRules ? (
                <span className="tag tag--stone">规则核对中</span>
              ) : (
                <span className="tag tag--stone" title={`规则版本 ${RULE_VERSION} · 已按标准原文逐条核对`}>
                  规则已核对
                </span>
              )}
              {product.category ? <span className="tag tag--plain">{product.category}</span> : null}
            </div>
            <Link className="btn btn--soft btn--sm" to="/scan">
              换一件包装
            </Link>
          </div>
          <h1>{product.name}</h1>
          <p className="lead">
            {product.brand ? `${product.brand} · ` : ''}
            {product.spec ? `${product.spec} · ` : ''}标示基准 {basisText(product)} · {product.claims.length} 条声称
          </p>
        </header>
      )}

      <div
        className="grid"
        style={{ gridTemplateColumns: hasMedia ? 'repeat(auto-fit, minmax(280px, 1fr))' : 'minmax(0, 1fr)', alignItems: 'start' }}
      >
        {hasMedia ? (
          <Card fold className="stack stack--sm">
            <div className="row row--between">
              <h2 className="card__title">
                {isDemo ? '包装图' : product.source === 'provided' ? '商品图与标签图' : product.source === 'merchant' ? '商品图' : '包装图'}
              </h2>
              <span className="row" style={{ gap: 6 }}>
                <SourceBadge
                  kind={isDemo ? 'synthetic' : product.source === 'provided' ? 'provided' : product.source === 'merchant' ? 'merchant' : 'photo'}
                  label={
                    isDemo ? '合成图' : product.source === 'provided' ? '社区上传图' : product.source === 'merchant' ? '商家商品图' : '核验图'
                  }
                />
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
        ) : null}

        <div className="stack">
          <SummaryCard evaluation={evaluationResult} />
          <Card className="stack stack--sm">
            <h2 className="card__title">{variant === 'archive' ? '档案信息' : '来源与档案信息'}</h2>
            <dl className="kv">
              <dt>档案编号</dt>
              <dd className="num">{product.no ?? no}</dd>
              {product.brand ? (
                <>
                  <dt>品牌</dt>
                  <dd>{product.brand}</dd>
                </>
              ) : null}
              {!isDemo && (product.uploaderName || product.source === 'provided') ? (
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
                {evaluationResult.dataSource} <SourceBadge kind={isDemo ? 'demo' : product.source === 'provided' ? 'provided' : source.kind} /> · {versionText}
              </dd>
              <dt>复核状态</dt>
              <dd>
                {product.reviewed
                  ? `已复核（${product.reviewedAt ?? '—'}）`
                  : isDemo
                    ? '合成示例档案'
                    : product.source === 'provided'
                      ? '按图转录'
                      : '本次核验'}
              </dd>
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

      <Card className="card--sunken result-note">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 96 }}>
            <Mascot pose={mascot.pose} size={96} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {mascot.line}
          </div>
        </div>
        <ul className="result-note__rules">
          <li>结论只有四种：符合、不满足、证据不足、需核对其他条件。</li>
          <li>每条结论都挂标准号、条款与生效日，可以逐条展开。</li>
          <li>标签没写的项显示“未标示”，不补 0，也不猜。</li>
        </ul>
      </Card>

      <Section
        title="逐条结论"
        sub={
          hasRuledClaims
            ? variant === 'archive'
              ? '每条都能展开条款原文与官方检索渠道'
              : `${ruledClaimCount} 条可核对声称 · 每条都能展开依据`
            : '按配料表与营养成分表生成的逐条解读 · 对照包装原文阅读'
        }
      >
        <ProductConclusions product={product} evaluation={evaluationResult} />
      </Section>

      <Section title="配料表与成分作用" sub="点任意成分，看它是什么、在这件商品里起什么作用；只解释词义与作用，不作评价" id="ingredients">
        <Card className="stack">
          <IngredientFlow nodes={evaluationResult.ingredients} product={product} />
        </Card>
      </Section>

      <Section title="致敏物质" sub="只在配料表文本内匹配，不从商品名推断">
        <AllergenCard hits={evaluationResult.allergens} />
      </Section>

      <Section title="营养成分表" sub={`原始标示基准：${basisText(product)}`} id="nutrition">
        <Card className="stack">
          <Segmented
            value={mode}
            options={[
              { value: 'per100', label: `每 ${per100Text(product)}` },
              { value: 'label', label: '原始标示' },
              { value: 'pack', label: netOk ? '整包' : '整包（缺净含量）' },
            ]}
            onChange={setMode}
            ariaLabel="营养成分表基准"
          />
          <NutritionTable product={product} evaluation={evaluationResult} mode={mode} />
          {evaluationResult.energyCheck?.tip ? <p className="change">{evaluationResult.energyCheck.tip}</p> : null}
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

      {evaluationResult.tips.length ? (
        <Section title="提示" sub="只提示，不作判定">
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {evaluationResult.tips.map((t) => (
              <li key={t} className="muted">
                {t}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {faq?.length ? (
        <Section title="商家预设问答" sub="商家自行填写">
          <div className="stack stack--sm">
            {faq.map((f) => (
              <Card key={f.q} className="card--flat stack stack--sm">
                <strong>{f.q}</strong>
                <p className="muted">{f.a}</p>
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      <Section
        title="依据的标准"
        sub={hasRuledClaims ? '条款与生效日期见标准库' : '标签配料表与营养成分表对应的公开标准'}
      >
        <div className="grid grid--2">
          {relatedStandards.map((std) => (
            <Card key={std.code} className="card--flat stack stack--sm">
              <div className="row row--between">
                <strong className="cite__code">{std.code}</strong>
                <span className={`tag ${std.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>
                  {std.status === 'current' ? '现行' : `${std.effective} 实施`}
                </span>
              </div>
              <p className="muted">{std.name}</p>
              <p className="tiny">
                发布：{std.published} · 来源：{std.source}
              </p>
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

      <Section title="商品笔记" sub="大家吃过的真实感受 · 也可以写下你的">
        <div className="stack stack--sm">
          {productNotes.length ? (
            <div className="u3-note-feed">
              {productNotes.map((n) => (
                <Card key={n.id} className="card--flat stack stack--sm">
                  <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <span className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
                      <span className="u3-note__avatar" aria-hidden="true">
                        {(n.author || '我').slice(0, 1)}
                      </span>
                      <strong>{n.author || '我'}</strong>
                      <span className="tiny num">{new Date(n.at).toLocaleDateString('zh-CN')}</span>
                    </span>
                    {n.tags.length ? (
                      <div className="chiprow">
                        {n.tags.map((t) => (
                          <span key={t} className="tag tag--plain">
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {n.text ? <p className="u3-notecard__text">{n.text}</p> : null}
                </Card>
              ))}
            </div>
          ) : (
            <Card className="card--flat">
              <p className="muted" style={{ margin: 0 }}>
                这件商品还没人写笔记，来写第一条，帮下一位挑选的人。
              </p>
            </Card>
          )}
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to={`/community?productId=${encodeURIComponent(product.id)}#write`}>
              <Icon name="edit" size={16} />
              写一条笔记
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/community">
              看全部笔记
            </Link>
          </div>
        </div>
      </Section>

      <Section title="接下来" sub="对比、提问、纠错、看档案，都可以，顺序随意">
        <div className="stack stack--sm">
          <div className="btn-row">
            <Link className="btn btn--primary" to={`/compare${inCompare ? `?ids=${encodeURIComponent(product.id)}` : ''}`}>
              <Icon name="compare" size={18} />
              对比同类
            </Link>
            <Link className="btn btn--soft" to={`/ask${askQuery ? `?q=${encodeURIComponent(askQuery)}` : ''}`}>
              <Icon name="chat" size={18} />
              去提问
            </Link>
            <Link className="btn btn--soft" to={`/contribute?productId=${product.id}`}>
              <Icon name="edit" size={18} />
              纠错 / 补充
            </Link>
            {variant === 'archive' ? (
              <Link className="btn btn--soft" to={`/result/${product.id}`}>
                <Icon name="book" size={18} />
                看核验结果页
              </Link>
            ) : inCompare ? (
              <Link className="btn btn--soft" to={`/products/${product.id}`}>
                <Icon name="book" size={18} />
                看档案
              </Link>
            ) : null}
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => {
                toggleFavorite(product.id)
                setFavTick((t) => t + 1)
                toast(isFav ? `已取消收藏：${product.name}` : `已收藏：${product.name}`, { actionLabel: '去收藏夹', actionTo: '/favorites' })
              }}
              aria-pressed={isFav}
              data-tick={favTick}
            >
              <Icon name="star" size={18} />
              {isFav ? '已收藏' : '收藏'}
            </button>
            <Link className="btn btn--soft" to={`/lists?add=${encodeURIComponent(product.name)}&productId=${product.id}`}>
              <Icon name="plus" size={18} />
              加入购物清单
            </Link>
            <Link className="btn btn--soft" to={`/share?id=${product.id}${d ? `&d=${d}` : ''}`}>
              <Icon name="share" size={18} />
              生成分享卡
            </Link>
            {variant === 'archive' ? (
              <Link className="btn btn--ghost" to="/products">
                回档案库
              </Link>
            ) : (
              <Link className="btn btn--ghost" to="/scan">
                换一件
              </Link>
            )}
          </div>
        </div>
      </Section>

      <Card className="stack stack--sm">
        <JudgeMeta evaluation={evaluationResult} />
        <p className="tiny">
          {variant === 'archive'
            ? '档案把标签原文、配料与营养表放在一起，方便逐项对照；判定只针对标签标示值。'
            : '结论只针对标签标示值与规则条件的逐条比对，未标示的信息不补 0。'}
        </p>
        {product.source === 'merchant' ? (
          <p className="tiny">
            生成日期：{product.generatedAt ?? '未知'}。{COPY.packFirst}。
          </p>
        ) : null}
      </Card>

      <p className="sr-only" aria-live="polite">
        核验完成：{OUTCOME_LABEL[evaluationResult.summary.status]}。{evaluationResult.summary.sentence}
      </p>
    </div>
  )
}
