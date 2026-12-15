import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, OUTCOME_CLASS, OUTCOME_LABEL, StateBadge } from './Icons'
import { SourceBadge, type SourceKind } from './ui'
import { NUTRIENT_UNIT, per100Nutrient, per100Text, basisText, fmtNum, rawNutrient, netContentOf, hasRuledClaim } from '../lib/engine'
import type { AllergenHit, Citation, ClaimEvaluation, IngredientNode, LayerResult, ProductData, ProductEvaluation } from '../lib/types'
import { RULE_STATUS_NOTE } from '../lib/engine'
import { claimById, claimsUpdatedAt, RULE_VERSION } from '../lib/seed'
import { makeLocalIngredientRoles, type IngredientRoleItem, type IngredientRolesResult } from '../lib/ingredientRoles'
import { readCachedIngredientRoles, requestIngredientRoles } from '../lib/ingredientRolesService'

/* ============ 条款引注 ============ */

export function ClauseCite({ cite }: { cite: Citation }) {
  const notYet = cite.status === 'published_not_effective'
  return (
    <div className="cite">
      <div className="row" style={{ gap: 8 }}>
        <span className="cite__code">
          {cite.standardCode} · {cite.clause}
          {cite.sub ? ` · ${cite.sub}` : ''}
        </span>
        {notYet ? <span className="tag tag--stone">{cite.effectiveFrom} 实施</span> : <span className="tag tag--moss">现行</span>}
      </div>
      {cite.text ? <p className="cite__text">{cite.text}</p> : null}
      <div className="cite__meta">
        <span>来源：{cite.source}</span>
        <span>复核于 {cite.verifiedAt}</span>
        <a href={cite.sourceUrl} target="_blank" rel="noreferrer noopener">
          官方检索渠道
        </a>
        {cite.localFile ? <span>本地存档：{cite.localFile.split('/').pop()}</span> : null}
      </div>
    </div>
  )
}

/* ============ 结论条 ============ */

function LayerBlock({
  title,
  layer,
  tone,
}: {
  title: string
  layer: LayerResult
  tone: 'current' | 'next'
}) {
  return (
    <div className="stack stack--sm">
      <div className="row" style={{ gap: 8 }}>
        <span className={`tag ${tone === 'current' ? 'tag--moss' : 'tag--stone'}`}>{title}</span>
        {tone === 'next' ? <span className="tiny">仅作改版预览，不用于判定今天的产品</span> : null}
      </div>
      {tone === 'next' ? (
        <p className="verdict__text" style={{ marginTop: 0 }}>
          {layer.sentence}
        </p>
      ) : null}
      {layer.citations.length ? (
        <div>
          {layer.citations.map((c, i) => (
            <ClauseCite key={`${c.standardCode}-${c.clause}-${i}`} cite={c} />
          ))}
        </div>
      ) : (
        <p className="tiny">这条表述不在已收录规则内，没有可引用的条款。</p>
      )}
    </div>
  )
}

