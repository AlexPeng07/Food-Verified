import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { Icon, StateBadge } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { evaluateProduct, fmtNum, per100Nutrient, per100Text, splitClaimsByRule } from '../../lib/engine'
import { allProducts, comparisonGroups, medians } from '../../lib/seed'
import type { ProductData } from '../../lib/types'

const ROWS: { key: string; label: string; unit: string; digits: number }[] = [
  { key: 'energy', label: '能量', unit: 'kJ', digits: 0 },
  { key: 'protein', label: '蛋白质', unit: 'g', digits: 1 },
  { key: 'fat', label: '脂肪', unit: 'g', digits: 1 },
  { key: 'saturatedFat', label: '饱和脂肪', unit: 'g', digits: 1 },
  { key: 'carb', label: '碳水化合物', unit: 'g', digits: 1 },
  { key: 'sugar', label: '糖', unit: 'g', digits: 1 },
  { key: 'fiber', label: '膳食纤维', unit: 'g', digits: 1 },
  { key: 'sodium', label: '钠', unit: 'mg', digits: 0 },
]

function groupOf(product: ProductData): string {
  return product.category ?? '其他'
}

/**
 * 同类对比 /compare?ids=a,b —— 2–3 件同品类商品逐项对照
 */
export default function ComparePage() {
  const [params, setParams] = useSearchParams()
  const initial = (params.get('ids') ?? '').split(',').filter(Boolean)
  const [picked, setPicked] = useState<string[]>(initial.length ? initial.slice(0, 3) : [])
  const [rows, setRows] = useState<'nutrient' | 'claim'>('nutrient')

  const products = useMemo(() => picked.map((id) => allProducts.find((p) => p.id === id)).filter(Boolean) as ProductData[], [picked])
  const evals = useMemo(() => products.map((p) => evaluateProduct(p)), [products])

  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : picked.length >= 3 ? picked : [...picked, id]
    setPicked(next)
    const sp = new URLSearchParams(params)
    if (next.length) sp.set('ids', next.join(','))
    else sp.delete('ids')
    setParams(sp, { replace: true })
  }

  const medianOf = (product: ProductData, key: string) => {
    const m = medians.find((x) => x.name === groupOf(product))
    if (!m) return null
    if (key === 'energy') return m.energyKcal
    if (key === 'protein') return m.protein
    if (key === 'fat') return m.fat
    if (key === 'carb') return m.carb
    if (key === 'sodium') return m.sodium
    return null
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="同类对比"
        title="把两三件放在一张表里"
        lead="按每 100 g(mL) 的标示值并排看，缺的项留空不补 0；选择由你决定。"
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">数值可比的前提是品类相近。不同品类的中位数不能混着看，所以这里默认按品类分组挑。</p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="magnifier" size={84} />
          </div>
        </div>
      </Card>

      <Section title="选商品" sub={`已选 ${picked.length}/3`}>
        <div className="stack stack--sm">
          {comparisonGroups.map((g) => {
            const items = g.productIds.map((id) => allProducts.find((p) => p.id === id)).filter(Boolean) as ProductData[]
            if (!items.length) return null
            return (
              <Card key={g.category} className="card--flat stack stack--sm">
                <div className="u2-group">
                  <span className="u2-group__name">{g.category}</span>
                  <span className="u2-group__count">{items.length} 件</span>
                </div>
                <div className="u1-chiprow">
                  {items.map((p) => (
                    <button key={p.id} type="button" className="filter" aria-pressed={picked.includes(p.id)} onClick={() => toggle(p.id)}>
                      {p.name.replace('示例·', '')}
                    </button>
                  ))}
                </div>
              </Card>
            )
          })}
          <p className="tiny">
            档案包含社区上传 <SourceBadge kind="provided" />（按图转录）与合成示例 <SourceBadge kind="demo" />；按每 100 g(mL) 的标示值并排对照。
          </p>
        </div>
      </Section>

      {products.length ? (
        <Section title="对照表" sub={rows === 'nutrient' ? '每 100 g(mL) 标示值' : '逐条声称的结论状态'}>
          <Card className="stack">
            <Segmented
              value={rows}
              options={[
                { value: 'nutrient', label: '营养数值' },
                { value: 'claim', label: '声称结论' },
              ]}
              onChange={setRows}
              ariaLabel="对照内容"
            />

            {rows === 'nutrient' ? (
              <div className="u2-tablewrap">
                <table className="u2-table">
                  <thead>
                    <tr>
                      <th scope="col">项目</th>
                      {products.map((p) => (
                        <th key={p.id} scope="col" className="num">
                          {p.name.replace('示例·', '')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ROWS.map((r) => {
                      const vals = products.map((p) => per100Nutrient(p, r.key))
                      const present = vals.filter((v): v is number => v !== null)
                      const min = present.length > 1 ? Math.min(...present) : null
                      return (
                        <tr key={r.key}>
                          <th scope="row" style={{ fontWeight: 400 }}>
                            {r.label}
                            <span className="tiny" style={{ display: 'block' }}>
                              {r.unit} / {per100Text(products[0])}
                            </span>
                          </th>
                          {vals.map((v, i) => (
                            <td key={`${r.key}-${i}`} className={`num${min !== null && v === min ? ' best' : ''}`}>
                              {v === null ? <span style={{ color: 'var(--ink-3)' }}>未标示</span> : fmtNum(v, r.digits)}
                            </td>
                          ))}
                        </tr>
                      )
                    })}
                    <tr>
                      <th scope="row" style={{ fontWeight: 400 }}>
                        同类中位数
                        <span className="tiny" style={{ display: 'block' }}>
                          口径见下
                        </span>
                      </th>
                      {products.map((p) => (
                        <td key={`med-${p.id}`} className="num" style={{ color: 'var(--ink-2)' }}>
                          {(() => {
                            const m = medianOf(p, 'energy')
                            return m === null ? <span style={{ color: 'var(--ink-3)' }}>无</span> : `${fmtNum(m * 4.184, 0)} kJ`
                          })()}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="stack">
                {products.map((p, i) => {
                  const { ruled, unruled } = splitClaimsByRule(evals[i].claims)
                  return (
                    <Card key={p.id} className="card--flat stack stack--sm">
                      <div className="row row--between">
                        <strong className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {p.name}
                          <SourceBadge kind={p.source === 'demo' ? 'demo' : 'provided'} />
                        </strong>
                        <span className={`tag tag--${evals[i].summary.status === 'meets' ? 'moss' : evals[i].summary.status === 'not_meets' ? 'ochre' : 'stone'}`}>
                          {evals[i].summary.sentence}
                        </span>
                      </div>
                      {ruled.length ? (
                        ruled.map((c) => (
                          <div key={c.claimText} className="u2-kv">
                            <span className="u2-kv__k row" style={{ gap: 6 }}>
                              <StateBadge outcome={c.current.status} size={22} />
                              {c.claimText}
                            </span>
                            <span className="u2-kv__v">
                              {c.current.status === 'meets'
                                ? '符合'
                                : c.current.status === 'not_meets'
                                  ? '不满足'
                                  : c.current.status === 'needs_check'
                                    ? '需核对'
                                    : '证据不足'}
                            </span>
                          </div>
                        ))
                      ) : unruled.length ? (
                        <p className="tiny">包装上的说法暂未收录到核对规则，只记录原文，不判对错。</p>
                      ) : (
                        <p className="tiny">未标示含量声称，可对比配料表与营养成分表。</p>
                      )}
                      {ruled.length && unruled.length ? (
                        <p className="tiny" style={{ margin: 0 }}>
                          另有 {unruled.length} 条宣传语暂未收录规则：{unruled.map((c) => c.claimText).join('、')}。
                        </p>
                      ) : null}
                    </Card>
                  )
                })}
              </div>
            )}

            <div className="row" style={{ gap: 8 }}>
              <Link className="btn btn--soft btn--sm" to={`/products/${products[0].id}`}>
                打开第一件档案
              </Link>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => toggle(products[products.length - 1].id)}>
                <Icon name="minus" size={16} /> 去掉最后一件
              </button>
            </div>
          </Card>
        </Section>
      ) : (
        <Card>
          <EmptyState
            art="board"
            title="还没有选商品"
            text="从上面按品类挑 2–3 件，或者直接打开一件档案再点「同类对比」。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/products">
                去档案库
              </Link>
            }
          />
        </Card>
      )}

      <Card className="card--flat stack stack--sm">
        <p className="tiny">
          下划线标出的是该项里数值最低的一件，只表示该项数字最小，怎么选由你决定。中位数来自品类中位数种子数据，样本口径见「档案库」页脚。
        </p>
        <Notice tone="sand">不同品类的数值不可直接比。按份标示的商品已折算到每 100 g(mL)。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
