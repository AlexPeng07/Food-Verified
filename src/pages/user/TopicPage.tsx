import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/u1.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { ArchiveCard, ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Notice, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { buildCitation } from '../../lib/engine'
import { listHistory } from '../../lib/models'
import { claimById, clauseById, demoProductById, demoProducts, allProducts, labelFixtures, loadLabelImage, topics } from '../../lib/seed'

const FALLBACK_EXAMPLE: Record<string, { id: string; angle: string }> = {
  't-transfat': { id: 'demo-noodle-fried', angle: '它的配料里没有氢化油脂，可以对照条款看什么情况下才需要标反式脂肪。' },
  't-nrv': { id: 'demo-cracker-classic', angle: '看它的营养成分表：每一项后面都跟着 NRV%。' },
  't-allergen': { id: 'demo-noodle-fried', angle: '它的配料表里有小麦粉，属于含麸质的谷物及其制品。' },
  't-order': { id: 'demo-sauce-lowsalt', angle: '看它的配料表排序：靠前的是加入量多的，加入量不超过 2% 的配料可以例外。' },
  't-digital-label': { id: 'demo-soda-classic', angle: '数字标签展示的内容要与包装一致，先把这件示例的标签内容看一遍。' },
  't-mineral': { id: 'demo-milk-highprotein-ok', angle: '看它的营养成分表里各项的 NRV%，而不是只看毫克数。' },
  't-comparison': { id: 'demo-soda-classic', angle: '比较声称要有参考食品，单看这一件没法比。' },
  't-may-contain': { id: 'demo-noodle-fried', angle: '看它的配料表与致敏提示：配料里用了的，和可能带入的，不是一回事。' },
}

/**
 * 科普专题 `/topics/:slug`（09 §2.15）
 * 一个问题式标题 → 一段解释 → 一个包装例子（合成示例）→ 条款出处 → 相关档案
 */
export default function TopicPage() {
  const { slug } = useParams()
  const index = topics.findIndex((t) => t.id === slug)
  const topic = index >= 0 ? topics[index] : undefined
  const [photo, setPhoto] = useState<string | null>(null)
  const [loadingPhoto, setLoadingPhoto] = useState(false)

  const example = useMemo(() => {
    if (!topic) return undefined
    for (const p of demoProducts) {
      const hit = p.claims.find((c) => c.id && topic.relatedClaims.includes(c.id))
      if (hit) return { product: p, angle: `它的包装上写着「${hit.text}」，可以对照条款看条件。` }
    }
    const fb = FALLBACK_EXAMPLE[topic.id]
    const product = fb ? demoProductById.get(fb.id) : undefined
    return product && fb ? { product, angle: fb.angle } : undefined
  }, [topic])

  useEffect(() => {
    let alive = true
    setPhoto(null)
    setLoadingPhoto(false)
    if (!example) return
    const fixture = labelFixtures.find((f) => f.productId === example.product.id)
    if (!fixture) return
    setLoadingPhoto(true)
    loadLabelImage(fixture.front).then((url) => {
      if (!alive) return
      setPhoto(url)
      setLoadingPhoto(false)
    })
    return () => {
      alive = false
    }
  }, [example])

  const history = useMemo(() => listHistory(), [])

  if (!topic) {
    return (
      <div className="stack stack--lg">
        <Card>
          <EmptyState
            art="frame"
            title="这个专题还没有发布"
            text="专题库里没有这一篇。可以回专题列表看看已经发布的 12 篇。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/topics">
                  回专题列表
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/claims">
                  去声称词典
                </Link>
              </>
            }
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const cites = topic.standards.map((id) => {
    const cl = clauseById.get(id)
    return cl ? buildCitation(cl.standard, cl.clause) : null
  })
  const missing = topic.standards.filter((id) => !clauseById.has(id))
  const relatedClaims = topic.relatedClaims.map((id) => claimById.get(id)).filter((c): c is NonNullable<typeof c> => Boolean(c))
  const relatedDemo = allProducts.filter((p) => p.claims.some((c) => c.id && topic.relatedClaims.includes(c.id))).slice(0, 4)
  const relatedHistory = history.filter((h) => h.product.claims.some((c) => c.id && topic.relatedClaims.includes(c.id))).slice(0, 4)
  const prev = index > 0 ? topics[index - 1] : undefined
  const next = index < topics.length - 1 ? topics[index + 1] : undefined

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <Link className="tag tag--moss" to="/topics">
            科普专题
          </Link>
          <span className="tag tag--stone num">
            {index + 1} / {topics.length}
          </span>
        </div>
        <h1>{topic.title}</h1>
        <p className="lead">{topic.summary}</p>
      </header>

      <Card className="card--sunken">
        <MascotNote pose="sit" text="专题只讲规则怎么读；具体到某件商品，还是要看它的标签。" />
      </Card>

      <Section title="先弄懂这句话" sub="整理自标准条文">
        <Card className="stack stack--sm">
          <div className="u1-body">
            <p>{topic.body}</p>
          </div>
          <p className="tiny">专题内容为条文整理，不构成健康建议；判定以包装标示值与标准原文为准。</p>
        </Card>
      </Section>

      {example ? (
        <Section title="一个包装例子" sub="合成示例，非真实商品">
          <Card fold className="stack stack--sm">
            <div className="row row--between">
              <strong className="card__title">{example.product.name}</strong>
              <SourceBadge kind="demo" label="合成示例" />
            </div>
            <p className="muted">{example.angle}</p>
            {loadingPhoto ? <div className="skeleton" style={{ height: 220 }} aria-busy="true" aria-live="polite" /> : null}
            {!loadingPhoto && photo ? (
              <div className="photo">
                <img src={photo} alt={`${example.product.name}正面合成标签图`} />
                <div className="photo__cap">合成标签图，仅用于演示，不是实拍。</div>
              </div>
            ) : null}
            <dl className="kv">
              <dt>规格</dt>
              <dd>{example.product.spec ?? '未标示'}</dd>
              <dt>品类</dt>
              <dd>{example.product.category ?? '未标示'}</dd>
              <dt>声称</dt>
              <dd>{example.product.claims.length ? example.product.claims.map((c) => c.text).join('、') : '未标示'}</dd>
              <dt>配料表</dt>
              <dd className="u1-break">{example.product.ingredientsText || '未标示'}</dd>
            </dl>
            <Notice tone="sand">{COPY.demoNote}</Notice>
            <div className="btn-row">
              <Link className="btn btn--soft btn--sm" to={`/products/${example.product.id}`}>
                看这件示例的档案
                <Icon name="arrow-right" size={16} />
              </Link>
              <Link className="btn btn--ghost btn--sm" to={`/result/${example.product.id}`}>
                看核验结果
              </Link>
            </div>
          </Card>
        </Section>
      ) : null}

      <Section title="条款出处" sub={`${topic.standards.length} 条 · 现行与未实施分开标注`}>
        <div className="stack stack--sm">
          {cites.map((c, i) => (c ? <ClauseCite key={`${c.standardCode}-${c.clause}-${i}`} cite={c} /> : null))}
          {missing.length ? <p className="tiny">有 {missing.length} 条条款未摘录原文，这里不展示编号，避免引用不存在的条款。</p> : null}
          <p className="tiny">
            想看完整条款列表，去
            <Link to="/standards">标准条款库</Link>。
          </p>
        </div>
      </Section>

      {relatedClaims.length ? (
        <Section title="相关声称" sub="每条声称的条件与正反例">
          <div className="grid grid--2">
            {relatedClaims.map((c) => (
              <Link key={c.id} to={`/claims?q=${encodeURIComponent(c.aliases[0] ?? c.label)}`} className="u1-word">
                <span className="u1-word__name">{c.label}</span>
                <span className="u1-word__sum">
                  {c.condition ? `条件 ${c.condition.op}${c.condition.value} ${c.condition.unit}` : '无数值条件：按措辞与配料判断'}
                </span>
                <span className="u1-word__foot">
                  <span className="tag tag--stone num">{c.id}</span>
                  <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                    看条件
                    <Icon name="chevron-right" size={16} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="相关档案" sub={`关联档案 ${relatedDemo.length} 件 · 本机记录 ${relatedHistory.length} 条`}>
        {relatedDemo.length || relatedHistory.length ? (
          <div className="stack stack--sm">
            {relatedDemo.map((p) => (
              <ArchiveCard key={p.id} product={p} no={p.no ?? `A-${1023 + demoProducts.indexOf(p)}`} to={`/products/${p.id}`} claimCount={p.claims.length} />
            ))}
            {relatedHistory.map((h) => (
              <ArchiveCard key={h.id} product={h.product} to={`/result/${h.id}`} claimCount={h.claimCount} summary="本机核验记录" />
            ))}
            <p className="tiny">用户提供档案按图转录、未做检测、待复核；示例档案是合成数据，非真实商品；本机记录只保存在这台设备上。</p>
          </div>
        ) : (
          <Card className="card--flat stack stack--sm">
            <p>这一篇没有直接关联的声称，示例档案里也没有对应的包装。</p>
            <div>
              <Link className="btn btn--soft btn--sm" to="/products">
                去档案库看看
              </Link>
            </div>
          </Card>
        )}
      </Section>

      <Section title="接着读">
        <div className="btn-row">
          {prev ? (
            <Link className="btn btn--ghost" to={`/topics/${prev.id}`}>
              <Icon name="arrow-left" size={18} />
              上一篇
            </Link>
          ) : null}
          {next ? (
            <Link className="btn btn--ghost" to={`/topics/${next.id}`}>
              下一篇
              <Icon name="arrow-right" size={18} />
            </Link>
          ) : null}
          <Link className="btn btn--soft" to="/topics">
            回专题列表
          </Link>
        </div>
        <Card className="card--flat stack stack--sm u1-gap-top">
          <Disclaimer kind="user" />
        </Card>
      </Section>
    </div>
  )
}
