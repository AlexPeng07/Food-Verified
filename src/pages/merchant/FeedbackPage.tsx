import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, Section } from '../../components/ui'
import { faqs } from '../../lib/seed'
import { getBusiness, listProducts, upsertProduct } from '../../lib/models'

/**
 * 消费者反馈 /merchant/feedback —— 本机没有消费者数据源，改为「预设问答的经营」+ 如实空态
 */
export default function FeedbackPage() {
  const business = getBusiness()
  const [products, setProducts] = useState(() => listProducts())
  const [activeId, setActiveId] = useState(() => listProducts()[0]?.id ?? '')

  const active = products.find((p) => p.id === activeId)
  const merchantFaq = useMemo(() => faqs.filter((f) => f.audience === 'merchant'), [])

  const toggle = (q: string, a: string) => {
    if (!active) return
    const list = active.faq ?? []
    const exists = list.some((f) => f.q === q.slice(0, 40))
    const nextFaq = exists ? list.filter((f) => f.q !== q.slice(0, 40)) : list.length >= 3 ? list : [...list, { q: q.slice(0, 40), a: a.slice(0, 40) }]
    upsertProduct({ ...active, faq: nextFaq })
    setProducts(listProducts())
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="消费者反馈"
        title="扫码的人常问什么"
        lead="当前版本没有服务端，收不到真实的消费者提问与评价。这里能做的是把预设问答准备好，让它随公示码一起展示。"
      />

      <Notice tone="ochre">
        本轮没有消费者端反馈数据源，所以没有「最新反馈」列表。不编造提问与评价。等接入服务端后再显示真实反馈。
      </Notice>

      <Card className="card--sunken">
        <div className="m-split m-split--even">
          <div className="stack stack--sm">
            <p className="muted">
              预设问答最多 3 条，会写进公示载荷。文字要短、要能自己核实，别写“放心”“绝对”这类承诺。
            </p>
            <div className="m-tiles">
              <div className="m-tile">
                <span className="m-tile__k">可展示上限</span>
                <span className="m-tile__v">3 条</span>
                <span className="m-tile__n">受二维码容量限制</span>
              </div>
              <div className="m-tile">
                <span className="m-tile__k">当前产品已选</span>
                <span className="m-tile__v">{active?.faq?.length ?? 0}</span>
                <span className="m-tile__n">{active?.name ?? '未选择产品'}</span>
              </div>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="tea" size={96} />
          </div>
        </div>
      </Card>

      {products.length ? (
        <Section title="按产品选预设问答" sub="勾选后立即保存为新版本">
          <div className="stack stack--sm">
            <div className="u1-chiprow">
              {products.map((p) => (
                <button key={p.id} type="button" className="filter" aria-pressed={p.id === activeId} onClick={() => setActiveId(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>

            {active ? (
              <Card className="stack">
                <div className="row row--between">
                  <strong>{active.name}</strong>
                  <span className="tiny">
                    v{active.version} · {new Date(active.updatedAt).toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className="stack stack--sm">
                  {merchantFaq.map((f) => {
                    const picked = (active.faq ?? []).some((x) => x.q === f.q.slice(0, 40))
                    return (
                      <label key={f.id} className={`m-option${picked ? ' m-option--picked' : ''}`}>
                        <span className="m-option__head">
                          <span className="row" style={{ gap: 8 }}>
                            <input type="checkbox" checked={picked} onChange={() => toggle(f.q, f.a)} />
                            <strong className="m-break">{f.q}</strong>
                          </span>
                          {picked ? <span className="tag tag--moss">已选</span> : null}
                        </span>
                        <span className="m-option__text m-break">{f.a}</span>
                        {f.standards.length ? <span className="tiny">依据：{f.standards.join('；')}</span> : null}
                      </label>
                    )
                  })}
                </div>
                <p className="tiny">
                  {active.faq?.length
                    ? `已选：${active.faq.map((f) => f.q).join('、')}。生成公示码时会一起打包。`
                    : '还没选问答。不选也可以生成公示码，公示页就不显示问答区块。'}
                </p>
                <div className="row" style={{ gap: 8 }}>
                  <Link className="btn btn--soft btn--sm" to="/merchant/public">
                    生成公示码
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/merchant/products/new?id=${active.id}`}>
                    去档案里改
                  </Link>
                </div>
              </Card>
            ) : null}
          </div>
        </Section>
      ) : (
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="建档后才能准备预设问答。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                去建档
              </Link>
            }
          />
        </Card>
      )}

      <Section title="消费者端会看到什么" sub="以示例公示页为例">
        <Card className="stack stack--sm">
          <div className="m-rowline">
            <span className="m-rowline__k">顶部声明</span>
            <span className="m-rowline__v">本页为企业自查公示，展示商家填写的标签信息与同源规则比对结果。</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">逐条状态</span>
            <span className="m-rowline__v">由同一套规则在扫码端重新判定，不是商家写死的结论。</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">问答区</span>
            <span className="m-rowline__v">最多 3 条，标注“商家自行填写”。</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">纠错入口</span>
            <span className="m-rowline__v">消费者可以提交结构化的纠错，不需要注册。</span>
          </div>
          <Link className="btn btn--ghost btn--sm" to="/m?d=demo-1" style={{ alignSelf: 'flex-start' }}>
            <Icon name="eye" size={16} />
            打开示例公示页
          </Link>
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <Notice tone="sand">没有服务端就没有真实的消费者反馈。这一页能做的只有把问答与声明准备好。</Notice>
        <p className="tiny">当前店铺：{business?.shopName ?? '未填写'}</p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
