import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, QrCode, Section, SourceBadge, useCopy } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { buildPublicPayload, listVersions, publicUrl, publishProduct } from '../../lib/models'
import { runSelfCheck } from '../../lib/selfcheck'
import { splitClaimsByRule } from '../../lib/engine'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 公示页与二维码 `/merchant/public` —— 预览、生成载荷与二维码、版本记录（15 §3.12）
 */
export default function MerchantPublicPage() {
  const { id, setId, product, business, refresh } = useMerchantProduct()
  const { copied, copy } = useCopy()
  const [justMade, setJustMade] = useState(false)

  const encoded = useMemo(() => (product ? buildPublicPayload(product, business) : null), [product, business])
  const versions = useMemo(() => (product ? listVersions(product.id).slice(0, 6) : []), [product])

  if (!product || !encoded) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">公示</span>
          <h1>公示页与二维码</h1>
          <p className="lead">先建一个产品档案，再来生成公示码。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
      </div>
    )
  }

  const check = runSelfCheck(product, business)
  const ev = check.evaluation
  const { ruled: ruledClaims, unruled: unruledClaims } = splitClaimsByRule(ev.claims)
  const pub = product.public
  const url = pub ? publicUrl(pub.d) : ''
  const canPublish = check.counts.must === 0

  const publish = () => {
    publishProduct(product.id, business)
    setJustMade(true)
    refresh()
  }

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">公示</span>
        <h1>公示页与二维码</h1>
        <p className="lead">二维码是生成时的数据快照。改版后需要重新生成并重新印刷。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      {!canPublish ? (
        <Notice tone="ochre">
          这件产品还有 {check.counts.must} 项必改。先处理完再生成公示码。
          <Link to="/merchant/fixes" style={{ marginLeft: 8 }}>
            看修正清单
          </Link>
        </Notice>
      ) : null}

      {justMade ? <Notice tone="moss">已生成新的公示码，旧码不会自动失效。</Notice> : null}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' }}>
        <Section title="预览" sub="消费者扫码后看到的首屏">
          <div className="phone">
            <div className="phone__bar">公示页</div>
            <div className="phone__body stack stack--sm">
              <div style={{ background: 'var(--moss)', color: 'var(--paper-raised)', borderRadius: 10, padding: '10px 12px' }}>
                <strong>{business?.shopName ?? '商家自查公示'}</strong>
                <div style={{ fontSize: 12, opacity: 0.9 }}>{product.name}</div>
              </div>
              <div className="pub-declare" style={{ marginTop: 0, fontSize: 12 }}>
                {COPY.publicDisclaimer}
              </div>
              <div className="card card--flat" style={{ padding: 10 }}>
                <div className="row row--between">
                  <strong>{product.name}</strong>
                  <SourceBadge kind="merchant" />
                </div>
                <p className="tiny" style={{ marginTop: 4 }}>
                  {ev.summary.sentence}
                </p>
              </div>
              {ruledClaims.slice(0, 2).map((c) => (
                <div key={c.claimText} className="card card--flat" style={{ padding: 10 }}>
                  <div className="row row--between">
                    <strong style={{ fontSize: 14 }}>{c.claimText}</strong>
                    <span className={`tag tag--${c.current.status === 'meets' ? 'moss' : c.current.status === 'not_meets' ? 'ochre' : 'stone'}`}>
                      {c.current.status === 'meets' ? '符合' : c.current.status === 'not_meets' ? '不满足' : c.current.status === 'needs_check' ? '需核对' : '证据不足'}
                    </span>
                  </div>
                </div>
              ))}
              {unruledClaims.length ? (
                <p className="tiny" style={{ margin: 0 }}>
                  另有 {unruledClaims.length} 条宣传语暂未收录到核对规则，只记录原文。
                </p>
              ) : null}
              <p className="tiny">{COPY.merchantSelf}</p>
              <p className="tiny">{COPY.packFirst}。</p>
              <div className="row" style={{ justifyContent: 'flex-end' }} aria-hidden="true">
                <div style={{ width: 46 }}>
                  <Mascot pose="sit" size={46} sticker={false} />
                </div>
              </div>
            </div>
          </div>
        </Section>

        <div className="stack">
          <Section title="二维码" sub={pub ? `生成于 ${new Date(pub.generatedAt).toLocaleString('zh-CN')}` : '尚未生成'}>
            {pub ? (
              <div className="stack" style={{ alignItems: 'flex-start' }}>
                <QrCode value={url} downloadName={`${product.name}-公示码.png`} caption="扫码看到的是公示页，不是结论" />
                <div className="card card--flat stack stack--sm" style={{ width: '100%' }}>
                  <span className="tiny">公示页地址</span>
                  <code style={{ wordBreak: 'break-all', fontSize: 12 }}>{url}</code>
                  <div className="btn-row">
                    <button type="button" className="btn btn--sm btn--soft" onClick={() => copy(url)}>
                      <Icon name="copy" size={16} />
                      {copied ? '已复制' : '复制地址'}
                    </button>
                    <Link className="btn btn--sm btn--ghost" to={`/m?d=${pub.d}`}>
                      打开公示页
                    </Link>
                  </div>
                </div>
                <p className="tiny">
                  载荷长度 {pub.length} 字符（{pub.length <= 800 ? '5 cm 价签可用' : pub.length <= 1200 ? 'A5 可用，5 cm 价签建议换大字版' : '超出建议容量'}）。
                  {pub.trimmed.length ? `已裁剪：${pub.trimmed.join('、')}。` : ''}
                </p>
              </div>
            ) : (
              <Card className="stack stack--sm">
                <div className="mascot-slot">
                  <div style={{ flex: 'none', width: 84 }}>
                    <Mascot pose="card" size={84} />
                  </div>
                  <div className="bubble" style={{ marginBottom: 10 }}>
                    还没生成。生成前先确认没有“必改”的项。
                  </div>
                </div>
                <button type="button" className="btn btn--primary" onClick={publish} disabled={!canPublish} aria-disabled={!canPublish}>
                  生成公示码
                </button>
                {!canPublish ? <p className="tiny">有必改的项时不能生成。</p> : <p className="tiny">当前载荷长度 {encoded.length} 字符。</p>}
              </Card>
            )}
          </Section>

          <Section title="桌贴预览" sub="可打印，贴在货架或收银台">
            <div className="poster">
              <div className="poster__band">{business?.shopName ?? '商家自查公示'}</div>
              <p style={{ fontWeight: 600 }}>{product.name}</p>
              <p className="tiny" style={{ marginBottom: 10 }}>
                扫一扫，看配料、营养与逐条依据
              </p>
              {pub ? <QrCode value={url} size={160} /> : <div className="skeleton" style={{ width: 160, height: 160, margin: '0 auto' }} />}
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }}>
                <p className="tiny" style={{ maxWidth: '62%', textAlign: 'left' }}>
                  {COPY.publicDisclaimer}
                </p>
                <div style={{ width: 56 }} aria-hidden="true">
                  <Mascot pose="hang" size={56} sticker={false} />
                </div>
              </div>
            </div>
          </Section>
        </div>
      </div>

      <Section title="版本记录" sub="每次保存与生成都会留一条">
        <div className="list">
          {versions.length ? (
            versions.map((v) => (
              <div key={v.id} className="list__item">
                <span className="list__main">
                  <span className="list__title num">v{v.version}</span>
                  <span className="list__sub">
                    {new Date(v.at).toLocaleString('zh-CN')} · {v.snapshot.public ? '含公示码' : '未公示'}
                  </span>
                </span>
              </div>
            ))
          ) : (
            <div className="list__item">
              <span className="list__main">
                <span className="list__sub">还没有版本记录。</span>
              </span>
            </div>
          )}
        </div>
        {pub ? (
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn--soft btn--sm" onClick={publish} disabled={!canPublish}>
              重新生成
            </button>
            <Link className="btn btn--ghost btn--sm" to="/merchant/qr-kit">
              二维码物料
            </Link>
          </div>
        ) : null}
      </Section>

      <Card className="stack stack--sm">
        <p className="tiny">公示页是生成时的快照：改版后需要重新生成二维码并重新印刷，旧码仍可解码并显示旧版本。</p>
        <p className="tiny">{COPY.merchantSelf}</p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
