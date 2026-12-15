import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mascot } from '../../components/Mascot'
import { VerdictBar } from '../../components/domain'
import { FixCard, LevelCounts, ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, Section } from '../../components/ui'
import { EmptyState } from '../../components/States'
import { useMerchantProduct } from '../../lib/useMerchantProduct'
import { splitClaimsByRule } from '../../lib/engine'
import { addClaimKeep, claimKeepHistory, latestClaimKeep, listClaimKeeps, productToData, type ClaimKeepRecord, type MerchantBusiness, type MerchantProduct } from '../../lib/models'
import { suggestClaimAlternatives } from '../../lib/rewrite'
import type { ClaimEvaluation } from '../../lib/types'

const QUICK_REASONS = ['包装已另行标示含量', '配方表已核对', '检测报告留存备查', '正在改版，暂保留']

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { hour12: false })
}

/**
 * 单条声称卡片：结论与依据 + 3 种替代表述 + “已确认保留原表述”留痕（09 §3.6）
 */
function ClaimReviewCard({
  ev,
  product,
  business,
  keeps,
  onChanged,
}: {
  ev: ClaimEvaluation
  product: MerchantProduct
  business: MerchantBusiness | null
  keeps: ClaimKeepRecord[]
  onChanged: () => void
}) {
  const keepId = useId()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')

  const productData = productToData(product, business)
  const rewrites = suggestClaimAlternatives(ev, productData)
  const history = claimKeepHistory(keeps, product.id, ev.claimText)
  const latest = latestClaimKeep(keeps, product.id, ev.claimText)
  const kept = latest?.action === 'keep'

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      window.setTimeout(() => setCopied((k) => (k === key ? '' : k)), 1600)
    } catch {
      setCopied('')
    }
  }

  const submitKeep = () => {
    const text = reason.trim()
    if (text.length < 2) {
      setError('请填写保留原表述的理由（至少 2 个字）。')
      return
    }
    addClaimKeep({
      productId: product.id,
      productName: product.name,
      productVersion: product.version,
      claimText: ev.claimText,
      action: 'keep',
      reason: text,
    })
    setReason('')
    setError('')
    setOpen(false)
    onChanged()
  }

  const withdraw = () => {
    addClaimKeep({
      productId: product.id,
      productName: product.name,
      productVersion: product.version,
      claimText: ev.claimText,
      action: 'withdraw',
      reason: '撤回“保留原表述”记录',
    })
    onChanged()
  }

  return (
    <div className="claim-block">
      <VerdictBar ev={ev} />

      <div className="claim-extra stack stack--sm">
        <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="claim-extra__title">替代表述（3 种）</span>
          <span className="tiny">只改语言，不改数值事实</span>
        </div>
        <ol className="rewrite-list">
          {rewrites.map((r, i) => (
            <li key={r.key} className="rewrite-item">
              <span className="rewrite-item__no" aria-hidden="true">
                {i + 1}
              </span>
              <div className="rewrite-item__body">
                <span className="tag tag--plain">{r.title}</span>
                <p className="rewrite-item__text">{r.text}</p>
              </div>
              <button type="button" className="link-btn rewrite-item__copy" onClick={() => copy(`${ev.claimText}-${r.key}`, r.text)}>
                {copied === `${ev.claimText}-${r.key}` ? '已复制' : '复制'}
              </button>
            </li>
          ))}
        </ol>
        <p className="tiny">数值取自当前标签与规则引擎的换算结果；是否采用仍需按标准条款核对。</p>

        <div className="claim-keep">
          {kept && latest ? (
            <div className="stack stack--sm">
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="tag tag--ochre">已确认保留原表述</span>
                <span className="tiny">
                  v{latest.productVersion} 留痕 · {formatTime(latest.at)}
                </span>
              </div>
              <p className="claim-keep__reason">理由：{latest.reason}</p>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="link-btn" onClick={withdraw}>
                  撤回保留记录
                </button>
                <span className="tiny">撤回会新增一条留痕，不删除历史。</span>
              </div>
            </div>
          ) : open ? (
            <div className="stack stack--sm">
              <label className="field__label" htmlFor={keepId}>
                保留理由（必填，记入留痕）
              </label>
              <div className="chiprow">
                {QUICK_REASONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="filter"
                    aria-pressed={reason === q}
                    onClick={() => {
                      setReason(q)
                      setError('')
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <textarea
                id={keepId}
                className="textarea"
                value={reason}
                placeholder="写明为什么保留原表述，例如：包装侧面已标注糖含量，正在核对检测报告。"
                onChange={(e) => {
                  setReason(e.target.value)
                  if (error) setError('')
                }}
              />
              {error ? <p className="field__error">{error}</p> : null}
              <div className="btn-row">
                <button type="button" className="btn btn--soft btn--sm" onClick={submitKeep}>
                  确认保留并留痕
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    setOpen(false)
                    setError('')
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="tiny">核对后仍要保留这句原表述？可以标记并写明理由，留痕记入你的版本记录。</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(true)}>
                已确认，保留原表述
              </button>
            </div>
          )}

          {history.length > 1 ? (
            <details className="claim-keep__history">
              <summary className="link-btn">留痕记录（{history.length} 条）</summary>
              <ul className="stack stack--sm">
                {history.map((h) => (
                  <li key={h.id} className="tiny">
                    {formatTime(h.at)} · v{h.productVersion} · {h.action === 'keep' ? '保留' : '撤回'} · {h.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * 声称自查 `/merchant/check/claim`
 */
export default function CheckClaimPage() {
  const { id, setId, product, business, check } = useMerchantProduct()
  const [keeps, setKeeps] = useState<ClaimKeepRecord[]>(() => listClaimKeeps())

  if (!product || !check) {
    return <ProductPicker value={id} onChange={setId} />
  }

  const { ruled, unruled } = splitClaimsByRule(check.evaluation.claims)
  const claimFixes = check.fixes.filter((f) => f.area === 'claim')
  const reloadKeeps = () => setKeeps(listClaimKeeps())

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">三项自查 · 一</span>
        <h1>声称自查</h1>
        <p className="lead">把包装上的宣传语逐条和标示值对一遍。每条都能展开条款，并给出 3 种替代表述。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <div className="row row--between" style={{ gap: 8 }}>
        <span className="tiny">
          {product.name} · {ruled.length} 条可核对声称
          {unruled.length ? ` · ${unruled.length} 条未收录规则` : ''}
        </span>
        <LevelCounts fixes={claimFixes} label="声称风险计数" />
      </div>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose={ruled.some((c) => c.current.status === 'not_meets') ? 'alert' : 'magnifier'} size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {check.evaluation.claims.length
              ? check.evaluation.summary.sentence
              : '还没有声称。可以在建档页把宣传语加进来。'}
          </div>
        </div>
      </Card>

      <Section title="逐条结论" sub="点击“这条判断的依据”看条款原文；下方是替代表述与保留留痕">
        {ruled.length ? (
          <div className="stack stack--lg">
            {ruled.map((c) => (
              <ClaimReviewCard key={`${product.id}-${c.claimText}`} ev={c} product={product} business={business} keeps={keeps} onChanged={reloadKeeps} />
            ))}
          </div>
        ) : !unruled.length ? (
          <Card>
            <EmptyState
              art="frame"
              title="未识别到声称"
              text="这件产品的档案里还没有宣传语。可以到建档页把包装上的声称加进来，再回来核对。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                    去加声称
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/merchant/check/label">
                    下一步：标签完整性
                  </Link>
                </>
              }
            />
          </Card>
        ) : null}
        {unruled.length ? (
          <Card className="card--flat">
            <p className="tiny" style={{ margin: 0 }}>
              包装上另有 {unruled.length} 条宣传语暂未收录到核对规则：{unruled.map((c) => c.claimText).join('、')}。这些说法只记录原文，不判对错，也不计入声称风险。
            </p>
          </Card>
        ) : null}
      </Section>

      <Section title="怎么改" sub="问题—依据—建议">
        {claimFixes.length ? (
          <div className="stack">
            {claimFixes.map((f) => (
              <FixCard key={f.id} item={f} />
            ))}
          </div>
        ) : (
          <Notice tone="moss">声称这一项没有待改项。</Notice>
        )}
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/merchant/label-studio">
          去标签文案工坊改写
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看全部修正清单
        </Link>
        <Link className="btn btn--ghost" to="/merchant/check/label">
          下一步：标签完整性
        </Link>
      </div>

      <Disclaimer kind="merchant" />
    </div>
  )
}
