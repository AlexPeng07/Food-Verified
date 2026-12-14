import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Disclaimer, Notice, PageHead, Section } from '../../components/ui'
import { getBusiness, listProducts, upsertProduct } from '../../lib/models'
import { uid } from '../../lib/store'
import type { Basis, Nutrition } from '../../lib/types'

const HEADERS = ['名称', '规格', '品类', '基准', '能量kcal', '蛋白质g', '脂肪g', '饱和脂肪g', '反式脂肪g', '碳水g', '糖g', '膳食纤维g', '钠mg', '配料表', '声称（分号分隔）', '净含量g']

const SAMPLE = [
  ['示例·燕麦饮', '250 mL', '植物蛋白饮料', '100ml', '45', '2.8', '1.6', '0.4', '0', '6.2', '3.1', '0.8', '42', '水、燕麦、食用盐', '低糖；高蛋白', '250'],
  ['示例·海苔脆', '30 g', '膨化食品', '100g', '520', '8.2', '28', '6.5', '0', '56', '2.0', '3.5', '680', '海苔、植物油、食用盐', '0 添加防腐剂', '30'],
]

interface Row {
  line: number
  cells: string[]
  errors: string[]
  warnings: string[]
  ok: boolean
}

function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let cur: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i += 1
        } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      cur.push(cell)
      cell = ''
    } else if (ch === '\n') {
      cur.push(cell)
      rows.push(cur)
      cur = []
      cell = ''
    } else if (ch !== '\r') cell += ch
  }
  if (cell || cur.length) {
    cur.push(cell)
    rows.push(cur)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function num(s: string): number | null {
  if (s === undefined || s.trim() === '') return null
  const v = Number(s)
  return Number.isNaN(v) ? null : v
}

/**
 * 批量导入 /merchant/import —— 模板 → 上传 → 逐行校验 → 只导入通过的行
 */
export default function ImportPage() {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [fileName, setFileName] = useState('')
  const [imported, setImported] = useState('')
  const business = getBusiness()

  const downloadTemplate = () => {
    const csv = [HEADERS, ...SAMPLE].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'food-verified-import-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const validateRow = (cells: string[], line: number): Row => {
    const errors: string[] = []
    const warnings: string[] = []
    const name = (cells[0] ?? '').trim()
    if (!name) errors.push('名称为空')
    if (name.length > 40) warnings.push('名称超过 40 字，公示码会截断')
    const basisRaw = (cells[3] ?? '').trim()
    if (basisRaw && !['100g', '100ml', '每份', '100 g', '100 mL'].includes(basisRaw)) {
      errors.push(`基准「${basisRaw}」不认识，只能填 100g / 100ml / 每份`)
    }
    const numeric: [number, string][] = [
      [4, '能量'], [5, '蛋白质'], [6, '脂肪'], [7, '饱和脂肪'], [8, '反式脂肪'], [9, '碳水'], [10, '糖'], [11, '膳食纤维'], [12, '钠'], [15, '净含量'],
    ]
    for (const [idx, label] of numeric) {
      const raw = (cells[idx] ?? '').trim()
      if (raw === '') continue
      if (num(raw) === null) errors.push(`${label}「${raw}」不是数字`)
      else if (num(raw)! < 0) errors.push(`${label}不能是负数`)
    }
    const ing = (cells[13] ?? '').trim()
    if (!ing) warnings.push('配料表为空，配料与致敏检查会标缺项')
    const energy = num(cells[4] ?? '')
    const protein = num(cells[5] ?? '')
    const fat = num(cells[6] ?? '')
    const carb = num(cells[9] ?? '')
    if (energy !== null && protein !== null && fat !== null && carb !== null && energy > 0) {
      const calc = protein * 4 + fat * 9 + carb * 4
      if (Math.abs(calc - energy) / energy > 0.35) warnings.push(`能量与供能成分差得较多（按 4/9/4 折算约 ${calc.toFixed(0)} kcal）`)
    }
    return { line, cells, errors, warnings, ok: errors.length === 0 }
  }

  const onFile = async (file?: File) => {
    if (!file) return
    setFileName(file.name)
    setImported('')
    const text = await file.text()
    const parsed = parseCsv(text)
    if (!parsed.length) {
      setRows([])
      setImported('文件是空的。')
      return
    }
    const body = parsed[0][0]?.includes('名称') ? parsed.slice(1) : parsed
    setRows(body.map((cells, i) => validateRow(cells, i + 2)))
  }

  const doImport = () => {
    const good = rows.filter((r) => r.ok)
    if (!good.length) return
    let n = 0
    for (const r of good) {
      const c = r.cells
      const basisRaw = (c[3] ?? '').trim()
      const basis: Basis =
        basisRaw === '100ml' || basisRaw === '100 mL'
          ? { type: '100ml', netContent: num(c[15] ?? ''), netUnit: 'ml' }
          : basisRaw === '每份'
            ? { type: 'serving', servingSize: num(c[15] ?? ''), servingUnit: 'g' }
            : { type: '100g', netContent: num(c[15] ?? ''), netUnit: 'g' }
      const nutrition: Nutrition = {
        energyKcal: num(c[4] ?? ''),
        protein: num(c[5] ?? ''),
        fat: num(c[6] ?? ''),
        saturatedFat: num(c[7] ?? ''),
        transFat: num(c[8] ?? ''),
        carb: num(c[9] ?? ''),
        sugar: num(c[10] ?? ''),
        fiber: num(c[11] ?? ''),
        sodium: num(c[12] ?? ''),
      }
      upsertProduct({
        id: uid(),
        name: (c[0] ?? '未命名商品').trim(),
        spec: (c[1] ?? '').trim(),
        category: (c[2] ?? '').trim(),
        basis,
        nutrition,
        ingredientsText: (c[13] ?? '').trim(),
        claims: (c[14] ?? '')
          .split(/[;；]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((text) => ({ text })),
        allergenDeclared: [],
        faq: [],
      })
      n += 1
    }
    setImported(`已导入 ${n} 件产品。其余 ${rows.length - n} 行未导入。`)
    setRows([])
  }

  const products = listProducts()
  const passed = rows.filter((r) => r.ok).length
  const failed = rows.length - passed

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="批量导入"
        title="一次建多件产品"
        lead="先下模板，按列填，再传上来。逐行校验，只导入通过的行，失败的行告诉你哪一列有问题。"
      />

      <Card className="card--sunken">
        <div className="m-split m-split--even">
          <div className="stack stack--sm">
            <p className="muted">
              模板是 UTF-8 CSV，用 Excel 或 WPS 打开即可。小数用「0.5」，不要写「0.5g」；空单元格表示该营养素未标示，不补 0。
            </p>
            <div className="m-tiles">
              <div className="m-tile">
                <span className="m-tile__k">当前产品</span>
                <span className="m-tile__v">{products.length}</span>
                <span className="m-tile__n">件</span>
              </div>
              <div className="m-tile">
                <span className="m-tile__k">店铺</span>
                <span className="m-tile__v" style={{ fontSize: 'var(--fs-sm)' }}>
                  {business?.shopName ?? '未填写'}
                </span>
                <span className="m-tile__n">导入后归属本机</span>
              </div>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="write" size={96} />
          </div>
        </div>
      </Card>

      <Section title="第一步：下模板" sub="模板里有两条示例行，可以直接删掉">
        <Card className="row" style={{ gap: 10 }}>
          <button type="button" className="btn btn--primary btn--sm" onClick={downloadTemplate}>
            <Icon name="download" size={16} />
            下载 CSV 模板
          </button>
          <span className="tiny">列：{HEADERS.join(' / ')}</span>
        </Card>
      </Section>

      <Section title="第二步：上传" sub="支持 .csv 文本文件">
        <Card className="stack stack--sm">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="m-file" onChange={(e) => onFile(e.target.files?.[0])} aria-label="选择 CSV 文件" />
          <button type="button" className="drop m-dropzone" onClick={() => fileRef.current?.click()} style={{ minHeight: 120 }}>
            <Icon name="upload" size={26} />
            <span className="drop__label">{fileName || '选择 CSV 文件'}</span>
            <span className="tiny">文件只在浏览器里解析，不会上传到服务器</span>
          </button>
        </Card>
      </Section>

      {rows.length ? (
        <Section title="第三步：校验结果" sub={`共 ${rows.length} 行，通过 ${passed} 行，失败 ${failed} 行`}>
          <Card className="stack">
            <div className="row" style={{ gap: 8 }}>
              <span className={`level ${failed ? 'level--must' : 'level--tip'}`}>失败 {failed}</span>
              <span className="level level--tip">通过 {passed}</span>
            </div>
            <div className="m-scroll">
              <table className="gridtable">
                <thead>
                  <tr>
                    <th>行</th>
                    <th>名称</th>
                    <th>结果</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line}>
                      <td className="num">{r.line}</td>
                      <td className="m-break">{r.cells[0] || '（空）'}</td>
                      <td>
                        <span className={`tag ${r.ok ? 'tag--moss' : 'tag--ochre'}`}>{r.ok ? '可导入' : '跳过'}</span>
                      </td>
                      <td className="m-break">
                        {r.errors.length ? (
                          <ul className="m-issues">
                            {r.errors.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        ) : null}
                        {r.warnings.length ? (
                          <ul className="m-issues m-issues--warn">
                            {r.warnings.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        ) : null}
                        {!r.errors.length && !r.warnings.length ? <span className="tiny">无</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" onClick={doImport} disabled={!passed}>
                只导入通过的 {passed} 行
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows([])}>
                取消
              </button>
            </div>
            <p className="tiny">导入为新建产品，不会覆盖已有同名档案。导入后可到「产品列表」逐件跑自查。</p>
          </Card>
        </Section>
      ) : null}

      {imported ? (
        <Notice tone={imported.includes('未导入') ? 'ochre' : 'moss'}>
          {imported}
          <Link to="/merchant/products" style={{ marginLeft: 8 }}>
            去产品列表
          </Link>
        </Notice>
      ) : null}

      <Section title="导入前先知道" sub="避免来回改">
        <Card className="stack stack--sm">
          {[
            '基准列只有三种：「100g」「100ml」「每份」。按份标示时，成分值必须已经是每份的数值。',
            '营养素留空表示未标示，不会补 0，也不会被当成 0 判声称。',
            '声称分号分隔，按原文填。导入后会用同一套规则逐条判定。',
            '致敏声明不在 CSV 里，导入后到「配料与致敏」页勾选。',
            '净含量用于「整包」换算，填数字即可，单位按基准判断。',
          ].map((t) => (
            <p key={t} className="tiny">
              · {t}
            </p>
          ))}
        </Card>
      </Section>

      <Card className="card--flat stack stack--sm">
        <Notice tone="sand">导入的数据只在这台设备上生效。校验只是格式与算术检查，不代表内容真实或合规。</Notice>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn--ghost btn--sm" to="/merchant/export">
            导出备份
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/merchant/products">
            产品列表
          </Link>
        </div>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
