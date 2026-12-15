import '../../styles/u3.css'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon, OUTCOME_LABEL, StateBadge, type Outcome } from '../../components/Icons'
import { JudgeMeta } from '../../components/domain'
import { MascotNote } from '../../components/Mascot'
import { ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge, Switch, useCopy, type SourceKind } from '../../components/ui'
import { ASSETS } from '../../lib/assets'
import { COPY } from '../../lib/copy'
import { evaluateProduct, splitClaimsByRule } from '../../lib/engine'
import { decodePayload } from '../../lib/payload'
import { allProductById } from '../../lib/seed'
import { recordShareCard } from '../../lib/achievements'
import { getBusiness, getHistory, getProduct, productToData } from '../../lib/models'
import type { ProductData } from '../../lib/types'

/**
 * 结论分享卡 `/share`（09 §2.37，支持 ?id=… 或 ?d=…）
 * 预览（3D 小据封面 + 商品名 + 结论句 + 四态点 + 配料表 + 免责）→ 开关 → 打印。
 * 卡上只有标签信息与结论，不含身高、体重等个人数据；商品或载荷缺失时给错误态。
 */

const FOUR: Outcome[] = ['meets', 'not_meets', 'insufficient_evidence', 'needs_check']

const SOURCE: Record<ProductData['source'], { kind: SourceKind; label: string }> = {
  demo: { kind: 'demo', label: '示例数据' },
  provided: { kind: 'provided', label: '社区上传档案' },
  photo: { kind: 'photo', label: '本次核验' },
  merchant: { kind: 'merchant', label: '扫码载荷' },
  off: { kind: 'off', label: 'Open Food Facts' },
  crowd: { kind: 'crowd', label: '众包上传' },
  scan: { kind: 'merchant', label: '扫码载荷' },
}

function resolveProduct(id?: string, d?: string): { product?: ProductData; hashOk?: boolean; error?: 'broken' | 'missing' } {
  if (d) {
    const dec = decodePayload(d)
    if (!dec.ok || !dec.product) return { error: 'broken' }
    return { product: dec.product, hashOk: dec.hashOk }
  }
  if (!id) return { error: 'missing' }
  const hist = getHistory(id)
  if (hist) return { product: hist.product }
  const known = allProductById.get(id)
  if (known) return { product: known }
  const mp = getProduct(id)
  if (mp) return { product: productToData(mp, getBusiness()) }
  return { error: 'missing' }
}

