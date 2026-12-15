import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/shops.css'
import { FeatureIcon, OUTCOME_CLASS, OUTCOME_LABEL, StateBadge } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { Card, Notice, Section, SourceBadge } from '../../components/ui'
import { allergenClasses } from '../../lib/seed'
import { splitClaimsByRule } from '../../lib/engine'
import { buildPublicPayload, getProduct, type MerchantProduct } from '../../lib/models'
import { runSelfCheck } from '../../lib/selfcheck'
import { DEMO_MERCHANT_BUSINESS, DEMO_MERCHANT_PRODUCT_SEEDS, DEMO_USER, withDemoMerchantImage } from '../../lib/demoData'
import { BUSINESS_TYPES } from '../../lib/models'

function fmtNum(v: number | null | undefined, unit = ''): string {
  if (v === null || v === undefined) return '—'
  return `${v}${unit}`
}

function merchantProducts(): MerchantProduct[] {
  return DEMO_MERCHANT_PRODUCT_SEEDS.map((seed, idx) => {
    const local = getProduct(seed.id)
    if (local) return withDemoMerchantImage({ ...local, sample: true })
    const createdAt = new Date().toISOString()
    const base: MerchantProduct = {
      ...seed,
      sample: true,
      version: 3,
      updatedAt: createdAt,
      scCode: seed.scCode ?? DEMO_MERCHANT_BUSINESS.scCode,
      faq: seed.faq ?? [],
    }
    const encoded = buildPublicPayload(base, DEMO_MERCHANT_BUSINESS)
    return {
      ...base,
      updatedAt: new Date(Date.now() - idx * 86400000).toISOString(),
      public: { d: encoded.d, generatedAt: createdAt, version: 3, length: encoded.length, trimmed: encoded.trimmed },
    }
  })
}

const ALLERGEN_NAME = new Map(allergenClasses.map((a) => [a.id, a.name]))

/**
 * 商家透明公示 `/shops`：用户端可直接查看模拟商家「良心食品小作坊」的全部公开信息与产品自查、公示链接。
 */
