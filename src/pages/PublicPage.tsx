import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { ErrorState } from '../components/States'
import { AllergenCard, IngredientFlow, NutritionTable } from '../components/domain'
import { ProductConclusions } from '../components/AiProductConclusions'
import { Card, Notice, Section, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { basisText, evaluateProduct, netContentOf, splitClaimsByRule } from '../lib/engine'
import { decodePayload } from '../lib/payload'

const DEMO_CODES: { d: string; label: string }[] = [
  { d: 'demo-1', label: '白桃气泡水（0 糖）' },
  { d: 'demo-2', label: '全麦苏打饼干（低钠）' },
  { d: 'demo-3', label: '香菇拌饭酱（低盐）' },
  { d: 'demo-4', label: '无糖薄荷糖' },
  { d: 'demo-5', label: '高蛋白乳饮料' },
]

/**
 * 商家公示页 `/m?d=` —— 绿顶带 + 挂牌小据 + 自查声明 + 双列信息 + 逐条状态（15 §3.8）
 * 结论由同一套规则在扫码端重新判定；载荷里不放结论。
 */
export default function PublicPage() {
  const [params] = useSearchParams()
  const d = params.get('d')
  const decoded = d ? decodePayload(d) : null

  if (!d) {
    return (
      <div className="stack stack--lg">
        <Card className="stack">
          <div className="mascot-slot">
            <div style={{ flex: 'none', width: 96 }}>
              <Mascot pose="hang" size={96} />
            </div>
            <div className="bubble" style={{ marginBottom: 10 }}>
              这个地址需要带一个公示码参数。先看一个示例码长什么样？
            </div>
          </div>
          <h1 style={{ marginTop: 8 }}>公示页示例</h1>
          <p className="lead">公示页是商家自己生成的快照，扫码后用同一套规则重新判定，所以和商家端看到的是同源结论。</p>
          <div className="stack stack--sm">
            {DEMO_CODES.map((c) => (
              <Link key={c.d} to={`/m?d=${c.d}`} className="list__item card card--flat" style={{ borderRadius: 12 }}>
                <span className="list__main">
                  <span className="list__title">{c.label}</span>
                  <span className="list__sub num">/m?d={c.d}</span>
                </span>
                <Icon name="chevron-right" size={18} />
              </Link>
            ))}
          </div>
          <p className="tiny">示例码指向合成示例商品，用于展示公示页效果。</p>
        </Card>
      </div>
    )
  }

  if (!decoded?.ok || !decoded.product) {
    return (
      <Card>
        <ErrorState
          title={COPY.qrDamaged}
          text="可能是截图或转发过程中被改动。可以手动录入标签信息继续核验。"
          actions={
            <>
              <Link className="btn btn--primary btn--sm" to="/scan/review">
                手动录入
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/m">
                看示例码
              </Link>
            </>
          }
          detail={`公示载荷解析失败：${decoded?.reason ?? 'unknown'}${decoded?.hashOk === false ? '（哈希不匹配）' : ''}`}
        />
      </Card>
    )
  }

  const product = decoded.product
  const ev = evaluateProduct(product)
  const { ruled: ruledClaims } = splitClaimsByRule(ev.claims)
  const isDemo = Boolean(d?.startsWith('demo-'))

  return (
    <div className="stack stack--lg">
      <div className="pub-band">
        <div className="wrap pub-band__inner">
          <div>
            <div className="pub-band__title">{product.shopName ?? (isDemo ? '示例商家（合成数据）' : '商家自查公示')}</div>
            <div className="pub-band__sub">
              {isDemo ? '示例码（合成数据）' : `生成日期 ${product.generatedAt ?? '未知'}`} · 版本 {product.version ?? 1}
            </div>
          </div>
          <div className="pub-band__mascot" aria-hidden="true">
            <Mascot pose="hang" size={78} sticker={false} />
          </div>
        </div>
      </div>

      <div className="wrap wrap--narrow stack stack--lg" style={{ padding: 0 }}>
        <div className="pub-declare">{COPY.publicDisclaimer}</div>

        {decoded.hashOk === false ? <Notice tone="ochre">{COPY.qrDamaged}。</Notice> : null}

        <Card className="stack">
          <div className="row row--between">
            <h1 style={{ fontSize: 'var(--fs-h2)' }}>{product.name}</h1>
            <SourceBadge kind="merchant" />
          </div>
          <dl className="kv">
            <dt>规格</dt>
            <dd>{product.spec ?? '未填'}</dd>
            <dt>品类</dt>
            <dd>{product.category ?? '未填'}</dd>
            <dt>标示基准</dt>
            <dd>{basisText(product)}</dd>
            <dt>净含量</dt>
            <dd>{netContentOf(product) ? `${netContentOf(product)!.value} ${netContentOf(product)!.unit === 'ml' ? 'mL' : 'g'}` : '未填'}</dd>
            <dt>店名</dt>
            <dd>{product.shopName ?? '未填'}</dd>
            <dt>声明</dt>
            <dd>{COPY.merchantSelf}</dd>
          </dl>
          <p className="change">{COPY.packFirst}。二维码是生成时的数据快照，商家改版后需要重新生成并重新印刷。</p>
        </Card>

        <Section
          title={ruledClaims.length ? '逐条状态' : '逐条解读'}
          sub={ruledClaims.length ? '由同一套规则在扫码端重新判定' : '按配料表与营养成分表生成 · 对照包装原文阅读'}
        >
          <ProductConclusions product={product} evaluation={ev} showNext={false} />
        </Section>

        <Section title="配料表与成分作用" sub="点任意成分，看它是什么、在这件商品里起什么作用" id="ingredients">
          <Card>
            <IngredientFlow nodes={ev.ingredients} product={product} />
          </Card>
        </Section>

        <Section title="致敏物质">
          <AllergenCard hits={ev.allergens} />
        </Section>

        <Section title="营养成分表">
          <Card>
            <NutritionTable product={product} evaluation={ev} />
          </Card>
        </Section>

        {decoded.faq?.length ? (
          <Section title="商家预设问答" sub="商家自行填写">
            <div className="stack stack--sm">
              {decoded.faq.map((f) => (
                <Card key={f.q} className="card--flat stack stack--sm">
                  <strong>{f.q}</strong>
                  <p className="muted">{f.a}</p>
                </Card>
              ))}
            </div>
          </Section>
        ) : null}

        <div className="btn-row">
          <Link className="btn btn--primary" to={`/result?d=${d}`}>
            以消费者身份核验
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link className="btn btn--ghost" to="/scan">
            这件和我的包装不一样
          </Link>
          <Link className="btn btn--ghost" to={`/contribute?productId=${product.id}`}>
            纠错
          </Link>
        </div>

        <Card className="pub-foot">
          <div className="pub-foot__main">
            <div className="stack stack--sm" style={{ flex: 1, minWidth: 0 }}>
              <span className="tag tag--moss">判定口径</span>
              <p className="pub-foot__text">
                {COPY.publicDisclaimer}结论由同一套规则在扫码端重新判定，以包装实物为准。
              </p>
              <dl className="pub-meta">
                <div>
                  <dt>判定基准日</dt>
                  <dd>{ev.judgeDate}</dd>
                </div>
                <div>
                  <dt>规则版本</dt>
                  <dd>{ev.ruleVersion}</dd>
                </div>
                <div>
                  <dt>数据来源</dt>
                  <dd>{ev.dataSource}</dd>
                </div>
              </dl>
            </div>
            <div className="pub-foot__mascot" aria-hidden="true">
              <Mascot pose="sit" size={76} sticker={false} />
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
