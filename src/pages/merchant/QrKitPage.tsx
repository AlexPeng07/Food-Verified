import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import '../../styles/m.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { ProductPicker } from '../../components/merchant'
import { EmptyState, ErrorState, Skeleton } from '../../components/States'
import { Card, Disclaimer, Field, Notice, Section, Segmented, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { publicUrl } from '../../lib/models'
import { storageAvailable } from '../../lib/store'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 二维码物料 `/merchant/qr-kit`（09 §3.12）
 * 三种版式（桌贴 10 cm / 海报 A5 / 价签 5 cm）→ 内容自定义 → 导出 PNG
 * 导出前按字符数与模块边长校验能不能扫；没生成公示载荷时禁用并说明原因。
 */

type FormatId = 'table' | 'a5' | 'tag'

const FORMATS: { id: FormatId; name: string; widthMm: number; marginMm: number; limit: number; desc: string }[] = [
  { id: 'table', name: '桌贴 10 cm', widthMm: 100, marginMm: 6, limit: 1200, desc: '贴在货架或收银台' },
  { id: 'a5', name: '海报 A5', widthMm: 148, marginMm: 10, limit: 1200, desc: '竖版，适合门店海报位' },
  { id: 'tag', name: '价签 5 cm', widthMm: 50, marginMm: 4, limit: 800, desc: '贴在商品旁，码要小' },
]

const LINES = [
  { id: 'l1', text: '扫一扫，看配料、营养与逐条依据' },
  { id: 'l2', text: '配料、营养成分与致敏提示都在这里' },
  { id: 'l3', text: '企业自查公示，以包装实物为准' },
  { id: 'l4', text: '想核对包装上的说法，可以从这里开始' },
]

const PX_PER_MM = 8

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('二维码图片读取失败'))
    img.src = src
  })
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    const next = line + ch
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

async function drawPoster(opts: {
  format: (typeof FORMATS)[number]
  shop: string
  name: string
  line: string
  qr: string
  foot: string
  date: string
}): Promise<string> {
  const { format, shop, name, line, qr, foot, date } = opts
  const W = Math.round(format.widthMm * PX_PER_MM)
  const pad = Math.round(W * 0.06)
  const serif = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif'
  const sans = '"Noto Sans SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif'

  const bandH = Math.round(W * (format.id === 'tag' ? 0.16 : 0.12))
  const qrSize = Math.round((format.widthMm - format.marginMm * 2) * PX_PER_MM)
  const nameSize = Math.round(W * (format.id === 'tag' ? 0.075 : 0.055))
  const lineSize = Math.round(W * (format.id === 'tag' ? 0.05 : 0.035))
  const footSize = Math.max(10, Math.round(W * 0.026))

  const probe = document.createElement('canvas')
  const pctx = probe.getContext('2d')
  if (!pctx) throw new Error('这个浏览器不允许绘图，导出不了图片')
  pctx.font = `600 ${nameSize}px ${serif}`
  const nameLines = wrapText(pctx, name, W - pad * 2)
  pctx.font = `400 ${lineSize}px ${sans}`
  const lineLines = wrapText(pctx, line, W - pad * 2)
  pctx.font = `400 ${footSize}px ${sans}`
  const footLines = wrapText(pctx, `${foot} 生成日期 ${date}`, W - pad * 2)

  const H = bandH + pad + nameLines.length * (nameSize + 8) + 8 + lineLines.length * (lineSize + 6) + pad + qrSize + pad + footLines.length * (footSize + 5) + pad

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('这个浏览器不允许绘图，导出不了图片')

  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#4F6B4A'
  ctx.fillRect(0, 0, W, bandH)
  ctx.strokeStyle = '#1F2420'
  ctx.lineWidth = 3
  ctx.strokeRect(1.5, 1.5, W - 3, H - 3)
  ctx.beginPath()
  ctx.moveTo(0, bandH)
  ctx.lineTo(W, bandH)
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#FFFDF8'
  ctx.font = `600 ${Math.round(bandH * 0.42)}px ${serif}`
  const shopText = shop.trim() || '商家自查公示'
  ctx.fillText(shopText.length > 14 ? `${shopText.slice(0, 14)}…` : shopText, W / 2, bandH * 0.64)

  let y = bandH + pad
  ctx.fillStyle = '#1F2420'
  ctx.font = `600 ${nameSize}px ${serif}`
  for (const l of nameLines) {
    ctx.fillText(l, W / 2, y + nameSize)
    y += nameSize + 8
  }
  y += 8
  ctx.fillStyle = '#57534A'
  ctx.font = `400 ${lineSize}px ${sans}`
  for (const l of lineLines) {
    ctx.fillText(l, W / 2, y + lineSize)
    y += lineSize + 6
  }
  y += pad

  const img = await loadImage(qr)
  const x = Math.round((W - qrSize) / 2)
  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect(x - 6, y - 6, qrSize + 12, qrSize + 12)
  ctx.strokeStyle = '#1F2420'
  ctx.lineWidth = 2
  ctx.strokeRect(x - 6, y - 6, qrSize + 12, qrSize + 12)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, x, y, qrSize, qrSize)
  y += qrSize + pad

  ctx.fillStyle = '#8A8377'
  ctx.font = `400 ${footSize}px ${sans}`
  for (const l of footLines) {
    ctx.fillText(l, W / 2, y + footSize)
    y += footSize + 5
  }

  return canvas.toDataURL('image/png')
}

