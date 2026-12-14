import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Icon, OUTCOME_LABEL } from '../components/Icons'
import { Mascot, type MascotPose } from '../components/Mascot'
import { EmptyState, ErrorState } from '../components/States'
import { AllergenCard, IngredientFlow, JudgeMeta, NutritionTable, SummaryCard, VerdictBar, type NutritionMode } from '../components/domain'
import { Card, Disclaimer, Notice, Section, Segmented, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { evaluateProduct, basisText, per100Text, netContentOf } from '../lib/engine'
import { decodePayload } from '../lib/payload'
import { allProductById, hasDraftRules, RULE_VERSION } from '../lib/seed'
import { getHistory, listFavorites, toggleFavorite, getProduct, productToData, getBusiness } from '../lib/models'
import type { ProductData } from '../lib/types'

function resolveProduct(id?: string, d?: string): { product?: ProductData; faq?: { q: string; a: string }[]; hashOk?: boolean; error?: 'broken' | 'version' | 'alias' | 'missing' } {
  if (d) {
    const dec = decodePayload(d)
    if (!dec.ok || !dec.product) return { error: dec.reason === 'version' ? 'version' : dec.reason === 'alias-missing' ? 'alias' : 'broken' }
    return { product: dec.product, faq: dec.faq, hashOk: dec.hashOk }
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

const MASCOT_BY_STATUS: Record<string, { pose: MascotPose; line: string }> = {
  meets: { pose: 'wave', line: '按标签标示值，这几条都能对上条件。' },
  not_meets: { pose: 'alert', line: '有一条和标签信息对不上，我把条款和数值都摆出来了。' },
  insufficient_evidence: { pose: 'question', line: '缺几项信息，我没法判断。缺什么我都写清楚了。' },
  needs_check: { pose: 'think', line: '数值够了，但还有附加条件要核对。' },
  not_applicable: { pose: 'stand', line: '这件商品没有可以核验的声称。' },
}

const SOURCE_LABEL: Record<ProductData['source'], { kind: 'demo' | 'provided' | 'photo' | 'merchant' | 'off' | 'crowd'; label: string }> = {
  demo: { kind: 'demo', label: '示例数据' },
  provided: { kind: 'provided', label: '用户提供档案' },
  photo: { kind: 'photo', label: '本次核验' },
  merchant: { kind: 'merchant', label: '扫码载荷' },
  off: { kind: 'off', label: 'Open Food Facts' },
  crowd: { kind: 'crowd', label: '众包上传' },
  scan: { kind: 'merchant', label: '扫码载荷' },
}

/**
 * 核验结果 `/result/:id` 与 `/result?d=`（15 §3.5）
 * 结论条逐条可展开条款；配料流可点；营养表可切基准；未标示不补 0。
 */
export default function ResultPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const d = params.get('d') ?? undefined
  const [mode, setMode] = useState<NutritionMode>('per100')
  const [favTick, setFavTick] = useState(0)

  const resolved = useMemo(() => resolveProduct(id, d), [id, d])
  const product = resolved.product
  const evaluation = useMemo(() => (product ? evaluateProduct(product) : null), [product])

  if (!product || !evaluation) {
    const broken = resolved.error === 'broken' || resolved.error === 'version'
    return (
      <Card>
        <ErrorState
          title={broken ? COPY.qrDamaged : resolved.error === 'alias' ? COPY.qrNoData : '没有找到这件商品的核验记录'}
          text={broken ? '可能是截图或转发过程中被改动。可以手动录入标签信息继续核验。' : resolved.error === 'alias' ? undefined : '记录只保存在这台设备上，换了浏览器就看不到。'}
          actions={
            <>
              <Link className="btn btn--primary btn--sm" to="/scan/review">
                手动录入
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/scan">
                重新拍
              </Link>
            </>
          }
          detail={`解析结果：${resolved.error ?? 'missing'}${resolved.hashOk === false ? '（载荷哈希不匹配）' : ''}`}
        />
      </Card>
    )
  }

  const source = SOURCE_LABEL[product.source] ?? SOURCE_LABEL.photo
  const mascot = MASCOT_BY_STATUS[evaluation.summary.status] ?? MASCOT_BY_STATUS.not_applicable
  const favorites = listFavorites()
  const isFav = favorites.includes(product.id)
  const netOk = Boolean(netContentOf(product))
  const inCompare = allProductById.has(product.id)
  const askQuery = product.claims[0]?.text?.trim() ?? ''

  return (
    <div className="stack stack--lg page-report">
      {product.source === 'demo' ? (
        <Notice tone="sand">
          {COPY.demoNote} <SourceBadge kind="demo" />
        </Notice>
      ) : null}
      {product.source === 'provided' ? (
        <Notice tone="sand">
          用户提供的商品图与标签图按图转录，未做检测、待复核；结论只比对标签标示值与标准文本。 <SourceBadge kind="provided" />
        </Notice>
      ) : null}
      {product.source === 'merchant' ? (
        <Notice tone="ochre">
          {COPY.publicDisclaimer} {COPY.merchantSelf} {COPY.packFirst}。
        </Notice>
      ) : null}
      {product.source !== 'demo' && product.source !== 'merchant' ? <Notice tone="sand">{COPY.userDisclaimer}</Notice> : null}
      {resolved.hashOk === false ? (
        <Notice tone="ochre">
          {COPY.qrDamaged}。结论仅供参考。
        </Notice>
      ) : null}

      <SummaryCard evaluation={evaluation} />

      <div className="row" style={{ gap: 8 }}>
        <SourceBadge kind={source.kind} label={source.label} />
        {hasDraftRules ? (
          <span className="tag tag--stone">规则待核验，仅供参考</span>
        ) : (
          <span className="tag tag--stone" title={`规则版本 ${RULE_VERSION} · 已按标准原文逐条核对`}>
            规则已核对
          </span>
        )}
      </div>
      {product.category || product.spec ? (
        <p className="tiny" style={{ marginTop: -4 }}>
          {[product.category, product.spec].filter(Boolean).join(' · ')}
        </p>
      ) : null}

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

      <Section title="逐条结论" sub={`${evaluation.claims.length} 条声称 · 每条都能展开依据`}>
        {evaluation.claims.length ? (
          <div className="stack">
            {evaluation.claims.map((c) => (
              <VerdictBar key={c.claimText} ev={c} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="card"
              title={COPY.noClaims}
              text="包装正面没有可以核对的含量声称。可以直接看下面的营养成分表和配料表。"
              actions={
                <>
                  <a className="btn btn--primary btn--sm" href="#nutrition">
                    看营养解读
                  </a>
                  <a className="btn btn--ghost btn--sm" href="#ingredients">
                    看配料表
                  </a>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="配料表" sub="点词条看解释；只解释词义，不作评价" id="ingredients">
        <Card className="stack">
          <IngredientFlow nodes={evaluation.ingredients} />
        </Card>
      </Section>

      <Section title="致敏物质" sub="只在配料表文本内匹配，不从商品名推断">
        <AllergenCard hits={evaluation.allergens} />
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
          <NutritionTable product={product} evaluation={evaluation} mode={mode} />
          {evaluation.energyCheck?.tip ? <p className="change">{evaluation.energyCheck.tip}</p> : null}
        </Card>
      </Section>

      {evaluation.tips.length ? (
        <Section title="提示" sub="只提示，不作判定">
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {evaluation.tips.map((t) => (
              <li key={t} className="muted">
                {t}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {resolved.faq?.length ? (
        <Section title="商家预设问答" sub="商家自行填写，平台未核验">
          <div className="stack stack--sm">
            {resolved.faq.map((f) => (
              <Card key={f.q} className="card--flat stack stack--sm">
                <strong>{f.q}</strong>
                <p className="muted">{f.a}</p>
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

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
            <Link className="btn btn--soft" to={`/products/${product.id}`}>
              <Icon name="book" size={18} />
              看档案
            </Link>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => {
                toggleFavorite(product.id)
                setFavTick((t) => t + 1)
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
            <Link className="btn btn--ghost" to="/scan">
              换一件
            </Link>
          </div>
        </div>
      </Section>

      <Card className="stack stack--sm">
        <JudgeMeta evaluation={evaluation} />
        <Disclaimer kind="user" />
        {product.source === 'merchant' ? (
          <p className="tiny">
            生成日期：{product.generatedAt ?? '未知'}。{COPY.packFirst}。
          </p>
        ) : null}
      </Card>

      <p className="sr-only" aria-live="polite">
        核验完成：{OUTCOME_LABEL[evaluation.summary.status]}。{evaluation.summary.sentence}
      </p>
    </div>
  )
}
