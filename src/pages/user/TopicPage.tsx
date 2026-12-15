import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/u1.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { ArchiveCard, ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Notice, Section, SourceBadge } from '../../components/ui'
import { buildCitation } from '../../lib/engine'
import { listHistory } from '../../lib/models'
import { claimById, clauseById, archiveProducts, topics } from '../../lib/seed'

/** 每个专题挑一件社区用户上传的真实商品，图片与字段都来自上传档案 */
const TOPIC_EXAMPLES: Record<string, { id: string; angle: string }> = {
  't-0sugar': {
    id: 'arch-02',
    angle: '包装上写着「无糖」，配料里用甜味剂提供甜味；对照它的配料表与营养成分表，能看清“0 蔗糖”和“无糖”各自在说什么。',
  },
  't-nrv': {
    id: 'arch-09',
    angle: '看它的营养成分表：能量、蛋白质、脂肪、碳水、钠后面都跟着 NRV%，表示占每日参考值的比例。',
  },
  't-transfat': {
    id: 'arch-13',
    angle: '包装上写着「0反式脂肪酸」，配料里没有氢化油脂；可以对照条款看什么情况下才需要标反式脂肪。',
  },
  't-1plus6': {
    id: 'arch-20',
    angle: '看它的营养成分表：除了能量和蛋白质，还标示了饱和脂肪、糖等；2025 版将这些纳入强制标示项。',
  },
  't-allergen': {
    id: 'arch-01',
    angle: '它的配料表里有小麦粉、酱油、大豆等，属于含麸质谷物与大豆，用作配料时要在配料表或临近位置提示。',
  },
  't-order': {
    id: 'arch-08',
    angle: '看它的配料表排序：水、果葡糖浆、白砂糖排在前列，加入量越多的配料通常越靠前，≤2% 的配料可以例外。',
  },
  't-low-sodium': {
    id: 'arch-14',
    angle: '看营养成分表里的钠，先折算到每 100 g(mL) 再看是否 ≤120 mg；按份标示的不能只看一份的数字。',
  },
  't-digital-label': {
    id: 'arch-31',
    angle: '把它的档案与标签图对照看：商品名、配料表、营养成分表与包装保持一致，扫码后也应直接展示标签信息。',
  },
  't-sweeteners': {
    id: 'arch-02',
    angle: '它的甜味来自配料表里的甜味剂，能量标示为 0；可以对照配料表看无糖饮料的甜味从哪里来。',
  },
  't-mineral': {
    id: 'arch-09',
    angle: '看营养成分表里的 NRV%：判断“高钙、富铁”要看占参考值的比例；如果包装没有标出该矿物质，则显示未标示。',
  },
  't-comparison': {
    id: 'arch-43',
    angle: '比较声称需要明确参考食品，例如与同类产品相比减少 25%；单看这一件商品本身无法构成比较。',
  },
  't-may-contain': {
    id: 'arch-07',
    angle: '看它的配料表与致敏提示：配料中用了的坚果、乳、小麦等，与“可能含”的交叉污染提示不是一回事。',
  },
}

/**
 * 科普专题 `/topics/:slug`（09 §2.15）
 * 一个问题式标题 → 一段解释 → 一个社区上传的真实商品例子 → 条款出处 → 相关档案
 */
export default function TopicPage() {
  const { slug } = useParams()
  const index = topics.findIndex((t) => t.id === slug)
  const topic = index >= 0 ? topics[index] : undefined

  const example = useMemo(() => {
    if (!topic) return undefined
    const fixed = TOPIC_EXAMPLES[topic.id]
    const fixedProduct = fixed ? archiveProducts.find((p) => p.id === fixed.id) : undefined
    if (fixed && fixedProduct) return { product: fixedProduct, angle: fixed.angle }
    for (const p of archiveProducts) {
      const hit = p.claims.find((c) => c.id && topic.relatedClaims.includes(c.id))
      if (hit) return { product: p, angle: `它的包装上写着「${hit.text}」，可以对照条款看条件。` }
    }
    const first = archiveProducts.find((p) => p.images?.front) ?? archiveProducts[0]
    return first ? { product: first, angle: '结合它的配料表与营养成分表，可以对照标准条款理解这个知识点。' } : undefined
  }, [topic])

  const examplePhoto = example?.product.images?.front ? `/archive/${example.product.images.front}` : null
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
  const relatedDemo = archiveProducts.filter((p) => p.claims.some((c) => c.id && topic.relatedClaims.includes(c.id))).slice(0, 4)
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
          <p className="tiny">专题内容为条文整理，帮助理解标准与标签；具体判定以包装标示值与标准原文为准。</p>
        </Card>
      </Section>

      {example ? (
        <Section title="一个包装例子" sub="社区用户上传的真实商品档案">
          <Card fold className="stack stack--sm">
            <div className="row row--between">
              <strong className="card__title">{example.product.name}</strong>
              <SourceBadge kind="provided" label="社区上传" />
            </div>
            <p className="muted">{example.angle}</p>
            {examplePhoto ? (
              <div className="photo photo--fit">
                <img src={examplePhoto} alt={`${example.product.name} 商品图`} loading="lazy" />
                <div className="photo__cap">
                  <span>社区用户 {example.product.uploaderName ?? '我爱吃吃'} 上传的商品图（实拍）</span>
                  <a className="link-btn" href={examplePhoto} target="_blank" rel="noreferrer">
                    查看原图
                  </a>
                </div>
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
            <Notice tone="sand">档案来自社区用户上传的商品图与标签图，字段按图转录，点击可核对完整标签。</Notice>
            <div className="btn-row">
              <Link className="btn btn--soft btn--sm" to={`/products/${example.product.id}`}>
                看这件商品的档案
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

      <Section title="相关档案" sub={`关联档案 ${relatedDemo.length} 件 · 我的核验记录 ${relatedHistory.length} 条`}>
        {relatedDemo.length || relatedHistory.length ? (
          <div className="stack stack--sm">
            {relatedDemo.map((p) => (
              <ArchiveCard key={p.id} product={p} no={p.no ?? `A-${1024 + archiveProducts.indexOf(p)}`} to={`/products/${p.id}`} claimCount={p.claims.length} />
            ))}
            {relatedHistory.map((h) => (
              <ArchiveCard key={h.id} product={h.product} to={`/result/${h.id}`} claimCount={h.claimCount} summary="我的核验记录" />
            ))}
            <p className="tiny">社区上传档案按图转录；个人核验记录保存在你的个人空间。</p>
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