export function VerdictBar({
  ev,
  defaultOpen = false,
  showNext = true,
}: {
  ev: ClaimEvaluation
  defaultOpen?: boolean
  showNext?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const status = ev.current.status
  const cls = OUTCOME_CLASS[status]
  const ruleStatus = ev.ruleId ? claimById.get(ev.ruleId)?.status : undefined

  return (
    <article className={`verdict verdict--${cls}`}>
      <div className="verdict__head">
        <span className="verdict__icon">
          <StateBadge outcome={status} size={34} />
        </span>
        <div className="verdict__main">
          <div className="verdict__top">
            <h3 className="verdict__claim">{ev.claimText}</h3>
            <span className="verdict__state">{OUTCOME_LABEL[status]}</span>
          </div>
          <p className="verdict__text">{ev.current.sentence}</p>
          {ev.valueText ? (
            <p className="verdict__value">
              标示值：<span className="num">{ev.valueText}</span>
              {ev.conversionText ? `（${ev.conversionText}）` : ''}
            </p>
          ) : null}
          {ev.current.missing?.length ? (
            <p className="verdict__value">缺少：{ev.current.missing.join('、')}</p>
          ) : null}
          <div className="verdict__actions">
            <button type="button" className="link-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? '收起依据' : '这条判断的依据'}
            </button>
            {ruleStatus === 'active' ? (
              <span className="tag tag--stone" title={`规则版本 ${RULE_VERSION} · 已按标准原文核对（${claimsUpdatedAt}）`}>
                规则已核对
              </span>
            ) : (
              <span className="tag tag--stone" title={RULE_STATUS_NOTE}>
                规则核对中
              </span>
            )}
            {showNext && ev.next.status !== ev.current.status ? (
              <span className="tag tag--ochre">新标结论不同</span>
            ) : null}
          </div>
          {open ? (
            <div className="stack" style={{ marginTop: 12 }}>
              <LayerBlock title="按现行标准（2011 版）" layer={ev.current} tone="current" />
              {showNext ? <LayerBlock title="按 GB 28050 / GB 7718—2025（2027-03-16 实施）" layer={ev.next} tone="next" /> : null}
              {ev.notes.length ? (
                <ul className="stack stack--sm" style={{ paddingLeft: 18, margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--ink-2)' }}>
                  {ev.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
              {ev.extraConditions.length ? (
                <p className="tiny">限制性条件：{ev.extraConditions.join('；')}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}

/* ============ 营养成分表 ============ */

export type NutritionMode = 'per100' | 'label' | 'pack'

export function NutritionTable({
  product,
  evaluation,
  mode = 'per100',
}: {
  product: ProductData
  evaluation: ProductEvaluation
  mode?: NutritionMode
}) {
  const per = per100Text(product)
  const netInfo = netContentOf(product)
  const net = netInfo?.value ?? null
  const netUnit = netInfo?.unit === 'ml' ? 'mL' : 'g'
  const rows: { key: string; label: string; sub?: boolean }[] = [
    { key: 'energy', label: '能量' },
    { key: 'protein', label: '蛋白质' },
    { key: 'fat', label: '脂肪' },
    { key: 'saturatedFat', label: '饱和脂肪', sub: true },
    { key: 'transFat', label: '反式脂肪', sub: true },
    { key: 'carb', label: '碳水化合物' },
    { key: 'sugar', label: '糖', sub: true },
    { key: 'fiber', label: '膳食纤维' },
    { key: 'sodium', label: '钠' },
    { key: 'cholesterol', label: '胆固醇' },
  ]

  const nrvOf = (key: string) => evaluation.nrv.find((n) => n.key === key)

  const head =
    mode === 'per100' ? `每 ${per}` : mode === 'label' ? basisText(product) : net ? `整包（${net} ${netUnit}）` : '整包'

  const valueFor = (key: string): number | null => {
    if (mode === 'label') return rawNutrient(product, key)
    const base = per100Nutrient(product, key)
    if (mode === 'per100') return base
    if (base === null || !net) return null
    return (base * net) / 100
  }

  return (
    <div>
      <div className="ntable-wrap">
        <table className="ntable">
          <caption className="sr-only">营养成分表，基准为{head}</caption>
          <thead>
            <tr>
              <th scope="col">项目</th>
              <th scope="col" className="num">
                {head}
              </th>
              <th scope="col" className="num">
                NRV%
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const v = valueFor(r.key)
              const n = nrvOf(r.key)
              const digits = r.key === 'sodium' || r.key === 'cholesterol' || r.key === 'energy' ? 0 : 1
              return (
                <tr key={r.key} className={r.sub ? 'sub' : undefined}>
                  <td>{r.label}</td>
                  <td className="num">
                    {v === null ? (
                      <span className="missing">{mode === 'pack' && !net ? '缺净含量' : '未标示'}</span>
                    ) : (
                      <>
                        {fmtNum(v, digits)} {NUTRIENT_UNIT[r.key]}
                      </>
                    )}
                  </td>
                  <td className="num">{mode === 'per100' && n && n.percent !== null ? `${n.percent}%` : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="ntable__note">
        原始标示基准为{basisText(product)}。未标示项显示“未标示”，不补 0。NRV% 按 GB 28050 附录 A 以每 {per} 计算。
      </p>
    </div>
  )
}

/* ============ 配料流 ============ */

function normRoleName(value: string): string {
  return value
    .replace(/[\s\u3000]/g, '')
    .replace(/[（(].*?[)）]/g, '')
    .toLowerCase()
}

function findIngredientRole(items: IngredientRoleItem[], node: IngredientNode | null): IngredientRoleItem | null {
  if (!node) return null
  const a = normRoleName(node.name)
  const b = normRoleName(node.raw)
  return (
    items.find((it) => {
      const rawName = it.name.replace(/\s+/g, '')
      if (rawName.includes(node.name) || node.name.includes(rawName)) return true
      const c = normRoleName(it.name)
      if (!c) return false
      return c === a || c === b || (a.length > 1 && (a.includes(c) || c.includes(a))) || (b.length > 1 && b.includes(c))
    }) ?? null
  )
}

export function IngredientFlow({
  nodes,
  onSelect,
  product,
}: {
  nodes: IngredientNode[]
  onSelect?: (node: IngredientNode) => void
  product?: ProductData
}) {
  const [active, setActive] = useState<IngredientNode | null>(null)
  const [roles, setRoles] = useState<IngredientRolesResult | null>(() => (product ? readCachedIngredientRoles(product) : null))
  const [rolesBusy, setRolesBusy] = useState(false)
  const [rolesTried, setRolesTried] = useState(false)
  const rolesBusyRef = useRef(false)
  const localRoles = useMemo(() => (product ? makeLocalIngredientRoles(product, nodes) : null), [product, nodes])
  const productKey = product
    ? `${product.id}:${product.ingredientsText}:${product.nutrition.sugar ?? ''}:${product.claims.map((c) => c.text).join('|')}`
    : ''

  useEffect(() => {
    setRoles(product ? readCachedIngredientRoles(product) : null)
    setRolesBusy(false)
    setRolesTried(false)
    rolesBusyRef.current = false
    setActive(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productKey])

  if (!nodes.length) {
    return <p className="muted">未提供配料表。</p>
  }

  const shown = roles ?? localRoles
  const isAi = roles?.source === 'ai'
  const activeRole = active
    ? findIngredientRole(shown?.items ?? [], active) ?? (localRoles ? findIngredientRole(localRoles.items, active) : null)
    : null

  const ensureRoles = async () => {
    if (!product || rolesBusyRef.current || roles?.source === 'ai') return
    rolesBusyRef.current = true
    setRolesTried(true)
    setRolesBusy(true)
    try {
      const next = await requestIngredientRoles(product)
      if (next) setRoles(next)
    } finally {
      rolesBusyRef.current = false
      setRolesBusy(false)
    }
  }

  const pick = (n: IngredientNode) => {
    setActive(n)
    onSelect?.(n)
    if (product && roles?.source !== 'ai' && !rolesTried && !rolesBusyRef.current) void ensureRoles()
  }

  return (
    <div className="stack stack--sm">
      {product && shown ? (
        <div className="ing-roles">
          <div className="ing-roles__head">
            <div className="stack" style={{ gap: 4, minWidth: 0 }}>
              <span className="tiny">这件商品与配料作用</span>
              <p className="ing-roles__overview">{shown.overview}</p>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', flex: 'none' }}>
              <span className={`tag ${isAi ? 'tag--moss' : 'tag--plain'}`}>
                {isAi ? '小据 AI 解读' : rolesBusy ? '小据解读中…' : '本机词库'}
              </span>
              {!isAi ? (
                <button type="button" className="link-btn" onClick={() => void ensureRoles()} disabled={rolesBusy}>
                  {rolesBusy ? '生成中…' : 'AI 详细解读'}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      <div className="ingflow">
        {nodes.map((n, i) => {
          /* 未单独收录的词条保持普通原色，不套用致敏/需核对的高亮颜色 */
          const isUnknown = n.kind === 'unknown'
          const isAllergen = !isUnknown && n.allergenHits.some((h) => h.confidence === 'high')
          const needsCheck = !isUnknown && !isAllergen && n.allergenHits.some((h) => h.confidence === 'check')
          return (
            <button
              key={`${n.raw}-${i}`}
              type="button"
              className={`ing${isAllergen ? ' ing--allergen' : ''}${needsCheck ? ' ing--check' : ''}`}
              onClick={() => pick(n)}
              aria-expanded={active?.raw === n.raw}
            >
              {n.raw}
              {n.additive ? (
                <span className="ing__fn">{n.additive.functions.join(' / ')}</span>
              ) : n.ingredient?.category === '食品添加剂' ? (
                <span className="ing__fn">{n.ingredient.summary.replace(/[。.]$/, '')}</span>
              ) : null}
            </button>
          )
        })}
      </div>
      {active ? (
        <div className="card card--flat" style={{ padding: 12 }}>
          <div className="row row--between">
            <strong>{active.raw}</strong>
            <button type="button" className="link-btn" onClick={() => setActive(null)}>
              收起
            </button>
          </div>
          {activeRole ? (
            <div className="ing-roles__item">
              <p className="tiny">
                <b>是什么：</b>
                {activeRole.what}
              </p>
              <p className="tiny">
                <b>在这件商品里：</b>
                {activeRole.role}
              </p>
            </div>
          ) : null}
          {!activeRole && active.ingredient ? <p className="tiny" style={{ marginTop: 4 }}>{active.ingredient.summary}</p> : null}
          {!activeRole && active.additive ? (
            <p className="tiny" style={{ marginTop: 4 }}>
              {active.group ? `${active.group} · ` : '食品添加剂 · '}功能类别：{active.additive.functions.join('、')} · CNS {active.additive.cns}
              {active.additive.nameEn ? ` · ${active.additive.nameEn}` : ''}
            </p>
          ) : null}
          {!activeRole && !active.ingredient && !active.additive ? (
            <p className="tiny" style={{ marginTop: 4 }}>
              这个词条暂未单独整理说明，可结合包装配料原文理解；需要核对标准时，也可以到成分词典或添加剂查询继续查。
            </p>
          ) : null}
          {active.allergenHits.length ? (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }} className="tiny">
              {active.allergenHits.map((h) => (
                <li key={`${h.classId}-${h.term}`}>
                  配料表中出现“{h.term}”，属于{h.className}
                  {h.confidence === 'check' ? `（${h.note ?? '需核对来源'}）` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <p className="tiny">
        {product
          ? '点任意成分，看它是什么、在这件商品里起什么作用；加粗下划线为致敏物质，虚线框为需核对来源，只解释词义与作用，不作评价。'
          : '加粗下划线为致敏物质；虚线框为需核对来源。点词条可看解释，只解释词义，不作评价。'}
      </p>
    </div>
  )
}

/* ============ 致敏提示 ============ */

export function AllergenCard({ hits }: { hits: AllergenHit[] }) {
  if (!hits.length) {
    return (
      <div className="card card--flat" style={{ padding: 14 }}>
        <p className="muted">配料表文本中未匹配到八类致敏物质。</p>
        <p className="tiny">只在配料表文本内匹配，不从商品名推断；未标注不等于不含。</p>
      </div>
    )
  }
  return (
    <ul className="stack stack--sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {hits.map((h) => (
        <li key={`${h.classId}-${h.term}`} className="card card--flat" style={{ padding: 12 }}>
          <div className="row row--between">
            <strong>{h.className}</strong>
            <span className={`tag ${h.confidence === 'high' ? 'tag--ochre' : 'tag--stone'}`}>
              {h.confidence === 'high' ? '配料表中出现' : '需核对来源'}
            </span>
          </div>
          <p className="tiny" style={{ marginTop: 4 }}>
            命中原文：“{h.term}”{h.note ? ` · ${h.note}` : ''}
          </p>
        </li>
      ))}
    </ul>
  )
}

/* ============ 档案卡 ============ */

export function ArchiveCard({
  product,
  no,
  to,
  claimCount,
  summary,
  showMedia = false,
}: {
  product: ProductData
  no?: string
  to: string
  claimCount?: number
  summary?: string
  showMedia?: boolean
}) {
  const source: SourceKind = product.source === 'demo' ? 'demo' : product.source === 'provided' ? 'provided' : product.source === 'merchant' ? 'merchant' : product.source === 'off' ? 'off' : product.source === 'crowd' ? 'crowd' : 'photo'
  const front = product.images?.front
  const thumb = showMedia && front ? (front.startsWith('/') ? front : `/archive/${front}`) : null
  return (
    <Link to={to} className={`archive${thumb ? ' archive--media' : ''}`}>
      {thumb ? (
        <span className="archive__thumb">
          <img src={thumb} alt={`${product.name} 商品图`} loading="lazy" />
        </span>
      ) : null}
      {no ? <span className="archive__no">{no}</span> : null}
      <span className="archive__body">
        <span className="archive__title">
          {product.name}
          <SourceBadge kind={source} />
        </span>
        <span className="archive__meta">
          {product.spec ? `${product.spec} · ` : ''}
          {product.category ? `${product.category} · ` : ''}
          {typeof claimCount === 'number' ? (claimCount > 0 ? `${claimCount} 条声称` : '未标示含量声称') : '未标示含量声称'}
          {summary && (claimCount === undefined || claimCount > 0) ? ` · ${summary}` : ''}
        </span>
        {showMedia && product.ingredientsText ? (
          <span className="archive__ing">
            配料：{product.ingredientsText.slice(0, 64)}
            {product.ingredientsText.length > 64 ? '…' : ''}
          </span>
        ) : null}
      </span>
      <span className="archive__arrow" aria-hidden="true">
        <Icon name="chevron-right" size={18} />
      </span>
    </Link>
  )
}

/* ============ 结论摘要 ============ */

export function SummaryCard({ evaluation }: { evaluation: ProductEvaluation }) {
  const status = evaluation.summary.status
  const cls = OUTCOME_CLASS[status]
  const noClaims = !hasRuledClaim(evaluation.claims)
  const stateLabel = noClaims ? '配料与营养逐条解读' : OUTCOME_LABEL[status]
  return (
    <div className={`verdict verdict--${cls}`} style={{ padding: '18px 18px 18px 22px' }}>
      <div className="verdict__head">
        <span className="verdict__icon">
          <StateBadge outcome={status} size={40} label={stateLabel} />
        </span>
        <div className="verdict__main">
          <h2 className="summary__title">{evaluation.product.name}</h2>
          <div className="summary__state-row">
            <span className="verdict__state">{stateLabel}</span>
            {evaluation.product.source === 'demo' ? <span className="tag tag--stone">合成示例 · 非真实商品</span> : null}
          </div>
          <p className="verdict__text">{evaluation.summary.sentence}</p>
          {evaluation.claims.length ? (
            <p className="tiny summary__scope">
              判定口径：依据标签标示值与公开标准条件逐条比对；「不满足」表示这句声称与所填标示值不一致，供标签对照参考。
            </p>
          ) : null}
          <JudgeMeta evaluation={evaluation} className="summary__meta" />
        </div>
      </div>
    </div>
  )
}

/** 判定留痕：三个字段各自成段，换行只发生在段与段之间，不会把“数据来源”拆开 */
export function JudgeMeta({ evaluation, className }: { evaluation: ProductEvaluation; className?: string }) {
  return (
    <p className={className ? `tiny meta-segs ${className}` : 'tiny meta-segs'}>
      <span>判定基准日 {evaluation.judgeDate}</span>
      <span>规则版本 {evaluation.ruleVersion}</span>
      <span>数据来源 {evaluation.dataSource}</span>
    </p>
  )
}

/* ============ 数值对照（用于营养画像，不给评分） ============ */

export function NutrientMeter({
  label,
  value,
  unit,
  percent,
  median,
}: {
  label: string
  value: number | null
  unit: string
  percent: number | null
  median?: number | null
}) {
  return (
    <div className="meter">
      <span className="meter__label">{label}</span>
      <div className="bar" role="img" aria-label={`${label} 占营养素参考值 ${percent ?? '未计算'}%`}>
        <div className="bar__fill" style={{ width: `${Math.min(100, percent ?? 0)}%` }} />
        {median !== null && median !== undefined ? (
          <span className="bar__mark" style={{ left: `${Math.min(100, median)}%` }} title="同类中位数" />
        ) : null}
      </div>
      <span className="meter__value">
        {value === null ? '未标示' : `${fmtNum(value)} ${unit}`}
        {percent !== null ? ` · ${percent}%` : ''}
      </span>
    </div>
  )
}