export default function QrKitPage() {
  const { id, setId, product, business } = useMerchantProduct()
  const [format, setFormat] = useState<FormatId>('table')
  const [shop, setShop] = useState(() => business?.shopName ?? '')
  const [lineId, setLineId] = useState(LINES[0].id)
  const [qr, setQr] = useState('')
  const [qrErr, setQrErr] = useState('')
  const [exportErr, setExportErr] = useState('')
  const [exporting, setExporting] = useState('')
  const [storageOk] = useState(() => storageAvailable())

  const pub = product?.public
  const url = pub ? publicUrl(pub.d) : ''

  useEffect(() => {
    if (!url) {
      setQr('')
      return
    }
    let alive = true
    QRCode.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1F2420', light: '#FFFDF8' } })
      .then((d) => {
        if (alive) {
          setQr(d)
          setQrErr('')
        }
      })
      .catch((e: unknown) => {
        if (alive) setQrErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      alive = false
    }
  }, [url])

  const scan = useMemo(() => {
    if (!url || !pub) return null
    try {
      const code = QRCode.create(url, { errorCorrectionLevel: 'M' })
      const size = code.modules.size
      return {
        version: code.version,
        size,
        formats: FORMATS.map((f) => {
          const printable = f.widthMm - f.marginMm * 2
          const moduleMm = printable / size
          const tooLong = pub.length > f.limit
          const state: 'ok' | 'small' | 'bad' = moduleMm >= 0.4 ? 'ok' : moduleMm >= 0.33 ? 'small' : 'bad'
          return { ...f, moduleMm, tooLong, state, usable: state !== 'bad' && !tooLong }
        }),
      }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [url, pub])

  const line = LINES.find((l) => l.id === lineId)?.text ?? LINES[0].text
  const generatedAt = pub ? new Date(pub.generatedAt).toLocaleDateString('zh-CN') : ''

  const exportPng = async (f: (typeof FORMATS)[number]) => {
    if (!qr || !product) return
    try {
      setExportErr('')
      setExporting(f.id)
      const data = await drawPoster({ format: f, shop, name: product.name, line, qr, foot: COPY.publicDisclaimer, date: generatedAt })
      const a = document.createElement('a')
      a.href = data
      a.download = `${product.name}-${f.name.replace(/\s/g, '')}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (e) {
      setExportErr(e instanceof Error ? e.message : String(e))
    } finally {
      setExporting('')
    }
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">公示</span>
          <h1>二维码物料</h1>
        </header>
        <Card>
          <ErrorState title="数据存储不可用" text="浏览器禁用了站点存储，读不到产品档案与公示码。" onRetry={() => window.location.reload()} retryLabel="重新加载" />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">公示</span>
          <h1>二维码物料</h1>
          <p className="lead">先建产品档案、生成公示码，再来做物料。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="物料上的二维码来自公示载荷，没有档案就没有码。"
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
        <span className="tag tag--ochre">公示</span>
        <h1>二维码物料</h1>
        <p className="lead">桌贴、海报、价签三种版式。内容改一下，预览立刻跟着变。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <Notice tone="ochre">二维码是生成时的数据快照，改版后需重新生成并重新印刷。</Notice>

      {!pub ? (
        <Card className="stack stack--sm">
          <EmptyState
            art="frame"
            title="这件产品还没生成公示码"
            text="物料导出已禁用：没有公示载荷就没有可扫的码。先去公示页生成。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/merchant/public">
                去生成公示码
              </Link>
            }
          />
          <p className="tiny">生成前需要先清掉“必改”的项。</p>
        </Card>
      ) : null}

      {qrErr ? (
        <Card>
          <ErrorState title="二维码没画出来" text="载荷太长或浏览器不支持。可以在公示页重新生成后再试。" onRetry={() => window.location.reload()} retryLabel="重试" detail={qrErr} />
        </Card>
      ) : null}

      {pub ? (
        <>
          <Card className="card--sunken">
            <div className="mascot-slot">
              <div style={{ flex: 'none', width: 88 }}>
                <Mascot pose="card" size={88} />
              </div>
              <div className="bubble" style={{ marginBottom: 10 }}>
                载荷 {pub.length} 字符
                {pub.length <= 800 ? '，5 cm 价签也放得下。' : pub.length <= 1200 ? '，A5 与桌贴可用；5 cm 价签建议换大字版。' : '，超出建议容量，先精简内容。'}
              </div>
            </div>
          </Card>

          <Section title="内容" sub="店名与一句话只用于物料，不改商家资料">
            <Card className="stack">
              <Field label="店名" htmlFor="kit-shop" hint="默认取商家资料里的店名；留空则显示“商家自查公示”">
                <input id="kit-shop" className="input" maxLength={20} value={shop} onChange={(e) => setShop(e.target.value)} />
              </Field>
              <Field label="一句话" htmlFor="kit-line" hint="从预设文案里选一句，随二维码一起展示">
                <select id="kit-line" className="select" value={lineId} onChange={(e) => setLineId(e.target.value)}>
                  {LINES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.text}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="m-rows">
                <div className="m-rowline">
                  <span className="m-rowline__k">二维码内容</span>
                  <span className="m-rowline__v m-break" style={{ fontSize: 12 }}>
                    {url}
                  </span>
                </div>
                <div className="m-rowline">
                  <span className="m-rowline__k">生成日期</span>
                  <span className="m-rowline__v">{generatedAt}</span>
                </div>
                <div className="m-rowline">
                  <span className="m-rowline__k">载荷版本</span>
                  <span className="m-rowline__v">v{pub.version}</span>
                </div>
              </div>
              {pub.trimmed.length ? <p className="tiny">生成时已裁剪：{pub.trimmed.join('、')}。</p> : null}
            </Card>
          </Section>

          <Section title="版式与可扫性" sub="导出前先看模块边长：小于 0.4 mm 手机容易扫不出来">
            {scan && 'error' in scan ? (
              <Card>
                <ErrorState title="可扫性校验没跑成" text="二维码内容无法解析。回公示页重新生成后再试。" onRetry={() => window.location.reload()} retryLabel="重试" detail={scan.error} />
              </Card>
            ) : scan ? (
              <Card className="stack stack--sm">
                <div className="m-scroll">
                  <table className="gridtable">
                    <thead>
                      <tr>
                        <th>版式</th>
                        <th className="num">幅面</th>
                        <th className="num">字符上限</th>
                        <th className="num">当前字符</th>
                        <th className="num">模块边长</th>
                        <th>结论</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scan.formats.map((f) => (
                        <tr key={f.id}>
                          <td>{f.name}</td>
                          <td className="num">{f.widthMm} mm</td>
                          <td className="num">{f.limit}</td>
                          <td className="num">{pub.length}</td>
                          <td className="num">{f.moduleMm.toFixed(2)} mm</td>
                          <td>
                            {f.tooLong ? (
                              <span className="tag tag--ochre">超出字符上限</span>
                            ) : f.state === 'ok' ? (
                              <span className="tag tag--moss">可扫</span>
                            ) : f.state === 'small' ? (
                              <span className="tag tag--stone">偏小，建议换大版式</span>
                            ) : (
                              <span className="tag tag--ochre">太小，扫不出</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="tiny">
                  符号版本 {scan.version}，{scan.size} × {scan.size} 个模块，纠错等级 M。模块边长 = 可印宽度 ÷ 模块数。
                </p>
              </Card>
            ) : null}
          </Section>

          <Section title="预览与导出" sub="导出物固定带公示声明与生成日期">
            <div className="stack stack--sm" style={{ marginBottom: 'var(--sp-4)' }}>
              <Segmented value={format} options={FORMATS.map((f) => ({ value: f.id, label: f.name }))} onChange={setFormat} ariaLabel="选择版式" />
              <p className="tiny">三种版式都按当前内容实时预览；选中的版式会标出来。</p>
            </div>
            <div className="grid grid--3" style={{ alignItems: 'start' }}>
              {FORMATS.map((f) => {
                const s = scan?.formats?.find((x) => x.id === f.id) ?? null
                const usable = s ? s.usable : false
                return (
                  <div key={f.id} className="stack stack--sm">
                    <div className="row row--between">
                      <strong>{f.name}</strong>
                      {format === f.id ? <span className="tag tag--moss">当前版式</span> : <span className="tiny">{f.desc}</span>}
                    </div>
                    <div className={`m-poster${f.id === 'a5' ? ' m-poster--a5' : f.id === 'tag' ? ' m-poster--tag' : ''}`}>
                      <div className="m-poster__band">{shop.trim() || '商家自查公示'}</div>
                      <p style={{ fontWeight: 600, wordBreak: 'break-word' }}>{product.name}</p>
                      <p className="tiny" style={{ marginBottom: 10 }}>
                        {line}
                      </p>
                      <div className="m-qrbox" style={{ width: f.id === 'tag' ? 132 : f.id === 'a5' ? 220 : 190 }}>
                        {qr ? <img src={qr} alt="公示页二维码" /> : <Skeleton h={160} w={160} />}
                      </div>
                      <p className="m-poster__foot">
                        {COPY.publicDisclaimer}
                        <br />
                        生成日期 {generatedAt}
                      </p>
                      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }} aria-hidden="true">
                        <Mascot pose="hang" size={f.id === 'tag' ? 34 : 46} sticker={false} />
                      </div>
                    </div>
                    <button type="button" className="btn btn--soft btn--sm" disabled={!usable || !qr || exporting === f.id} onClick={() => exportPng(f)}>
                      <Icon name="download" size={16} />
                      {exporting === f.id ? '正在导出…' : usable ? '导出 PNG' : '这一版不建议导出'}
                    </button>
                    {!usable && s ? (
                      <p className="tiny">{s.tooLong ? `载荷 ${pub.length} 字符，超过这一版的 ${s.limit} 字符上限。` : `模块边长只有 ${s.moduleMm.toFixed(2)} mm，请换大版式。`}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
            {exportErr ? <p className="field__error">{exportErr}</p> : null}
            <p className="tiny">导出前请用手机实际扫一次预览码；印刷后油墨扩散也会影响识别。</p>
          </Section>
        </>
      ) : null}

      <Card className="stack stack--sm">
        <p className="tiny">
          <SourceBadge kind="merchant" /> {COPY.merchantSelf}
        </p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
