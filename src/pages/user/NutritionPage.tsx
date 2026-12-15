import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { NutrientMeter, NutritionTable } from '../../components/domain'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { evaluateProduct, netContentOf, per100Nutrient, per100Text } from '../../lib/engine'
import { allProductById, medians, mediansLicense, mediansNoteText } from '../../lib/seed'

const CHECKED: { key: string; label: string }[] = [
  { key: 'energy', label: '能量' },
  { key: 'protein', label: '蛋白质' },
  { key: 'fat', label: '脂肪' },
  { key: 'satFatShare', label: '饱和脂肪供能比' },
  { key: 'carb', label: '碳水化合物' },
  { key: 'sodium', label: '钠' },
]

/**
 * 营养解读 /products/:id/nutrition —— 六项指标与同类中位数对照、应标未标项
 */
export default function NutritionPage() {
  const { id } = useParams()
  const product = id ? allProductById.get(id) : undefined

  const [view, setView] = useState<'table' | 'median'>('median')

  const ev = useMemo(() => (product ? evaluateProduct(product) : null), [product])
  const median = useMemo(() => (product ? medians.find((m) => m.name === product.category) : undefined), [product])

  if (!product || !ev) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="营养解读" title="没有找到这件商品的营养档案" lead="可以回到档案库换一件，或者拍一件包装走一遍核验流程。" />
        <Card>
          <EmptyState
            art="shelf"
            title="这件商品还没有可查看的营养档案"
            text="从下方入口继续即可。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/scan">
                  拍照核验
                </Link>
                <Link className="btn btn--soft btn--sm" to="/products">
                  回档案库
                </Link>
              </>
            }
          />
        </Card>
      </div>
    )
  }

  const sat = per100Nutrient(product, 'saturatedFat')
  const energyKj = per100Nutrient(product, 'energy')
  const satShare = sat !== null && energyKj !== null && energyKj > 0 ? ((sat * 37) / energyKj) * 100 : null

  const valueOf = (key: string): number | null => {
    if (key === 'satFatShare') return satShare
    return per100Nutrient(product, key)
  }

  const medianOf = (key: string): number | null => {
    if (!median) return null
    if (key === 'energy') return median.energyKcal * 4.184
    if (key === 'protein') return median.protein
    if (key === 'fat') return median.fat
    if (key === 'carb') return median.carb
    if (key === 'sodium') return median.sodium
    return null
  }

  const nrvPercent = (key: string): number | null => ev.nrv.find((n) => n.key === key)?.percent ?? null

  const required: { key: string; label: string; rule: string }[] = [
    { key: 'energy', label: '能量', rule: 'GB 28050 4.2 强制标示' },
    { key: 'protein', label: '蛋白质', rule: 'GB 28050 4.2 强制标示' },
    { key: 'fat', label: '脂肪', rule: 'GB 28050 4.2 强制标示' },
    { key: 'carb', label: '碳水化合物', rule: 'GB 28050 4.2 强制标示' },
    { key: 'sodium', label: '钠', rule: 'GB 28050 4.2 强制标示' },
    { key: 'saturatedFat', label: '饱和脂肪', rule: 'GB 28050 4.4 条件标示' },
    { key: 'sugar', label: '糖', rule: 'GB 28050 4.4 条件标示' },
    { key: 'transFat', label: '反式脂肪', rule: 'GB 28050 4.4 含氢化油时强制' },
  ]

  const missing = required.filter((r) => per100Nutrient(product, r.key) === null)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="营养解读"
        title={product.name.replace('示例·', '')}
        lead={`基准：每 ${per100Text(product)}。这里只做数值对照与算术校验，不做营养评价。`}
        right={
          <SourceBadge
            kind={product.source === 'demo' ? 'demo' : 'provided'}
            label={product.source === 'demo' ? '合成示例' : '社区上传'}
          />
        }
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text stack stack--sm">
            <p className="muted">
              同一品类里的中位数只能当参照。数值低不等于更合适，还要看你怎么吃、吃多少。
            </p>
            <div className="u1-chiprow">
              <span className="tag tag--plain">{product.category ?? '未填品类'}</span>
              {median ? <span className="tag tag--moss">同类样本 {median.n} 件</span> : <span className="tag tag--stone">无同类中位数</span>}
              {netContentOf(product) ? <span className="tag tag--plain">整包 {netContentOf(product)!.value} {netContentOf(product)!.unit === 'ml' ? 'mL' : 'g'}</span> : null}
            </div>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="magnifier" size={84} />
          </div>
        </div>
      </Card>

      <Section title="六项指标" sub={median ? `对照「${median.name}」品类中位数` : '没有同类中位数时只显示 NRV%'}>
        <Card className="stack">
          {CHECKED.map((c) => {
            const v = valueOf(c.key)
            const med = medianOf(c.key)
            const pct = nrvPercent(c.key)
            const unit = c.key === 'satFatShare' ? '%' : c.key === 'energy' ? 'kJ' : c.key === 'sodium' ? 'mg' : 'g'
            return (
              <div key={c.key} className="stack stack--sm">
                <NutrientMeter
                  label={c.label}
                  value={v}
                  unit={unit}
                  percent={c.key === 'satFatShare' ? (v === null ? null : Math.min(100, v * 5)) : pct}
                  median={c.key === 'satFatShare' ? null : med}
                />
                {med !== null && v !== null ? (
                  <p className="tiny">
                    {c.label} 为同类中位数的 {((v / med) * 100).toFixed(0)}%（{v > med ? '高于' : v < med ? '低于' : '接近'}中位数）。仅作数值对照。
                  </p>
                ) : null}
              </div>
            )
          })}
          <div className="u2-legend">
            <span className="u2-legend__line" aria-hidden="true" />
            竖线 = 同类中位数；条形 = 该项目占 NRV 的比例（饱和脂肪供能比按 10% 折算显示）
          </div>
          <p className="tiny">
            中位数口径：{mediansNoteText}。{mediansLicense}
          </p>
        </Card>
      </Section>

      <Section title="应标未标" sub="按现行标与 2025 版两个视角">
        <Card className="stack">
          {missing.length ? (
            <>
              {missing.map((m) => (
                <div key={m.key} className="u2-kv">
                  <span className="u2-kv__k">
                    {m.label}
                    <span className="tiny" style={{ display: 'block' }}>
                      {m.rule}
                    </span>
                  </span>
                  <span className="u2-kv__v" style={{ color: 'var(--ink-2)' }}>
                    未标示
                  </span>
                </div>
              ))}
              <p className="tiny">强制标示项缺项时，预包装标签的完整性会被标出来。这里列出的是本工具读到的缺失。</p>
            </>
          ) : (
            <p className="muted">八项都读到了标示值，没有发现缺项。</p>
          )}
          <div className="change">
            按 GB 28050—2025（2027-03-16 实施），「糖」与「饱和脂肪」的标示要求更明确；现行版中它们属于条件标示项。改版前建议一起补齐。
          </div>
        </Card>
      </Section>

      <Section title="完整营养成分表" sub="可切换每 100 g(mL) / 原始标示 / 整包">
        <Card className="stack">
          <div className="u1-chiprow">
            <button type="button" className="filter" aria-pressed={view === 'table'} onClick={() => setView('table')}>
              表格视图
            </button>
            <button type="button" className="filter" aria-pressed={view === 'median'} onClick={() => setView('median')}>
              中位数说明
            </button>
          </div>
          {view === 'table' ? (
            <NutritionTable product={product} evaluation={ev} />
          ) : median ? (
            <div className="stack stack--sm">
              <div className="u2-kv">
                <span className="u2-kv__k">品类</span>
                <span className="u2-kv__v">{median.name}</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">样本量</span>
                <span className="u2-kv__v">{median.n} 件</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">能量中位数</span>
                <span className="u2-kv__v">{median.energyKcal} kcal / 100 g(mL)</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">蛋白质中位数</span>
                <span className="u2-kv__v">{median.protein} g</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">脂肪中位数</span>
                <span className="u2-kv__v">{median.fat} g</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">碳水中位数</span>
                <span className="u2-kv__v">{median.carb} g</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">钠中位数</span>
                <span className="u2-kv__v">{median.sodium} mg</span>
              </div>
              <div className="u2-kv">
                <span className="u2-kv__k">钠标示为 0 的比例</span>
                <span className="u2-kv__v">{(median.sodiumZeroRate * 100).toFixed(0)}%</span>
              </div>
              <p className="tiny">{mediansNoteText}</p>
            </div>
          ) : (
            <p className="muted">这类商品还没有中位数样本。</p>
          )}
        </Card>
      </Section>

      {ev.tips.length ? (
        <Section title="算术提示" sub="只提示，不作判定">
          <Card>
            <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
              {ev.tips.map((t) => (
                <li key={t} className="muted">
                  {t}
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      ) : null}

      <div className="btn-row">
        <Link className="btn btn--primary" to={`/products/${product.id}`}>
          回档案页
          <Icon name="arrow-right" size={18} />
        </Link>
        <Link className="btn btn--soft" to={`/compare?ids=${product.id}`}>
          同类对比
        </Link>
        <Link className="btn btn--ghost" to="/foods">
          去食物库
        </Link>
      </div>

      <Card className="card--flat stack stack--sm">
        <Notice tone="sand">数值对照不等于营养评价。要不要吃、吃多少，请结合自己的情况判断，必要时问营养师或医生。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
