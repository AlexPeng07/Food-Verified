import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { ProductPicker } from '../../components/merchant'
import { EmptyState, ErrorState, SkeletonCard } from '../../components/States'
import { Card, Disclaimer, Field, Notice, Section, Segmented, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { KCAL_TO_KJ, NRV } from '../../lib/engine'
import { upsertProduct } from '../../lib/models'
import { loadComposition, type CompositionItem } from '../../lib/seed'
import { storageAvailable, uid } from '../../lib/store'
import type { Basis, Nutrition } from '../../lib/types'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 营养标签生成器 `/merchant/nutrition-label`（09 §3.20）
 * 配方录入 → 自动带出成分数据（可手改）→ 六项结果 → NRV% → 1+6 表格预览 → 导出与打印
 * 只做算术与格式，不验证配方；缺成分数据的行标“需手填”，不补 0。
 */

type NutrientKey = 'energyKcal' | 'protein' | 'fat' | 'saturatedFat' | 'carb' | 'sugar' | 'sodium'

const NUTRIENTS: { key: NutrientKey; label: string; unit: string; digits: number }[] = [
  { key: 'energyKcal', label: '能量', unit: 'kcal', digits: 0 },
  { key: 'protein', label: '蛋白质', unit: 'g', digits: 1 },
  { key: 'fat', label: '脂肪', unit: 'g', digits: 1 },
  { key: 'saturatedFat', label: '饱和脂肪', unit: 'g', digits: 1 },
  { key: 'carb', label: '碳水化合物', unit: 'g', digits: 1 },
  { key: 'sugar', label: '糖', unit: 'g', digits: 1 },
  { key: 'sodium', label: '钠', unit: 'mg', digits: 0 },
]

/** 1+6 版式：能量 + 蛋白质、脂肪、饱和脂肪、碳水化合物、糖、钠 */
const TABLE_ROWS: { key: NutrientKey; label: string; sub?: boolean; nrvKey: string; outUnit: string; digits: number }[] = [
  { key: 'energyKcal', label: '能量', nrvKey: 'energy', outUnit: 'kJ', digits: 0 },
  { key: 'protein', label: '蛋白质', nrvKey: 'protein', outUnit: 'g', digits: 1 },
  { key: 'fat', label: '脂肪', nrvKey: 'fat', outUnit: 'g', digits: 1 },
  { key: 'saturatedFat', label: '饱和脂肪', sub: true, nrvKey: 'saturatedFat', outUnit: 'g', digits: 1 },
  { key: 'carb', label: '碳水化合物', nrvKey: 'carb', outUnit: 'g', digits: 1 },
  { key: 'sugar', label: '糖', sub: true, nrvKey: 'sugar', outUnit: 'g', digits: 1 },
  { key: 'sodium', label: '钠', nrvKey: 'sodium', outUnit: 'mg', digits: 0 },
]

interface Row {
  id: string
  name: string
  amount: string
  unit: 'g' | 'ml'
  matched: string
  source: string
  zeroHint: boolean
  values: Record<NutrientKey, string>
}

function emptyRow(): Row {
  return {
    id: uid(),
    name: '',
    amount: '',
    unit: 'g',
    matched: '',
    source: '',
    zeroHint: false,
    values: { energyKcal: '', protein: '', fat: '', saturatedFat: '', carb: '', sugar: '', sodium: '' },
  }
}

function num(raw: string): number | null {
  const t = raw.trim()
  if (!t) return null
  const v = Number(t)
  return Number.isNaN(v) || v < 0 ? null : v
}

function matchComposition(list: CompositionItem[], name: string): CompositionItem | null {
  const q = name.trim()
  if (!q) return null
  const exact = list.find((i) => i.name === q)
  if (exact) return exact
  const contains = list.filter((i) => i.name.includes(q)).sort((a, b) => a.name.length - b.name.length)
  if (contains.length) return contains[0]
  const reverse = list.filter((i) => i.name.length >= 2 && q.includes(i.name)).sort((a, b) => b.name.length - a.name.length)
  return reverse.length ? reverse[0] : null
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function drawLabelPng(title: string, basisLabel: string, rows: { label: string; value: string; nrv: string }[], foot: string): string {
  const W = 760
  const rowH = 52
  const top = 168
  const bottom = 92
  const H = top + (rows.length + 1) * rowH + bottom
  const canvas = document.createElement('canvas')
  canvas.width = W * 2
  canvas.height = H * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('这个浏览器不允许绘图，导出不了图片')
  ctx.scale(2, 2)
  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#1F2420'
  ctx.lineWidth = 2
  ctx.strokeRect(10, 10, W - 20, H - 20)

  const serif = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif'
  const sans = '"Noto Sans SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif'
  const mono = '"IBM Plex Mono","SFMono-Regular",Consolas,Menlo,monospace'

  ctx.fillStyle = '#1F2420'
  ctx.font = `600 28px ${serif}`
  ctx.fillText('营养成分表（自查草稿）', 34, 62)

  ctx.fillStyle = '#57534A'
  ctx.font = `400 16px ${sans}`
  const sub = `${title} · 基准：${basisLabel}`
  ctx.fillText(sub.length > 44 ? `${sub.slice(0, 44)}…` : sub, 34, 98)

  const left = 34
  const right = W - 34
  const colNrv = right - 12
  const colVal = right - 150
  let y = top

  ctx.fillStyle = '#F2EBDD'
  ctx.fillRect(left, y, right - left, rowH)
  ctx.fillStyle = '#1F2420'
  ctx.font = `600 16px ${sans}`
  ctx.textAlign = 'left'
  ctx.fillText('项目', left + 14, y + 32)
  ctx.textAlign = 'right'
  ctx.font = `600 15px ${mono}`
  ctx.fillText(basisLabel, colVal, y + 32)
  ctx.fillText('NRV%', colNrv, y + 32)
  y += rowH

  for (const r of rows) {
    ctx.strokeStyle = 'rgba(31,36,32,0.10)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(right, y)
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#1F2420'
    ctx.font = `400 16px ${sans}`
    ctx.fillText(r.label, left + 14, y + 32)
    ctx.textAlign = 'right'
    ctx.font = `400 16px ${mono}`
    ctx.fillStyle = r.value === '需手填' ? '#8A8377' : '#1F2420'
    ctx.fillText(r.value, colVal, y + 32)
    ctx.fillText(r.nrv, colNrv, y + 32)
    y += rowH
  }

  ctx.strokeStyle = '#1F2420'
  ctx.lineWidth = 1.5
  ctx.strokeRect(left, top, right - left, (rows.length + 1) * rowH)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#57534A'
  ctx.font = `400 13px ${sans}`
  ctx.fillText(foot.length > 52 ? `${foot.slice(0, 52)}…` : foot, 34, H - 46)
  ctx.fillText('数值为参考值换算结果，未标示项不补 0。', 34, H - 26)

  return canvas.toDataURL('image/png')
}

export default function NutritionLabelPage() {
  const { id, setId, product, refresh } = useMerchantProduct()
  const [rows, setRows] = useState<Row[]>([])
  const [comp, setComp] = useState<CompositionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [basis, setBasis] = useState<'100g' | '100ml' | 'serving'>('100g')
  const [serving, setServing] = useState('30')
  const [servingUnit, setServingUnit] = useState<'g' | 'ml'>(() => (product?.basis.servingUnit === 'ml' ? 'ml' : 'g'))
  const [notice, setNotice] = useState('')
  const [exportErr, setExportErr] = useState('')
  const [storageOk] = useState(() => storageAvailable())

  useEffect(() => {
    let alive = true
    setLoading(true)
    loadComposition()
      .then((list) => {
        if (!alive) return
        setComp(list)
        setLoadErr('')
        setLoading(false)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setLoadErr(e instanceof Error ? e.message : String(e))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [reloadTick])

  const setRow = (rid: string, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === rid ? { ...r, ...patch } : r)))

  const setRowName = (rid: string, name: string) => {
    const hit = matchComposition(comp, name)
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rid) return r
        if (!hit) return { ...r, name, matched: '', source: '', zeroHint: false }
        const values: Record<NutrientKey, string> = {
          energyKcal: String(hit.energyKcal),
          protein: String(hit.protein),
          fat: String(hit.fat),
          saturatedFat: '',
          carb: String(hit.carb),
          sugar: '',
          sodium: String(hit.sodium),
        }
        const zeroHint = [hit.energyKcal, hit.protein, hit.fat, hit.carb, hit.sodium].some((v) => v === 0)
        return { ...r, name, matched: hit.name, source: hit.source, zeroHint, values }
      }),
    )
  }

  const fillExample = () => {
    const sample = [
      { name: '柠檬汁', amount: '15', unit: 'g' as const },
      { name: '白砂糖', amount: '10', unit: 'g' as const },
      { name: '水', amount: '500', unit: 'ml' as const },
    ]
    setRows(
      sample.map((s) => {
        const hit = matchComposition(comp, s.name)
        const row = emptyRow()
        row.name = s.name
        row.amount = s.amount
        row.unit = s.unit
        if (hit) {
          row.matched = hit.name
          row.source = hit.source
          row.zeroHint = [hit.energyKcal, hit.protein, hit.fat, hit.carb, hit.sodium].some((v) => v === 0)
          row.values = {
            energyKcal: String(hit.energyKcal),
            protein: String(hit.protein),
            fat: String(hit.fat),
            saturatedFat: '',
            carb: String(hit.carb),
            sugar: '',
            sodium: String(hit.sodium),
          }
        }
        return row
      }),
    )
    setNotice('已填入示例配方：柠檬汁 15 g、白砂糖 10 g、水 500 mL。成分表里没有的词条会标“需手填”。')
  }

  const result = useMemo(() => {
    const active = rows.filter((r) => r.name.trim() && num(r.amount) !== null && (num(r.amount) as number) > 0)
    const totalAll = active.reduce((s, r) => s + (num(r.amount) as number), 0)
    const per = NUTRIENTS.map((n) => {
      const filled = active.filter((r) => num(r.values[n.key]) !== null)
      const missing = active.filter((r) => num(r.values[n.key]) === null)
      const grams = filled.reduce((s, r) => s + (num(r.amount) as number), 0)
      const sum = filled.reduce((s, r) => s + ((num(r.values[n.key]) as number) / 100) * (num(r.amount) as number), 0)
      const per100 = grams > 0 ? (sum / grams) * 100 : null
      return {
        ...n,
        per100,
        grams,
        missingNames: missing.map((r) => r.name || '未命名配料'),
        filledCount: filled.length,
        totalCount: active.length,
      }
    })
    return { active, totalAll, per, byKey: Object.fromEntries(per.map((p) => [p.key, p])) as Record<NutrientKey, (typeof per)[number]> }
  }, [rows])

  const servingSize = num(serving)
  const servingValid = basis !== 'serving' || (servingSize !== null && servingSize > 0)
  const basisFactor = basis === 'serving' && servingValid && servingSize ? servingSize / 100 : 1
  const basisLabel =
    basis === '100g'
      ? '每 100 g'
      : basis === '100ml'
        ? '每 100 mL'
        : servingSize && servingSize > 0
          ? `每份 ${servingSize} ${servingUnit === 'ml' ? 'mL' : 'g'}`
          : '每份'

  const tableRows = TABLE_ROWS.map((row) => {
    const cell = result.byKey[row.key]
    const raw = cell.per100
    const shown = raw === null || !servingValid ? null : row.key === 'energyKcal' ? raw * KCAL_TO_KJ * basisFactor : raw * basisFactor
    const nrv = NRV[row.nrvKey] ?? null
    const percent = shown !== null && nrv ? Math.round((shown / nrv) * 100) : null
    return {
      ...row,
      value: shown,
      percent,
      partial: cell.filledCount > 0 && cell.missingNames.length > 0,
      missingNames: cell.missingNames,
    }
  })

  const warnings: string[] = []
  const p100 = (k: NutrientKey) => result.byKey[k].per100
  if (p100('energyKcal') !== null && (p100('energyKcal') as number) > 900) warnings.push('能量超过 900 kcal/100 g，超出常见范围')
  if (p100('protein') !== null && (p100('protein') as number) > 100) warnings.push('蛋白质超过 100 g/100 g')
  if (p100('fat') !== null && (p100('fat') as number) > 100) warnings.push('脂肪超过 100 g/100 g')
  if (p100('carb') !== null && (p100('carb') as number) > 100) warnings.push('碳水化合物超过 100 g/100 g')
  if (p100('sodium') !== null && (p100('sodium') as number) > 40000) warnings.push('钠超过 40000 mg/100 g')
  const macroSum = (p100('protein') ?? 0) + (p100('fat') ?? 0) + (p100('carb') ?? 0)
  if (result.active.length && macroSum > 100.5) warnings.push('蛋白质、脂肪、碳水之和超过 100 g/100 g')

  const exportCsv = () => {
    const lines = ['产品,基准,项目,数值,单位,NRV%']
    for (const r of tableRows) {
      const v = r.value === null ? '需手填' : r.value.toFixed(r.digits)
      lines.push(`"${(product?.name ?? '未命名').replace(/"/g, '""')}","${basisLabel}","${r.label}",${v},"${r.outUnit}","${r.percent === null ? '—' : `${r.percent}%`}"`)
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    downloadBlob(`${product?.name ?? '营养成分表'}-营养成分表.csv`, blob)
  }

  const exportPng = () => {
    try {
      setExportErr('')
      const data = drawLabelPng(
        product?.name ?? '未命名产品',
        basisLabel,
        tableRows.map((r) => ({
          label: r.label,
          value: r.value === null ? '需手填' : `${r.value.toFixed(r.digits)} ${r.outUnit}`,
          nrv: r.percent === null ? '—' : `${r.percent}%`,
        })),
        COPY.merchantDisclaimer,
      )
      const a = document.createElement('a')
      a.href = data
      a.download = `${product?.name ?? '营养成分表'}-营养成分表.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (e) {
      setExportErr(e instanceof Error ? e.message : String(e))
    }
  }

  const writeBack = () => {
    if (!product) return
    if (basis === 'serving' && !servingValid) {
      setNotice('请先填写大于 0 的每份的量，再写回档案。')
      return
    }
    // 档案里的营养值按当前选择的基准存放：按份时把每 100 g 结果折算到每份再写入
    const factor = basis === 'serving' && servingSize ? servingSize / 100 : 1
    const next: Nutrition = { ...product.nutrition }
    const written: string[] = []
    const skipped: string[] = []
    for (const n of NUTRIENTS) {
      const v = result.byKey[n.key].per100
      if (v === null) {
        skipped.push(n.label)
        continue
      }
      // 按份折算后每份数值较小，保留至少两位小数，避免再折算回每 100 g 时误差被放大
      const digits = basis === 'serving' ? Math.max(n.digits, 2) : n.digits
      next[n.key] = Number((v * factor).toFixed(digits))
      written.push(n.label)
    }
    const nextBasis: Basis =
      basis === 'serving'
        ? { ...product.basis, type: 'serving', servingSize: servingSize ?? null, servingUnit }
        : { ...product.basis, type: basis }
    const saved = upsertProduct({ ...product, nutrition: next, basis: nextBasis })
    setNotice(
      `已写回档案并保存为 v${saved.version}：${written.join('、') || '无'}。${skipped.length ? `未写入（需手填）：${skipped.join('、')}。` : ''}`,
    )
    refresh()
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>营养标签生成器</h1>
        </header>
        <Card>
          <ErrorState title="数据存储不可用" text="浏览器禁用了站点存储，配方与档案都存不下来。" onRetry={() => window.location.reload()} retryLabel="重新加载" />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>营养标签生成器</h1>
          <p className="lead">先建一个产品档案，生成结果可以直接写回档案。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="没有档案也能先试配方，只是不能写回。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                建第一个档案
              </Link>
            }
          />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">工具</span>
        <h1>营养标签生成器</h1>
        <p className="lead">只做算术与格式，不验证配方。缺成分数据的行标“需手填”，不补 0。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="think" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            用量改一下，结果立刻重算。算不出来的项我会写“需手填”，不会替你填 0。
          </div>
        </div>
      </Card>

      {notice ? <Notice tone="moss">{notice}</Notice> : null}

      {/* ---------- 配方录入 ---------- */}
      <Section title="配方录入" sub="按每 100 g 录入成分数据；用量单位可在 g / mL 间切换">
        {loadErr ? (
          <Card>
            <ErrorState
              title="成分数据没加载出来"
              text="可以重试，或者先手动填写每一行的成分数据。"
              onRetry={() => setReloadTick((t) => t + 1)}
              retryLabel="重新加载"
              detail={loadErr}
            />
          </Card>
        ) : null}

        {loading ? <SkeletonCard lines={3} /> : null}

        {rows.length ? (
          <div className="stack">
            {rows.map((r, i) => (
              <div key={r.id} className="m-recipe">
                <div className="m-recipe__top">
                  <Field label={`配料 ${i + 1}`} htmlFor={`row-name-${r.id}`}>
                    <input
                      id={`row-name-${r.id}`}
                      className="input"
                      value={r.name}
                      placeholder="如：白砂糖"
                      onChange={(e) => setRowName(r.id, e.target.value)}
                    />
                  </Field>
                  <Field label="用量" htmlFor={`row-amt-${r.id}`}>
                    <input
                      id={`row-amt-${r.id}`}
                      className="input"
                      type="number"
                      min="0"
                      step="0.1"
                      inputMode="decimal"
                      value={r.amount}
                      onChange={(e) => setRow(r.id, { amount: e.target.value })}
                    />
                  </Field>
                  <Field label="单位" htmlFor={`row-unit-${r.id}`}>
                    <select id={`row-unit-${r.id}`} className="select" value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value as 'g' | 'ml' })}>
                      <option value="g">g</option>
                      <option value="ml">mL</option>
                    </select>
                  </Field>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}>
                    <Icon name="trash" size={16} />
                    移除
                  </button>
                </div>

                <p className="m-recipe__match">
                  {r.matched ? (
                    <>
                      自动带出：{r.matched}（{r.source}） <SourceBadge kind="ref" />
                      {r.zeroHint ? ' · 成分表里这一项是 0：可能是真实零值，也可能是缺失，请核对。' : ''}
                    </>
                  ) : r.name.trim() ? (
                    '成分表里没有这个词条，这一行需要手填。'
                  ) : (
                    '输入配料名，库里能匹配到就自动带出每 100 g 的成分数据。'
                  )}
                </p>

                <details>
                  <summary className="link-btn" style={{ cursor: 'pointer' }}>
                    成分数据（每 100 g，可手改）
                  </summary>
                  <div className="m-recipe__nuts" style={{ marginTop: 8 }}>
                    {NUTRIENTS.map((n) => (
                      <Field key={n.key} label={`${n.label}（${n.unit}）`} htmlFor={`row-${r.id}-${n.key}`}>
                        <input
                          id={`row-${r.id}-${n.key}`}
                          className="m-num-input"
                          style={{ width: '100%' }}
                          type="number"
                          min="0"
                          step={n.digits === 0 ? '1' : '0.1'}
                          inputMode="decimal"
                          placeholder="需手填"
                          value={r.values[n.key]}
                          onChange={(e) => setRow(r.id, { values: { ...r.values, [n.key]: e.target.value } })}
                        />
                      </Field>
                    ))}
                  </div>
                </details>
              </div>
            ))}
            <div className="btn-row">
              <button type="button" className="btn btn--soft btn--sm" onClick={() => setRows((prev) => [...prev, emptyRow()])}>
                <Icon name="plus" size={16} />
                加一行
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows([])}>
                清空
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={fillExample}>
                填入示例
              </button>
            </div>
          </div>
        ) : (
          <Card>
            <EmptyState
              art="board"
              title="配方还是空的"
              text="可以从一条示例开始：柠檬汁 15 g、白砂糖 10 g、水 500 mL。也可以直接加一行自己填。"
              actions={
                <>
                  <button type="button" className="btn btn--primary btn--sm" onClick={fillExample}>
                    填入示例
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows([emptyRow()])}>
                    自己加一行
                  </button>
                </>
              }
            />
          </Card>
        )}

        <p className="tiny" style={{ marginTop: 8 }}>
          成分数据来源：中国食物成分表（聚合）与各种食物营养成分表，作为参考值展示；1 mL 按 1 g 估算。
        </p>
      </Section>

      {/* ---------- 六项结果 ---------- */}
      <Section title="结果" sub={`按已填行折算到每 100 g；共 ${result.active.length} 行、${result.totalAll.toFixed(0)} g`}>
        <Card className="stack stack--sm">
          {result.active.length ? (
            <>
              <div className="m-tiles">
                {result.per.map((n) => (
                  <div key={n.key} className={`m-tile${n.per100 === null ? '' : n.missingNames.length ? ' m-tile--sand' : ''}`}>
                    <span className="m-tile__k">{n.label}</span>
                    <span className="m-tile__v">
                      {n.per100 === null ? '需手填' : `${n.per100.toFixed(n.digits)} ${n.unit}`}
                      {n.key === 'energyKcal' && n.per100 !== null ? <span className="m-tile__n">（{(n.per100 * KCAL_TO_KJ).toFixed(0)} kJ）</span> : null}
                    </span>
                    <span className="m-tile__n">
                      {n.per100 === null
                        ? '所有行都缺这一项'
                        : n.missingNames.length
                          ? `只算了 ${n.filledCount}/${n.totalCount} 行，缺：${n.missingNames.join('、')}`
                          : `按 ${n.grams.toFixed(0)} g 折算`}
                    </span>
                  </div>
                ))}
              </div>
              <div className="m-formula">
                每 100 g = Σ（每 100 g 成分值 ÷ 100 × 用量）÷ 已填行总用量 × 100
              </div>
              <p className="tiny">未填的行不计入分母，所以这一项只代表“已填的部分”；把缺的行补上，结果才是整份配方。</p>
            </>
          ) : (
            <p className="muted">还没有可计算的行：配料名和用量都要填。</p>
          )}

          {warnings.length ? (
            <Notice tone="ochre">
              数值超出常见范围，建议复核：{warnings.join('；')}。
            </Notice>
          ) : null}
        </Card>
      </Section>

      {/* ---------- 表格预览 ---------- */}
      <Section title="表格预览" sub="1+6 版式：能量 + 蛋白质、脂肪、饱和脂肪、碳水化合物、糖、钠">
        <Card className="stack">
          <div className="row" style={{ gap: 12 }}>
            <Segmented
              value={basis}
              options={[
                { value: '100g', label: '每 100 g' },
                { value: '100ml', label: '每 100 mL' },
                { value: 'serving', label: '每份' },
              ]}
              onChange={setBasis}
              ariaLabel="营养成分表基准"
            />
            {basis === 'serving' ? (
              <Field label={`每份的量（${servingUnit === 'ml' ? 'mL' : 'g'}）`} htmlFor="serving-size">
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <input id="serving-size" className="m-num-input" type="number" min="0" step="0.1" value={serving} onChange={(e) => setServing(e.target.value)} />
                  <select
                    className="select"
                    aria-label="每份的量单位"
                    value={servingUnit}
                    onChange={(e) => setServingUnit(e.target.value as 'g' | 'ml')}
                  >
                    <option value="g">g</option>
                    <option value="ml">mL</option>
                  </select>
                </div>
              </Field>
            ) : null}
          </div>

          <div className="ntable-wrap">
            <table className="ntable">
              <caption className="sr-only">营养成分表草稿，基准为{basisLabel}</caption>
              <thead>
                <tr>
                  <th scope="col">项目</th>
                  <th scope="col" className="num">
                    {basisLabel}
                  </th>
                  <th scope="col" className="num">
                    NRV%
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((r) => (
                  <tr key={r.key} className={r.sub ? 'sub' : undefined}>
                    <td>{r.label}</td>
                    <td className="num">
                      {r.value === null ? (
                        <span className="missing">需手填</span>
                      ) : (
                        <>
                          {r.value.toFixed(r.digits)} {r.outUnit}
                          {r.partial ? <span className="tag tag--stone" style={{ marginLeft: 6 }}>不完整</span> : null}
                        </>
                      )}
                    </td>
                    <td className="num">{r.percent === null ? '—' : `${r.percent}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="ntable__note">
            NRV% = 标示值 ÷ NRV 参考值 × 100，四舍五入到整数。能量按 kJ 计（1 kcal = 4.184 kJ）；糖没有 NRV 参考值。标“不完整”的行表示还有配料没填这一项。
          </p>

          {basis === 'serving' && !servingValid ? (
            <Notice tone="ochre">按份标示需要先填写大于 0 的每份的量，否则无法折算每份数值，也不能写回档案。</Notice>
          ) : null}

          <div className="btn-row m-no-print">
            <button type="button" className="btn btn--primary" onClick={writeBack} disabled={!result.active.length || !servingValid}>
              写回产品档案
            </button>
            <button type="button" className="btn btn--soft" onClick={exportCsv} disabled={!result.active.length}>
              <Icon name="download" size={18} />
              导出 CSV
            </button>
            <button type="button" className="btn btn--soft" onClick={exportPng} disabled={!result.active.length}>
              <Icon name="image" size={18} />
              导出 PNG
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => window.print()}>
              <Icon name="print" size={18} />
              打印 A4
            </button>
          </div>
          {exportErr ? <p className="field__error">{exportErr}</p> : null}
          <p className="tiny">写回会把算出来的项写进当前产品档案并生成新版本；需手填的项保持原样。导出物固定带自查草稿字样。</p>
          <Disclaimer kind="merchant" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/merchant/check/nutrition">
          去营养结构对照
        </Link>
        <Link className="btn btn--ghost" to={`/merchant/products/new?id=${product.id}`}>
          去档案里改
        </Link>
      </div>
    </div>
  )
}
