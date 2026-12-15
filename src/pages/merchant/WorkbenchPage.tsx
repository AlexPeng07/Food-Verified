import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { FeatureIcon, Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Disclaimer, Section } from '../../components/ui'
import { demoProducts } from '../../lib/seed'
import { withDemoMerchantImage, type DemoFeedbackEntry } from '../../lib/demoData'
import { getBusiness, listClaimKeeps, listProducts, listVersions, upsertProduct } from '../../lib/models'
import { runSelfCheck } from '../../lib/selfcheck'
import { splitClaimsByRule } from '../../lib/engine'
import { readKV, uid } from '../../lib/store'

/**
 * 商家工作台 `/merchant` —— 重点事项大卡 + 三张中卡 + 即时访问快捷区（15 §3.3 / §3.10）
 * 还没有产品时给三步引导与「用示例产品体验」；示例产品带“示例”标记。
 */
export default function WorkbenchPage() {
  const navigate = useNavigate()
  const business = getBusiness()
  const [tick, setTick] = useState(0)
  const products = useMemo(() => listProducts().map(withDemoMerchantImage), [tick])
  const keeps = useMemo(() => listClaimKeeps(), [tick])
  const versions = useMemo(() => listVersions(), [tick])
  const feedback = useMemo<DemoFeedbackEntry[]>(() => readKV<DemoFeedbackEntry[]>('merchant:feedback', []), [tick])

  if (!business) return <Navigate to="/merchant/onboard" replace />

  const checks = products.map((p) => ({ p, c: runSelfCheck(p, business) }))
  const pendingFeedback = feedback.filter((f) => f.status === '待回复').length
  const mustTotal = checks.reduce((s, x) => s + x.c.counts.must, 0)
  const shouldTotal = checks.reduce((s, x) => s + x.c.counts.should, 0)
  const published = products.filter((p) => p.public).length
  const toComplete = checks.filter((x) => x.c.counts.must + x.c.counts.should > 0).length
  const toPublish = products.filter((p) => !p.public).length
  const latest = products.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const first = checks[0]

  const todo = !products.length
    ? {
        title: '先建一个产品档案',
        text: '拍照不是必须的，照着标签填也能建档。建完就能跑三项自查。',
        cta: { to: '/merchant/products/new', label: '开始建档' },
        pose: 'sit' as const,
        line: '没有产品的时候，工作台只有一件事可做。',
      }
    : mustTotal > 0
      ? {
          title: `有 ${mustTotal} 项必改`,
          text: `涉及 ${checks.filter((x) => x.c.counts.must > 0).length} 件产品。先把必改的清掉，再生成公示码。`,
          cta: { to: '/merchant/fixes', label: '看修正清单' },
          pose: 'alert' as const,
          line: '必改的项都写了依据和改法。',
        }
      : shouldTotal > 0
        ? {
            title: `有 ${shouldTotal} 项建议改`,
            text: '没有必改的项。剩下的建议改可以按改版节奏处理。',
            cta: { to: '/merchant/fixes', label: '看修正清单' },
            pose: 'think' as const,
            line: '建议改的不急，但改版时顺手做掉最省事。',
          }
        : {
            title: published === products.length ? '全部已公示' : '可以生成公示码了',
            text: published === products.length ? '公示页和二维码都已生成。改版后需要重新生成并重新印刷。' : '当前没有必改或建议改的项，可以生成公示页与二维码。',
            cta: { to: '/merchant/public', label: published === products.length ? '管理公示页' : '去生成公示码' },
            pose: 'wave' as const,
            line: '公示码是生成时的快照，改版要重新生成。',
          }

  const loadSample = () => {
    const d = demoProducts.find((p) => p.id === 'demo-soda-0sugar') ?? demoProducts[0]
    if (!d) return
    const created = upsertProduct({
      id: uid(),
      name: d.name,
      spec: d.spec ?? '',
      category: d.category ?? '',
      basis: d.basis,
      nutrition: { ...d.nutrition },
      ingredientsText: d.ingredientsText,
      claims: d.claims.map((c) => ({ ...c })),
      allergenDeclared: d.allergens ?? [],
      faq: [],
      images: d.images ? { ...d.images } : undefined,
      sample: true,
      note: '示例产品：合成数据，非真实商品，仅用于体验三项自查与公示流程。',
    })
    setTick((t) => t + 1)
    navigate(`/merchant/check/claim?id=${created.id}`)
  }

  return (
    <div className="stack stack--lg">
      <header className="row row--between">
        <div>
          <span className="tag tag--ochre">商家端</span>
          <h1 style={{ marginTop: 6 }}>{business.shopName}</h1>
          <p className="lead">
            {business.nickname} · <Link to="/merchant/onboard">改业态</Link>
          </p>
        </div>
        <Link className="btn btn--soft btn--sm" to="/shops">
          查看用户端公示页
          <Icon name="arrow-right" size={16} />
        </Link>
      </header>

      <section className="todo">
        <div className="stack stack--sm">
          <span className="tag tag--moss">重点事项</span>
          <div className="todo__title">{todo.title}</div>
          <p className="muted">{todo.text}</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="tag tag--plain">待完善产品 {toComplete}</span>
            <span className="tag tag--plain">待处理反馈 {pendingFeedback}</span>
            <span className="tag tag--plain">待生成公示 {toPublish}</span>
          </div>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <Link className="btn btn--primary" to={todo.cta.to}>
              {todo.cta.label}
              <Icon name="arrow-right" size={18} />
            </Link>
            {products.length ? (
              <Link className="btn btn--ghost" to="/merchant/products">
                产品列表
              </Link>
            ) : null}
          </div>
          {latest ? (
            <p className="tiny">
              最近一次自查：{latest.name} · {new Date(latest.updatedAt).toLocaleString('zh-CN')} · <Link to="/merchant/export">导出备份</Link>
            </p>
          ) : null}
        </div>
        <div className="todo__aside">
          <div className="bubble todo__bubble">{todo.line}</div>
          <div className="todo__mascot">
            <Mascot pose={todo.pose} size={150} />
          </div>
        </div>
      </section>

      <section className="midcards" aria-label="三张中卡">
        <Link to="/merchant/products/new" className="midcard">
          <FeatureIcon name="tag" size={36} />
          <span className="midcard__title">建档</span>
          <span className="muted">手动或拍照都行，不强制拍照</span>
          <span className="tag tag--moss" style={{ alignSelf: 'flex-start' }}>
            {products.length ? `${products.length} 件产品` : '先建一份'}
          </span>
        </Link>
        <Link to="/merchant/check/claim" className="midcard">
          <FeatureIcon name="checklist" size={36} />
          <span className="midcard__title">三项自查</span>
          <span className="muted">声称、标签完整性、配料与致敏</span>
          <span className="tag tag--moss" style={{ alignSelf: 'flex-start' }}>
            {first ? `必改 ${first.c.counts.must} · 建议改 ${first.c.counts.should}` : '先建档'}
          </span>
        </Link>
        <Link to="/merchant/public" className="midcard">
          <FeatureIcon name="qr" size={36} />
          <span className="midcard__title">公示码</span>
          <span className="muted">生成公示页与二维码，扫码同源判定</span>
          <span className="tag tag--moss" style={{ alignSelf: 'flex-start' }}>
            {products.length ? `已公示 ${published}/${products.length}` : '先建档'}
          </span>
        </Link>
      </section>

      {products.length ? (
        <Section
          title="我的产品"
          sub={`${products.length} 件产品 · 已公示 ${published} 件 · 版本记录 ${versions.length} 条`}
          more="产品列表"
          moreTo="/merchant/products"
        >
          <div className="stack stack--sm">
            {checks.map(({ p, c }) => (
              <Card key={p.id} className="stack stack--sm">
                <div className="row" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  {p.images?.front ? (
                    <span className="prod-thumb">
                      <img src={p.images.front} alt={`${p.name} 商品图`} loading="lazy" />
                    </span>
                  ) : null}
                  <div className="stack stack--sm" style={{ flex: 1, minWidth: 0 }}>
                    <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <strong>{p.name}</strong>
                      <span className="tag tag--moss">v{p.version}</span>
                    </div>
                    <p className="tiny" style={{ margin: 0 }}>
                      {[p.spec, p.category].filter(Boolean).join(' · ') || '规格与品类未填'}
                      {p.ingredientsText ? ` · 配料：${p.ingredientsText.slice(0, 42)}${p.ingredientsText.length > 42 ? '…' : ''}` : ''}
                    </p>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {p.public ? <span className="tag tag--moss">已公示</span> : <span className="tag tag--stone">未公示</span>}
                      {c.counts.must > 0 ? <span className="tag tag--ochre">必改 {c.counts.must}</span> : null}
                      {c.counts.should > 0 ? <span className="tag tag--stone">建议改 {c.counts.should}</span> : null}
                      {(() => {
                        const { ruled, unruled } = splitClaimsByRule(c.evaluation.claims)
                        return (
                          <>
                            <span className="tag tag--plain">可核对声称 {ruled.length} 条</span>
                            {unruled.length ? <span className="tag tag--plain">{unruled.length} 条未收录规则</span> : null}
                          </>
                        )
                      })()}
                      <span className="tag tag--plain">配料 {c.evaluation.ingredients.length} 项</span>
                    </div>
                    <div className="btn-row">
                      <Link className="btn btn--soft btn--sm" to={`/merchant/check/claim?id=${p.id}`}>
                        看声称自查
                      </Link>
                      <Link className="btn btn--ghost btn--sm" to={`/merchant/products/new?id=${p.id}`}>
                        编辑档案
                      </Link>
                      <Link className="btn btn--ghost btn--sm" to="/merchant/public">
                        公示页
                      </Link>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      {keeps.length || versions.length ? (
        <div className="grid grid--2">
          {keeps.length ? (
            <Section title="最近声称留痕" sub={`共 ${keeps.length} 条 · 保留与撤回都有依据`} more="看声称自查" moreTo="/merchant/check/claim">
              <div className="stack stack--sm">
                {keeps.slice(0, 4).map((k) => (
                  <Card key={k.id} className="stack stack--sm">
                    <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <strong>{k.productName}</strong>
                      <span className={`tag ${k.action === 'keep' ? 'tag--moss' : 'tag--ochre'}`}>{k.action === 'keep' ? '保留原表述' : '撤回并改写'}</span>
                    </div>
                    <p className="tiny" style={{ margin: 0 }}>
                      「{k.claimText}」· {new Date(k.at).toLocaleDateString('zh-CN')}
                    </p>
                    <p className="muted" style={{ margin: 0 }}>
                      {k.reason}
                    </p>
                  </Card>
                ))}
              </div>
            </Section>
          ) : null}
          {versions.length ? (
            <Section title="最近版本记录" sub={`共 ${versions.length} 条 · 改版与公示都留痕`} more="版本历史" moreTo="/merchant/history">
              <div className="stack stack--sm">
                {versions
                  .slice()
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .slice(0, 4)
                  .map((v) => (
                    <Card key={v.id} className="stack stack--sm">
                      <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <strong>{v.snapshot.name}</strong>
                        <span className="tag tag--plain num">v{v.version}</span>
                      </div>
                      <p className="tiny" style={{ margin: 0 }}>
                        {new Date(v.at).toLocaleString('zh-CN')} · {v.snapshot.spec || '规格未填'} · {v.snapshot.claims.length} 条声称
                      </p>
                    </Card>
                  ))}
              </div>
            </Section>
          ) : null}
        </div>
      ) : null}

      {feedback.length ? (
        <Section title="最近消费者反馈" sub={`共 ${feedback.length} 条 · 待回复 ${pendingFeedback} 条`} more="全部反馈" moreTo="/merchant/feedback">
          <div className="grid grid--2">
            {feedback.slice(0, 4).map((f) => (
              <Card key={f.id} className="stack stack--sm">
                <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className="row" style={{ gap: 6 }}>
                    <span className={`tag ${f.kind === '纠错' ? 'tag--ochre' : f.kind === '提问' ? 'tag--moss' : 'tag--plain'}`}>{f.kind}</span>
                    <strong>{f.productName}</strong>
                  </span>
                  <span className={`tag ${f.status === '待回复' ? 'tag--ochre' : 'tag--stone'}`}>{f.status}</span>
                </div>
                <p className="muted" style={{ margin: 0 }}>
                  {f.text}
                </p>
                {f.reply ? <p className="tiny" style={{ margin: 0 }}>商家回复：{f.reply}</p> : null}
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      {!products.length ? (
        <Card className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">三步上手</h2>
            <span className="tag tag--moss">第一次来</span>
          </div>
          <ol className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            <li>建一份产品档案：选好业态，拍照或手填都行，不强制拍照。</li>
            <li>跑三项自查：声称、标签完整性、配料与致敏，生成必改 / 建议改 / 提示三级修正清单。</li>
            <li>生成公示页与二维码，手机扫码会用同一套规则重新判定，看到同源结论。</li>
          </ol>
          <div className="btn-row">
            <Link className="btn btn--primary" to="/merchant/products/new">
              开始建档
            </Link>
            <button type="button" className="btn btn--soft" onClick={loadSample}>
              用示例产品体验
            </button>
          </div>
          <p className="tiny">示例产品是合成数据，非真实商品，只用来体验流程，会在列表里带“示例”角标。</p>
        </Card>
      ) : null}

      <section aria-label="三项自查入口">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <div>
            <h2 className="section__title">三项自查入口</h2>
            <p className="section__sub">直接进某一项，逐条看依据</p>
          </div>
        </div>
        <div className="btn-row">
          <Link className="btn btn--soft btn--sm" to="/merchant/check/claim">
            声称自查{first ? ` · ${splitClaimsByRule(first.c.evaluation.claims).ruled.length} 条可核对` : ''}
          </Link>
          <Link className="btn btn--soft btn--sm" to="/merchant/check/label">
            标签完整性{first ? ` · 已填 ${first.c.labelFields.filter((f) => f.present).length}/${first.c.labelFields.length}` : ''}
          </Link>
          <Link className="btn btn--soft btn--sm" to="/merchant/check/ingredients">
            配料与致敏{first ? ` · ${first.c.evaluation.ingredients.length} 项配料` : ''}
          </Link>
        </div>
      </section>

      <section aria-label="即时访问">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <h2 className="section__title">即时访问</h2>
        </div>
        <div className="quick">
          <Link className="quick__item" to="/merchant/products">
            <FeatureIcon name="box" size={26} />
            最近产品
          </Link>
          <Link className="quick__item" to="/merchant/fixes">
            <FeatureIcon name="list" size={26} />
            修正清单
          </Link>
          <Link className="quick__item" to="/merchant/label-studio">
            <FeatureIcon name="pen" size={26} />
            标签工坊
          </Link>
          <Link className="quick__item" to="/merchant/nutrition-label">
            <FeatureIcon name="calculator" size={26} />
            营养标签生成器
          </Link>
          <Link className="quick__item" to="/merchant/history">
            <FeatureIcon name="clock" size={26} />
            版本历史
          </Link>
          <Link className="quick__item" to="/merchant/export">
            <FeatureIcon name="download" size={26} />
            导出备份
          </Link>
        </div>
      </section>

      <section aria-label="小工作台">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <h2 className="section__title">小工作台</h2>
        </div>
        <div className="quick">
          <Link className="quick__item" to="/merchant/check/nutrition">
            <FeatureIcon name="chart" size={26} />
            营养自查
          </Link>
          <Link className="quick__item" to="/merchant/library">
            <FeatureIcon name="folder" size={26} />
            档案库
          </Link>
          <Link className="quick__item" to="/merchant/feedback">
            <FeatureIcon name="chat" size={26} />
            反馈
          </Link>
          <Link className="quick__item" to="/merchant/trends">
            <FeatureIcon name="curve" size={26} />
            趋势
          </Link>
          <Link className="quick__item" to="/merchant/standard-watch">
            <FeatureIcon name="calendar" size={26} />
            标准更新
          </Link>
        </div>
      </section>

      <Card className="card--flat stack stack--sm">
        <p className="tiny">
          适用：{first ? first.c.applicable.join('、') : '建第一份档案后按业态显示'}。不适用：{first ? first.c.notApplicable.join('、') || '无' : '—'}。
        </p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
