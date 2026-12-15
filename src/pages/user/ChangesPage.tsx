import '../../styles/u3.css'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, OUTCOME_LABEL, StateBadge, type Outcome } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { evaluateProduct, parseIngredients, splitClaimsByRule } from '../../lib/engine'
import { diffProducts, getBusiness, listHistory, listVersions, productToData } from '../../lib/models'
import { storageAvailable } from '../../lib/store'
import { hasDraftRules } from '../../lib/seed'
import type { ProductData } from '../../lib/types'

/**
 * 标签变更 `/changes`（09 §2.20）
 * 选商品 → 版本时间线 → 两次记录的字段差异（配料增删、营养变化、声称增删）→ 结论影响。
 * 只有同一件商品在这台设备上有两次以上记录时才出现差异；没有两次记录时给空态。
 */

interface VersionItem {
  key: string
  at: string
  product: ProductData
  to?: string
}

interface Group {
  id: string
  name: string
  versions: VersionItem[]
}

type SourceKey = 'history' | 'merchant'

const NUTRIENT_FIELD: Record<string, { label: string; unit: string }> = {
  energyKcal: { label: '能量', unit: 'kcal' },
  protein: { label: '蛋白质', unit: 'g' },
  fat: { label: '脂肪', unit: 'g' },
  saturatedFat: { label: '饱和脂肪', unit: 'g' },
  transFat: { label: '反式脂肪', unit: 'g' },
  carb: { label: '碳水化合物', unit: 'g' },
  sugar: { label: '糖', unit: 'g' },
  fiber: { label: '膳食纤维', unit: 'g' },
  sodium: { label: '钠', unit: 'mg' },
  cholesterol: { label: '胆固醇', unit: 'mg' },
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function fmtAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '时间未知'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function byAtDesc(a: VersionItem, b: VersionItem): number {
  if (a.at === b.at) return 0
  return a.at < b.at ? 1 : -1
}

function buildGroups(source: SourceKey): Group[] {
  const map = new Map<string, Group>()
  if (source === 'history') {
    for (const r of listHistory()) {
      const name = r.name.trim() || '未命名商品'
      const g = map.get(name) ?? { id: name, name, versions: [] }
      g.versions.push({ key: r.id, at: r.at, product: r.product, to: `/result/${r.id}` })
      map.set(name, g)
    }
  } else {
    const biz = getBusiness()
    for (const v of listVersions()) {
      const snap = v.snapshot
      const id = `m:${v.productId}`
      const g = map.get(id) ?? { id, name: snap.name?.trim() || '未命名产品', versions: [] }
      g.versions.push({ key: v.id, at: v.at, product: productToData(snap, biz) })
      map.set(id, g)
    }
  }
  return [...map.values()]
    .map((g) => ({ ...g, versions: [...g.versions].sort(byAtDesc) }))
    .filter((g) => g.versions.length >= 2)
    .sort((a, b) => byAtDesc(a.versions[0], b.versions[0]))
}

function fieldLabel(field: string): string {
  return NUTRIENT_FIELD[field]?.label ?? field
}

function fieldUnit(field: string): string {
  return NUTRIENT_FIELD[field]?.unit ?? ''
}

function showValue(field: string, raw: string): string {
  const unit = fieldUnit(field)
  if (!unit || raw === '未标示') return raw
  return `${raw} ${unit}`
}

export default function ChangesPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [source, setSource] = useState<SourceKey>('history')
  const [groupId, setGroupId] = useState('')
  const [oldKey, setOldKey] = useState('')
  const [newKey, setNewKey] = useState('')

  const groups = useMemo(() => (storageOk ? buildGroups(source) : []), [source, storageOk])

  useEffect(() => {
    const g = groups.find((x) => x.id === groupId) ?? groups[0]
    if (!g) {
      if (groupId) setGroupId('')
      if (oldKey) setOldKey('')
      if (newKey) setNewKey('')
      return
    }
    if (g.id !== groupId) setGroupId(g.id)
    if (!g.versions.some((v) => v.key === newKey)) setNewKey(g.versions[0].key)
    if (!g.versions.some((v) => v.key === oldKey) || oldKey === newKey) setOldKey(g.versions[1].key)
  }, [groups, groupId, oldKey, newKey])

  const group = groups.find((g) => g.id === groupId)
  const oldV = group?.versions.find((v) => v.key === oldKey)
  const newV = group?.versions.find((v) => v.key === newKey)
  const ready = Boolean(oldV && newV && oldV.key !== newV.key)

  const fields = useMemo(() => (oldV && newV && ready ? diffProducts(oldV.product, newV.product) : []), [oldV, newV, ready])

  const deltas = useMemo(() => {
    if (!oldV || !newV || !ready) return { ingAdded: [] as string[], ingRemoved: [] as string[], claimAdded: [] as string[], claimRemoved: [] as string[] }
    const a = parseIngredients(oldV.product.ingredientsText).map((n) => n.name)
    const b = parseIngredients(newV.product.ingredientsText).map((n) => n.name)
    const ca = oldV.product.claims.map((c) => c.text)
    const cb = newV.product.claims.map((c) => c.text)
    return {
      ingAdded: [...new Set(b.filter((x) => !a.includes(x)))],
      ingRemoved: [...new Set(a.filter((x) => !b.includes(x)))],
      claimAdded: [...new Set(cb.filter((x) => !ca.includes(x)))],
      claimRemoved: [...new Set(ca.filter((x) => !cb.includes(x)))],
    }
  }, [oldV, newV, ready])

  const impact = useMemo(() => {
    if (!oldV || !newV || !ready) return null
    const ea = evaluateProduct(oldV.product)
    const eb = evaluateProduct(newV.product)
    const oldMap = new Map(splitClaimsByRule(ea.claims).ruled.map((c) => [c.claimText, c.current.status]))
    const newMap = new Map(splitClaimsByRule(eb.claims).ruled.map((c) => [c.claimText, c.current.status]))
    const rows: { text: string; from: Outcome | null; to: Outcome | null }[] = []
    for (const [text, to] of newMap) rows.push({ text, from: oldMap.get(text) ?? null, to })
    for (const [text, from] of oldMap) if (!newMap.has(text)) rows.push({ text, from, to: null })
    return { rows, fromSummary: ea.summary.status, toSummary: eb.summary.status }
  }, [oldV, newV, ready])

  const nutrientFields = fields.filter((f) => f.field in NUTRIENT_FIELD)
  const otherFields = fields.filter((f) => !(f.field in NUTRIENT_FIELD))
  const nothingChanged = ready && fields.length === 0 && !deltas.ingAdded.length && !deltas.ingRemoved.length && !deltas.claimAdded.length && !deltas.claimRemoved.length

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="标签变更" title="两次核验差在哪" lead="同一件商品两次核验的字段差异，逐条摆出来。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，读不到核验记录与商家端版本。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="标签变更" title="两次核验差在哪" lead="同一件商品两次记录的字段差异逐条摆出来：配料增删、营养变化、声称增删，以及结论有没有跟着变。" />

      <Notice tone="sand">{COPY.localOnly}</Notice>

      <Card className="card--sunken">
        <MascotNote pose="think" text="差异只说明标签变了，不说明哪一版更好。结论要回到各自的核验记录里看。" />
      </Card>

      <Section title="对比来源" sub="两处数据都来自你的个人记录">
        <Segmented
          value={source}
          options={[
            { value: 'history', label: '我的核验记录' },
            { value: 'merchant', label: '商家端版本' },
          ]}
          onChange={setSource}
          ariaLabel="选择对比来源"
        />
      </Section>

      {groups.length ? (
        <>
          <Section title="选择商品" sub={`共 ${groups.length} 件商品有两次以上记录`}>
            <Card className="stack">
              <Field label="商品" htmlFor="ch-group" hint="默认选最近核验过的那件">
                <select id="ch-group" className="select" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}（{g.versions.length} 次记录）
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid--2">
                <Field label="较早的一次" htmlFor="ch-old">
                  <select id="ch-old" className="select" value={oldKey} onChange={(e) => setOldKey(e.target.value)}>
                    {group?.versions.map((v) => (
                      <option key={v.key} value={v.key}>
                        {fmtAt(v.at)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="较新的一次" htmlFor="ch-new">
                  <select id="ch-new" className="select" value={newKey} onChange={(e) => setNewKey(e.target.value)}>
                    {group?.versions.map((v) => (
                      <option key={v.key} value={v.key}>
                        {fmtAt(v.at)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {!ready ? <p className="field__hint">选两次不同的记录才能对比。</p> : null}
            </Card>
          </Section>

          {group ? (
            <Section title="版本时间线" sub="最新的在最上面">
              <div className="timeline">
                {group.versions.map((v) => (
                  <div className="timeline__item" key={v.key}>
                    <div className="row row--between">
                      <span className="tiny num">{fmtAt(v.at)}</span>
                      <span className="row" style={{ gap: 6 }}>
                        {v.key === oldKey ? <span className="tag tag--stone">较早</span> : null}
                        {v.key === newKey ? <span className="tag tag--moss">较新</span> : null}
                      </span>
                    </div>
                    <p className="tiny" style={{ marginTop: 4 }}>
                      {v.product.claims.length} 条声称 · {v.product.spec ? `规格 ${v.product.spec}` : '规格未标示'} ·{' '}
                      {v.product.ingredientsText ? '有配料表' : '无配料表'}
                    </p>
                    {v.to ? (
                      <Link className="link-btn" to={v.to}>
                        看这次的结论
                      </Link>
                    ) : (
                      <span className="tiny">商家端版本快照</span>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          ) : null}

          <Section title="差异" sub={ready ? `${fields.length} 个字段不同` : '先选两次记录'}>
            {nothingChanged ? (
              <Card>
                <EmptyState art="card" title="这两次之间没有字段差异" text="名称、规格、配料表、声称与营养成分完全一致，可以换两次记录再看。" />
              </Card>
            ) : (
              <div className="stack">
                {otherFields.length ? (
                  <Card className="stack stack--sm">
                    <h3 className="card__title">基本信息与配料</h3>
                    <div className="u3-diff">
                      {otherFields.map((f) => (
                        <div className="u3-diff__row u3-diff__row--changed" key={f.field}>
                          <span className="u3-diff__field">{fieldLabel(f.field)}</span>
                          <div className="u3-diff__pair">
                            <span className="u3-diff__before">{f.before}</span>
                            <Icon name="arrow-right" size={16} />
                            <span className="u3-diff__after">{f.after}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {deltas.ingAdded.length || deltas.ingRemoved.length ? (
                  <Card className="stack stack--sm">
                    <h3 className="card__title">配料增删</h3>
                    {deltas.ingAdded.length ? (
                      <div className="stack stack--sm">
                        <span className="tiny">较新一次新增</span>
                        <div className="chiprow">
                          {deltas.ingAdded.map((n) => (
                            <span className="tag tag--ochre" key={`add-${n}`}>
                              + {n}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {deltas.ingRemoved.length ? (
                      <div className="stack stack--sm">
                        <span className="tiny">较新一次不再出现</span>
                        <div className="chiprow">
                          {deltas.ingRemoved.map((n) => (
                            <span className="tag tag--stone" key={`rm-${n}`}>
                              − {n}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <p className="tiny">按配料表原文逐词比对；顺序变化不算增删。</p>
                  </Card>
                ) : null}

                {deltas.claimAdded.length || deltas.claimRemoved.length ? (
                  <Card className="stack stack--sm">
                    <h3 className="card__title">声称增删</h3>
                    {deltas.claimAdded.length ? (
                      <div className="chiprow">
                        {deltas.claimAdded.map((t) => (
                          <span className="tag tag--ochre" key={`cadd-${t}`}>
                            + {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {deltas.claimRemoved.length ? (
                      <div className="chiprow">
                        {deltas.claimRemoved.map((t) => (
                          <span className="tag tag--stone" key={`crm-${t}`}>
                            − {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </Card>
                ) : null}

                {nutrientFields.length ? (
                  <Card className="stack stack--sm">
                    <h3 className="card__title">营养成分变化</h3>
                    <p className="tiny">数值按两次记录各自填写的标示值原样对比，未标示不补 0。</p>
                    <div className="u3-diff">
                      {nutrientFields.map((f) => (
                        <div className="u3-diff__row u3-diff__row--changed" key={f.field}>
                          <span className="u3-diff__field">{fieldLabel(f.field)}</span>
                          <div className="u3-diff__pair">
                            <span className="u3-diff__before num">{showValue(f.field, f.before)}</span>
                            <Icon name="arrow-right" size={16} />
                            <span className="u3-diff__after num">{showValue(f.field, f.after)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}
              </div>
            )}
          </Section>

          {impact && ready ? (
            <Section title="影响提示" sub="用同一套规则分别判定两次记录，只看结论有没有变">
              <div className="stack stack--sm">
                <Card className="stack stack--sm">
                  <div className="row row--between">
                    <span className="tiny">整体结论</span>
                    <span className="row" style={{ gap: 6 }}>
                      <StateBadge outcome={impact.fromSummary} size={24} />
                      <Icon name="arrow-right" size={16} />
                      <StateBadge outcome={impact.toSummary} size={24} />
                      <span className="tag tag--plain">
                        {impact.toSummary === 'not_applicable' ? '配料与营养逐条解读' : OUTCOME_LABEL[impact.toSummary]}
                      </span>
                    </span>
                  </div>
                  <p className="tiny">{hasDraftRules ? '规则核对中。' : '规则已按标准原文核对。'}结论以各自结果页为准。</p>
                </Card>

                {impact.rows.length ? (
                  impact.rows.map((row) => (
                    <div className="u3-impact" key={row.text}>
                      <StateBadge outcome={row.to ?? 'not_applicable'} size={28} />
                      <div className="u3-impact__main stack stack--sm">
                        <strong className="u3-wrap-text">{row.text}</strong>
                        <p className="tiny">
                          {row.from === null ? '较新一次新增的声称' : row.to === null ? '较新一次不再出现的声称' : row.from === row.to ? '结论未变' : '结论有变化'}
                          {row.from && row.to && row.from !== row.to ? `：${OUTCOME_LABEL[row.from]} → ${OUTCOME_LABEL[row.to]}` : ''}
                        </p>
                        {newV?.to ? (
                          <Link className="link-btn" to={newV.to}>
                            跳到较新一次的结论
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <Card>
                    <EmptyState art="board" title="两次都没有可核对声称" text="没有已收录规则的声称时，结果页会按配料表与营养成分表生成逐条解读，差异只看上面的字段。" />
                  </Card>
                )}
              </div>
            </Section>
          ) : null}
        </>
      ) : (
        <Card>
          <EmptyState
            art="board"
            title="还没有可对比的历史版本"
            text={
              source === 'history'
                ? '同一件商品核验两次以上，这里才会出现差异。重新核验时沿用同一个商品名即可。'
                : '商家端同一件产品保存两个以上版本后，这里才会出现差异。'
            }
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/scan">
                  去核验一次
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/history">
                  看核验历史
                </Link>
              </>
            }
          />
        </Card>
      )}

      <p className="tiny">
        差异由两次记录逐字段比对得到 <SourceBadge kind="ref" label="记录比对" />，用于回看标签字段变化。
      </p>
      <Disclaimer kind="user" />
    </div>
  )
}