export default function SharePage() {
  const [params] = useSearchParams()
  const id = params.get('id') ?? undefined
  const d = params.get('d') ?? undefined
  const [showName, setShowName] = useState(true)
  const [showIngredients, setShowIngredients] = useState(true)
  const [large, setLarge] = useState(false)
  const { copied, copy } = useCopy()

  useEffect(() => {
    document.body.classList.add('u3-print-share')
    return () => {
      document.body.classList.remove('u3-print-share')
    }
  }, [])

  const resolved = useMemo(() => resolveProduct(id, d), [id, d])
  const product = resolved.product
  const evaluation = useMemo(() => (product ? evaluateProduct(product) : null), [product])

  useEffect(() => {
    if (product) recordShareCard()
  }, [product?.id])

  if (!product || !evaluation) {
    const broken = resolved.error === 'broken'
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="分享卡" title="把结论存成一张卡" lead="卡上只有商品名、结论、来源和免责，不含任何个人数据。" />
        <Card className="card--sunken">
          <MascotNote pose="question" text="先核验一件商品，或从核验历史里选一条记录，就能生成结论卡。" />
        </Card>
        <Card>
          <ErrorState
            title={broken ? COPY.qrDamaged : '没有找到可以分享的结论'}
            text={broken ? '可能是截图或转发过程中被改动。' : '分享卡需要一件商品的核验记录，记录保存在你的个人空间。'}
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/scan">
                  去核验一件
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/history">
                  看核验历史
                </Link>
              </>
            }
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const src = SOURCE[product.source]
  const { ruled, unruled } = splitClaimsByRule(evaluation.claims)

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="分享卡" title="把结论存成一张卡" lead="卡上只有商品名、结论、来源和免责，不含任何个人数据。打印时导航会自动去掉。" />

      <Card className="card--sunken no-print">
        <MascotNote pose="cheer" text="核对完的结论可以打印或另存为 PDF，卡上只保留商品名、结论、来源和免责。" />
      </Card>

      {product.source === 'demo' ? (
        <Notice tone="sand">
          {COPY.demoNote} <SourceBadge kind="demo" />
        </Notice>
      ) : null}
      {product.source === 'merchant' ? (
        <Notice tone="ochre">
          {COPY.publicDisclaimer} {COPY.packFirst}。
        </Notice>
      ) : null}
      {resolved.hashOk === false ? (
        <Notice tone="ochre">
          {COPY.qrDamaged}。
        </Notice>
      ) : null}

      <Section title="预览" sub="样式固定为奶油纸；深色版式不在设计规范内">
        <div className={`sharecard u3-share${large ? ' u3-share--large' : ''}`} id="share-card">
          <div className="sharecard__top">
            <span className="sharecard__title">食安有据 · 结论卡</span>
            <SourceBadge kind={src.kind} label={src.label} />
          </div>

          <div className="u3-share__cover">
            <span className="tape" aria-hidden="true" />
            <img src={ASSETS.clay} alt="小据插画" width={220} height={220} />
          </div>

          <div className="u3-share__name">{showName ? product.name : '某商品（名称已隐藏）'}</div>
          <p className="u3-share__sentence">{evaluation.summary.sentence}</p>

          {ruled.length ? (
            <div className="u3-share__states">
              {FOUR.map((o) => (
                <div className={`u3-share__state${evaluation.summary.status === o ? ' is-on' : ''}`} key={o}>
                  <StateBadge outcome={o} size={26} />
                  <span>{OUTCOME_LABEL[o]}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="tiny" style={{ textAlign: 'center' }}>
              未标示可核对声称 · 按配料表与营养成分表逐条解读
            </p>
          )}

          {ruled.length ? (
            <div>
              {ruled.slice(0, 3).map((c) => (
                <div className="u3-share__claim" key={c.claimText}>
                  <StateBadge outcome={c.current.status} size={22} />
                  <div className="u3-share__claim-main">
                    <strong className="u3-wrap-text">{c.claimText}</strong>
                    <span className="tiny"> · {OUTCOME_LABEL[c.current.status]}</span>
                    <p className="tiny u3-wrap-text">{c.current.sentence}</p>
                  </div>
                </div>
              ))}
              {ruled.length > 3 ? <p className="tiny">其余 {ruled.length - 3} 条见结果页。</p> : null}
              {unruled.length ? (
                <p className="tiny" style={{ textAlign: 'center' }}>
                  另有 {unruled.length} 条宣传语暂未收录到核对规则，只记录原文。
                </p>
              ) : null}
            </div>
          ) : unruled.length ? (
            <p className="tiny" style={{ textAlign: 'center' }}>
              包装上的 {unruled.length} 条说法暂未收录到核对规则，只记录原文：{unruled.slice(0, 4).map((c) => c.claimText).join('、')}
              {unruled.length > 4 ? '…' : ''}。
            </p>
          ) : (
            <p className="tiny" style={{ textAlign: 'center' }}>
              未标示含量声称，可对照配料表与营养成分表阅读。
            </p>
          )}

          {showIngredients ? (
            <div style={{ marginTop: 10 }}>
              <span className="tiny">配料表</span>
              <p className="u3-share__ing">{product.ingredientsText || '未提供配料表'}</p>
            </div>
          ) : null}

          <div className="u3-share__foot">
            <JudgeMeta evaluation={evaluation} />
            <p style={{ marginTop: 4 }}>{COPY.userDisclaimer}</p>
          </div>
        </div>
      </Section>

      <Section title="样式" sub="开关只影响这张卡">
        <Card className="stack stack--sm no-print">
          <Switch checked={showName} onChange={setShowName} label="显示商品名" />
          <Switch checked={showIngredients} onChange={setShowIngredients} label="显示配料表" />
          <Switch checked={large} onChange={setLarge} label="大字模式" />
          <p className="tiny">隐藏商品名后，卡上只留结论与依据；大字模式适合投屏和打印。</p>
        </Card>
      </Section>

      <Section title="保存" sub="可打印或另存为 PDF，也可复制链接分享">
        <div className="btn-row no-print">
          <button type="button" className="btn btn--primary" onClick={() => window.print()}>
            <Icon name="print" size={18} />
            打印 / 另存为 PDF
          </button>
          <button type="button" className="btn btn--soft" onClick={() => void copy(window.location.href)}>
            <Icon name="copy" size={18} />
            {copied ? '已复制链接' : '复制链接'}
          </button>
          <Link className="btn btn--ghost" to={d ? `/result?d=${encodeURIComponent(d)}` : `/result/${product.id}`}>
            回到结果页
          </Link>
        </div>
        <p className="tiny no-print">打印时导航、页脚和这些按钮都会去掉，只留卡片。需要图片时可以用系统截图。</p>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