export default function ShopsPage() {
  const shop = DEMO_MERCHANT_BUSINESS
  const businessType = BUSINESS_TYPES.find((t) => t.id === shop.type)
  const products = useMemo(() => merchantProducts(), [])
  const checks = useMemo(
    () =>
      products.map((p) => ({
        p,
        c: runSelfCheck(p, shop),
      })),
    [products, shop],
  )
  const totalClaims = checks.reduce((n, x) => n + splitClaimsByRule(x.c.evaluation.claims).ruled.length, 0)
  const published = products.filter((p) => p.public).length
  const totalMust = checks.reduce((n, x) => n + x.c.counts.must, 0)
  const totalShould = checks.reduce((n, x) => n + x.c.counts.should, 0)

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="tag tag--moss">商家公示</span>
          <span className="tag tag--plain">用户端透明档案</span>
          <span className="tag tag--stone">演示商家</span>
          <SourceBadge kind="merchant" label="商家自述信息" />
        </div>
        <div className="shops-head">
          <div className="stack stack--sm" style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h1>{shop.shopName}</h1>
            <p className="lead">{shop.intro}</p>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <span className="tag tag--moss">{businessType?.name ?? '预包装食品'}</span>
              <span className="tag tag--plain">经营者 {shop.owner}</span>
              <span className="tag tag--plain">{shop.address}</span>
            </div>
          </div>
          <div className="shops-head__mascot" aria-hidden="true">
            <MascotNote pose="card" size={84} text="商家把配料、营养表和自查结果都放在了这一页，可以直接对照。" />
          </div>
        </div>
      </header>

      <Notice tone="sand">
        本页为演示商家档案：店铺信息、产品和自查记录均为合成演示数据，不对应真实经营主体；每条声称按公开标准条件与标签标示值逐条比对，用来展示规则如何给出四态结论。
      </Notice>

      <section className="shops-stats" aria-label="商家数据概览">
        <div className="shops-stat">
          <b className="num">{products.length}</b>
          <span>公示产品</span>
        </div>
        <div className="shops-stat">
          <b className="num">{published}</b>
          <span>已生成公示码</span>
        </div>
        <div className="shops-stat">
          <b className="num">{totalClaims}</b>
          <span>声称自查条目</span>
        </div>
        <div className="shops-stat">
          <b className="num">{totalMust + totalShould}</b>
          <span>待核对事项</span>
        </div>
      </section>

      <div className="shops-grid">
        <Card className="stack stack--sm">
          <h2 className="card__title">商家基本信息</h2>
          <dl className="kv">
            <dt>商家昵称</dt>
            <dd>{shop.nickname}</dd>
            <dt>店铺名称</dt>
            <dd>{shop.shopName}</dd>
            <dt>经营业态</dt>
            <dd>
              {businessType?.name ?? shop.type} <span className="tiny">{businessType?.desc ?? ''}</span>
            </dd>
            <dt>经营地址</dt>
            <dd>{shop.address}</dd>
            <dt>负责人</dt>
            <dd>{shop.owner}</dd>
            <dt>联系电话</dt>
            <dd className="num">{shop.contact}</dd>
            <dt>食品生产许可证</dt>
            <dd className="num">{shop.scCode}</dd>
            <dt>执行标准</dt>
            <dd>{shop.standardCodes?.join('、')}</dd>
            <dt>入驻时间</dt>
            <dd className="num">{shop.createdAt.slice(0, 10)}</dd>
            <dt>最近更新</dt>
            <dd className="num">{shop.updatedAt?.slice(0, 10) ?? '—'}</dd>
          </dl>
        </Card>

        <Card className="stack stack--sm">
          <h2 className="card__title">公开承诺</h2>
          <p className="muted">{shop.promise}</p>
          <div className="stack stack--sm">
            <h3 className="card__title" style={{ fontSize: 'var(--fs-sm)' }}>
              页面里能核对什么
            </h3>
            <ul className="shops-list">
              <li>每件产品的配料表全文、营养成分表与致敏物质提示</li>
              <li>每条标签声称的四态自查结论与规则依据</li>
              <li>每个版本的公示码，扫码后看到同一份公示与同源判定</li>
              <li>产品版本记录与待调整事项，改版后会重新生成公示码</li>
            </ul>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <SourceBadge kind="merchant" label="商家自述" />
            <span className="tiny">商家的自述字段由商家填写；产品自查由平台用公开标准文本规则统一生成。</span>
          </div>
          <div className="shops-userline">
            <FeatureIcon name="user" size={22} />
            <span className="tiny">
              社区用户 <b>{DEMO_USER.nickname}</b> 已上传 {DEMO_USER.uploads} 组包装档案，笔记与纠错对所有访客可见。
            </span>
            <Link className="section__more" to="/community">
              看商品笔记
            </Link>
          </div>
        </Card>
      </div>

      <Section title="公示产品" sub={`共 ${products.length} 件（合成演示数据），配料、营养表、致敏物质与声称比对结论全部展开可查`}>
        <div className="stack">
          {checks.map(({ p, c }) => {
            const publicLink = p.public ? `/m?d=${encodeURIComponent(p.public.d)}` : undefined
            const { ruled, unruled } = splitClaimsByRule(c.evaluation.claims)
            const claimCount = (status: string) => ruled.filter((x) => x.current.status === status).length
            const notMeets = claimCount('not_meets')
            const needsCheck = claimCount('needs_check')
            const insufficient = claimCount('insufficient_evidence')
            return (
              <Card key={p.id} id={p.id} className="shops-product stack stack--sm">
                <div className="shops-product__head">
                  {p.images?.front ? (
                    <span className="prod-thumb prod-thumb--lg">
                      <img src={p.images.front} alt={`${p.name} 商品图`} loading="lazy" />
                    </span>
                  ) : null}
                  <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                    <div className="stack stack--sm" style={{ minWidth: 0, flex: 1 }}>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <span className="tag tag--ink num">v{p.version}</span>
                        <span className="tag tag--plain">{p.category}</span>
                        {p.public ? <span className="tag tag--moss">已公示</span> : <span className="tag tag--stone">待生成公示码</span>}
                        {p.sample ? <SourceBadge kind="demo" label="演示样品" /> : null}
                      </div>
                      <h3 className="card__title">{p.name}</h3>
                      <p className="tiny">
                        {p.spec ? `${p.spec} · ` : ''}标示基准 {p.basis.type === '100ml' ? '每 100 mL' : p.basis.type === '100g' ? '每 100 g' : '每份'} · 更新于{' '}
                        {new Date(p.updatedAt).toLocaleDateString('zh-CN')}
                      </p>
                    </div>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {publicLink ? (
                        <Link className="btn btn--primary btn--sm" to={publicLink}>
                          <FeatureIcon name="qr" size={15} />
                          看公示页
                        </Link>
                      ) : null}
                      <Link className="btn btn--soft btn--sm" to={`/result/${p.id}`}>
                        看核验结果
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="shops-product__grid">
                  <div className="shops-block">
                    <h4>配料表</h4>
                    <p className="tiny">{p.ingredientsText}</p>
                  </div>
                  <div className="shops-block">
                    <h4>营养成分表（每 {p.basis.type === '100ml' ? '100 mL' : '100 g'}）</h4>
                    <div className="shops-nut">
                      <span>能量 {fmtNum(p.nutrition.energyKcal, ' kcal')}</span>
                      <span>蛋白质 {fmtNum(p.nutrition.protein, ' g')}</span>
                      <span>脂肪 {fmtNum(p.nutrition.fat, ' g')}</span>
                      <span>碳水 {fmtNum(p.nutrition.carb, ' g')}</span>
                      <span>糖 {fmtNum(p.nutrition.sugar, ' g')}</span>
                      <span>膳食纤维 {fmtNum(p.nutrition.fiber, ' g')}</span>
                      <span>钠 {fmtNum(p.nutrition.sodium, ' mg')}</span>
                      {p.nutrition.saturatedFat !== undefined ? <span>饱和脂肪 {fmtNum(p.nutrition.saturatedFat, ' g')}</span> : null}
                    </div>
                  </div>
                  <div className="shops-block">
                    <h4>致敏物质与生产者</h4>
                    <p className="tiny">
                      致敏提示：
                      {p.allergenDeclared.length ? p.allergenDeclared.map((id) => ALLERGEN_NAME.get(id) ?? id).join('、') : '未声明八类致敏物质'}
                    </p>
                    <p className="tiny">
                      生产许可证：{p.scCode} · 执行标准：{p.standardCode}
                    </p>
                  </div>
                </div>

                <div className="shops-claims">
                  <div className="row row--between" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <h4>声称比对（{ruled.length} 条）</h4>
                    <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {ruled.length === 0 ? <span className="tag tag--plain">配料与营养解读</span> : null}
                      {notMeets > 0 ? <span className="tag tag--ochre">不满足 {notMeets}</span> : null}
                      {needsCheck > 0 ? <span className="tag tag--stone">需核对 {needsCheck}</span> : null}
                      {insufficient > 0 ? <span className="tag tag--stone">证据不足 {insufficient}</span> : null}
                    </span>
                  </div>
                  {ruled.length ? (
                    <div className="shops-claim-list">
                      {ruled.map((evc) => (
                        <div key={evc.claimText} className="shops-claim">
                          <StateBadge outcome={evc.current.status} size={26} />
                          <div>
                            <strong>{evc.claimText}</strong>
                            <span className={'tag tag--plain ' + OUTCOME_CLASS[evc.current.status]}>{OUTCOME_LABEL[evc.current.status]}</span>
                            <p className="tiny">{evc.current.sentence}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="tiny">这件商品的配料表与营养成分表已整理，可在核验结果查看逐条解读。</p>
                  )}
                  {unruled.length ? (
                    <p className="tiny" style={{ margin: 0 }}>
                      另有 {unruled.length} 条宣传语暂未收录到核对规则：{unruled.map((evc) => evc.claimText).join('、')}。只记录原文，不判对错。
                    </p>
                  ) : null}
                </div>

                {p.faq?.length ? (
                  <details className="shops-faq">
                    <summary className="link-btn">商家常见问答（{p.faq.length} 条）</summary>
                    <div className="stack stack--sm" style={{ marginTop: 8 }}>
                      {p.faq.map((f) => (
                        <div key={f.q}>
                          <strong className="tiny">Q：{f.q}</strong>
                          <p className="tiny">A：{f.a}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
                {p.public ? (
                  <p className="tiny num shops-public">
                    公示码生成于 {new Date(p.public.generatedAt).toLocaleString('zh-CN')} · 载荷 {p.public.length} 字符
                  </p>
                ) : null}
              </Card>
            )
          })}
        </div>
      </Section>

      <Card className="card--sunken">
        <MascotNote
          pose="magnifier"
          size={84}
          text="想核对哪一件？点开产品看配料、营养表与自查结论；有公示码的产品还能直接扫码看同一份公示。"
        />
      </Card>
      <p className="tiny">页面内容为演示商家的自述信息与合成示例产品，按平台同源规则对标签标示值逐条比对，供日常选购与标签对照参考。</p>
    </div>
  )
}
