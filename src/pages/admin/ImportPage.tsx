import { useMemo, useState } from 'react'
import '../../styles/admin.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { additives, additivesNote, archiveProducts, demoProducts, ingredients, labelFixtures, manifest, standards } from '../../lib/seed'
import { readKV, writeKV } from '../../lib/store'
import { evaluateProduct } from '../../lib/engine'
import { pushHistory } from '../../lib/models'
import { isValidBarcode, lookupBarcode } from '../../lib/barcode'
import type { ProductData } from '../../lib/types'

type Kind = 'fixture' | 'archive' | 'off' | 'additive' | 'ingredient'

const SOURCE_OF_KIND: Record<Kind, SourceKind> = {
  fixture: 'demo',
  archive: 'provided',
  off: 'off',
  additive: 'ref',
  ingredient: 'ref',
}

const KINDS: { id: Kind; label: string; desc: string; available: boolean }[] = [
  { id: 'fixture', label: '合成标签图 + 真值字段', desc: `${labelFixtures.length} 张合成示例，含真实字段与预期结论`, available: true },
  { id: 'archive', label: '用户提供商品档案', desc: `${archiveProducts.length} 组商品图与标签图（按图转录、未检测、待复核）`, available: true },
  { id: 'off', label: 'Open Food Facts 单条条码', desc: '输入条码单条查询 OFF（ODbL），不批量抓取', available: true },
  { id: 'additive', label: 'GB 2760 解析结果', desc: `${additives.length} 条添加剂词条（含待复核）`, available: true },
  { id: 'ingredient', label: '配料词条', desc: `${ingredients.length} 条常见配料解释`, available: true },
]

interface ImportLog {
  id: string
  kind: Kind
  at: string
  count: number
  passed: number
  failed: number
}

const LOG_KEY = 'admin:import-logs'

function archiveIssues(p: ProductData): string[] {
  const issues: string[] = []
  if (!p.name?.trim()) issues.push('缺商品名')
  if (!p.category) issues.push('缺品类')
  if (!p.basis) issues.push('缺营养基准')
  if (!p.ingredientsText?.trim()) issues.push('缺配料表')
  if (!p.images?.front || !p.images?.back) issues.push('缺商品图或标签图')
  try {
    const ev = evaluateProduct(p)
    if (!p.claims.every((c) => ev.claims.some((e) => e.claimText === c.text))) issues.push('有声称未能评估')
  } catch {
    issues.push('规则引擎评估报错')
  }
  return issues
}

/**
 * 数据导入 /admin/import —— 选择类型 → 预览前 20 条 → 校验报告 → 确认写入本机
 */
export default function AdminImportPage() {
  const [kind, setKind] = useState<Kind>('fixture')
  const [step, setStep] = useState(0)
  const [done, setDone] = useState<string>('')
  const [logs, setLogs] = useState<ImportLog[]>(() => readKV<ImportLog[]>(LOG_KEY, []))
  const [offCode, setOffCode] = useState('')
  const [offSearched, setOffSearched] = useState('')
  const [offBusy, setOffBusy] = useState(false)
  const [offProduct, setOffProduct] = useState<ProductData | null>(null)
  const [offImage, setOffImage] = useState<string | undefined>(undefined)
  const [offError, setOffError] = useState('')

  const searchOff = async () => {
    const raw = offCode.trim()
    if (!isValidBarcode(raw)) {
      setOffError('条码应为 8–14 位纯数字。')
      setOffProduct(null)
      setOffImage(undefined)
      return
    }
    setOffError('')
    setOffBusy(true)
    setOffProduct(null)
    setOffImage(undefined)
    try {
      const res = await lookupBarcode(raw)
      if (!res.ok) {
        setOffError(
          res.reason === 'rate_limited'
            ? '查询太频繁，请稍后再试。'
            : res.reason === 'offline'
              ? '网络不可用，查询没发出去。'
              : res.reason === 'upstream'
                ? 'Open Food Facts 暂时连不上（可能超时或被限流）。'
                : '这次查询没成功。',
        )
        return
      }
      if (!res.found) {
        setOffError(`Open Food Facts 里没有条码 ${raw} 对应的商品（中国大陆商品覆盖很低）。`)
        return
      }
      setOffProduct(res.product)
      setOffImage(res.image)
      setOffSearched(raw)
    } catch {
      setOffError('这次查询没成功。')
    } finally {
      setOffBusy(false)
    }
  }

  const preview = useMemo(() => {
    if (kind === 'fixture') {
      return labelFixtures.map((f) => ({
        title: f.name,
        meta: `${f.basis} · ${f.claims.length} 条声称 · 图 ${f.front} / ${f.back}`,
        issues: [] as string[],
      }))
    }
    if (kind === 'archive') {
      return archiveProducts.map((p) => ({
        title: `${p.no ?? p.id} ${p.name}`,
        meta: `${p.brand ?? '未标品牌'} · ${p.category ?? '未标品类'} · ${p.claims.length} 条声称 · 图 ${p.images?.front ?? '缺'} / ${p.images?.back ?? '缺'}`,
        issues: archiveIssues(p),
      }))
    }
    if (kind === 'off') {
      return offProduct
        ? [
            {
              title: offProduct.name,
              meta: `条码 ${offSearched} · ${[offProduct.brand, offProduct.spec].filter(Boolean).join(' · ') || '未提供品牌规格'} · 营养字段 ${Object.keys(offProduct.nutrition).length} 项（缺失不补 0）`,
              issues: [] as string[],
            },
          ]
        : []
    }
    if (kind === 'additive') {
      return additives.map((a) => ({
        title: a.name,
        meta: `CNS ${a.cns} · ${a.functions.join('、')} · 第 ${a.page} 页`,
        issues: a.needsReview ? ['词条状态待复核，前台不展示'] : [],
      }))
    }
    return ingredients.map((i) => ({
      title: i.name,
      meta: `${i.category} · ${i.aliases.join('、') || '无别名'}`,
      issues: i.allergens.length ? [`映射到致敏类别：${i.allergens.join('、')}`] : [],
    }))
  }, [kind, offProduct, offSearched])

  const check = useMemo(() => {
    if (kind === 'fixture') {
      let ok = 0
      const problems: string[] = []
      for (const f of labelFixtures) {
        const p = demoProducts.find((x) => x.id === f.productId)
        if (!p) {
          problems.push(`${f.name}：找不到对应示例商品 ${f.productId}`)
          continue
        }
        const ev = evaluateProduct(p)
        const mismatch = p.claims.filter((c) => {
          const exp = p.expected?.[c.id ?? '']
          if (!exp) return false
          const got = ev.claims.find((x) => x.claimText === c.text)?.current.status
          return got !== exp.current
        })
        if (mismatch.length) problems.push(`${f.name}：${mismatch.length} 条声称结论与预期不一致`)
        else ok += 1
      }
      return { pass: ok, fail: labelFixtures.length - ok, problems }
    }
    if (kind === 'archive') {
      const failed = archiveProducts.filter((p) => archiveIssues(p).length > 0)
      return {
        pass: archiveProducts.length - failed.length,
        fail: failed.length,
        problems: failed.map((p) => `${p.no ?? p.id} ${p.name}：${archiveIssues(p).join('、')}`),
      }
    }
    if (kind === 'off') {
      if (!offProduct) return { pass: 0, fail: 1, problems: ['还没有查询到可预览的条码商品：请在“预览”步骤输入条码查询，或确认条码是否正确。'] }
      return { pass: 1, fail: 0, problems: [] as string[] }
    }
    if (kind === 'additive') {
      const pass = additives.filter((a) => !a.needsReview).length
      return {
        pass,
        fail: additives.length - pass,
        problems: additives.filter((a) => a.needsReview).map((a) => `${a.name}：词条待复核`),
      }
    }
    const pass = ingredients.length
    return { pass, fail: 0, problems: [] as string[] }
  }, [kind, offProduct])

  const commit = () => {
    if (kind === 'off' && !offProduct) {
      setDone('还没有查询到条码商品，先返回预览步骤查询。')
      return
    }
    if (kind === 'off' && offProduct) pushHistory(offProduct)
    const log: ImportLog = {
      id: `log-${Date.now().toString(36)}`,
      kind,
      at: new Date().toISOString(),
      count: preview.length,
      passed: check.pass,
      failed: check.fail,
    }
    const next = [log, ...logs].slice(0, 20)
    writeKV(LOG_KEY, next)
    setLogs(next)
    setDone(
      kind === 'off'
        ? `已把条码 ${offSearched} 的查询结果记入本机导入日志与历史记录。种子本身不变。`
        : `已把 ${check.pass} 条记入本机导入日志。种子本身不变。`,
    )
    setStep(0)
  }

  const steps = ['选择类型', '预览', '校验报告', '确认写入']
  const current = KINDS.find((k) => k.id === kind)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="数据导入"
        title="导入向导"
        lead={`支持导入种子里的合成示例、用户提供的 ${archiveProducts.length} 组商品档案（按图转录）、配料/添加剂词条，以及 Open Food Facts 单条条码查询（ODbL）。GB 2760 使用本地解析结果，无公开在线接口，不伪造在线抓取；导入只写本机日志（条码查询同时记入本机历史），不改种子。`}
        right={<span className="ad-badge ad-badge--draft">只写本机</span>}
      />

      <Card className="card--sunken">
        <div className="row" style={{ gap: 14 }}>
          <Mascot pose="card" size={84} />
          <div className="stack stack--sm" style={{ flex: 1 }}>
            <p className="muted">
              种子清单共 {manifest.files?.length ?? 0} 个文件。导入步骤：选类型 → 看前 20 条 → 看校验报告 → 确认。未通过校验的条目不写入。
            </p>
            <div className="row" style={{ gap: 8 }}>
              <span className="tag tag--moss">标准 {standards.length} 份</span>
              <span className="tag tag--plain">合成图 {labelFixtures.length} 张</span>
              <span className="tag tag--plain">用户提供档案 {archiveProducts.length} 组</span>
              <span className="tag tag--plain">档案合计 {archiveProducts.length + demoProducts.length} 件</span>
              <span className="tag tag--plain">添加剂 {additives.length} 条</span>
            </div>
          </div>
        </div>
      </Card>

      <div className="steps" aria-label="导入步骤">
        {steps.map((s, i) => (
          <span key={s} className={`steps__dot${i <= step ? ' is-on' : ''}`}>
            <span className="steps__num">{i + 1}</span>
            {s}
            {i < steps.length - 1 ? <span className="steps__line" aria-hidden="true" /> : null}
          </span>
        ))}
      </div>

      {step === 0 ? (
        <Section title="第一步：选择导入类型" sub="种子数据 + Open Food Facts 单条查询">
          <div className="stack stack--sm">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                className={`m-option${kind === k.id ? ' m-option--picked' : ''}`}
                aria-pressed={kind === k.id}
                onClick={() => setKind(k.id)}
              >
                <span className="m-option__head">
                  <strong>{k.label}</strong>
                  <span className="row" style={{ gap: 6 }}>
                    <SourceBadge kind={SOURCE_OF_KIND[k.id]} />
                    {kind === k.id ? <span className="tag tag--moss">已选</span> : null}
                  </span>
                </span>
                <span className="m-option__text">{k.desc}</span>
              </button>
            ))}
            <Notice tone="sand">
              Open Food Facts 只做单条条码查询（ODbL，可能缺失或过时，不批量抓取）；GB 2760 使用本地解析结果（无公开在线接口），不伪造在线抓取。
            </Notice>
            <button type="button" className="btn btn--primary btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>
              下一步：预览
            </button>
          </div>
        </Section>
      ) : null}

      {step === 1 ? (
        <Section title={kind === 'off' ? '第二步：查询并预览条码商品' : '第二步：预览前 20 条'} sub={current?.label}>
          <div className="stack stack--sm">
            {kind === 'off' ? (
              <Card className="stack">
                <Field label="商品条码" htmlFor="imp-off-code" hint="8–14 位数字；单条查询 Open Food Facts（ODbL），不批量抓取">
                  <input
                    id="imp-off-code"
                    className="input num"
                    inputMode="numeric"
                    value={offCode}
                    placeholder="如：3017620422003"
                    onChange={(e) => {
                      setOffCode(e.target.value)
                      setOffProduct(null)
                      setOffImage(undefined)
                      setOffError('')
                      setOffSearched('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void searchOff()
                      }
                    }}
                  />
                </Field>
                <div className="btn-row">
                  <button type="button" className="btn btn--primary btn--sm" disabled={offBusy} onClick={() => void searchOff()}>
                    {offBusy ? '查询中…' : '查询并预览'}
                  </button>
                </div>
                {offError ? <Notice tone="ochre">{offError}</Notice> : null}
                {offProduct ? (
                  <Card className="card--flat stack stack--sm">
                    <div className="row row--between">
                      <strong>{offProduct.name}</strong>
                      <SourceBadge kind="off" />
                    </div>
                    {offImage ? (
                      <img
                        src={offImage}
                        alt={`${offProduct.name} 包装图（Open Food Facts）`}
                        style={{
                          width: '100%',
                          maxWidth: 260,
                          maxHeight: 180,
                          objectFit: 'contain',
                          border: 'var(--stroke-1) solid var(--ink)',
                          borderRadius: 'var(--r-card)',
                        }}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none'
                        }}
                      />
                    ) : null}
                    <p className="muted">{[offProduct.brand, offProduct.spec].filter(Boolean).join(' · ') || '未提供品牌与规格'}</p>
                    <p className="tiny">{offProduct.note}</p>
                  </Card>
                ) : null}
              </Card>
            ) : null}
            {preview.length ? (
              <>
                <div className="ad-scroll">
                  <table className="ad-table">
                    <thead>
                      <tr>
                        <th className="num">#</th>
                        <th>名称</th>
                        <th>说明</th>
                        <th>备注</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.slice(0, 20).map((p, i) => (
                        <tr key={`${p.title}-${i}`}>
                          <td className="num">{i + 1}</td>
                          <td>{p.title}</td>
                          <td className="ad-note">{p.meta}</td>
                          <td>
                            {p.issues.length ? <span className="ad-badge ad-badge--draft">{p.issues[0]}</span> : <span className="ad-note">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="tiny">共 {preview.length} 条，这里只显示前 20 条。</p>
              </>
            ) : kind === 'off' ? (
              <p className="tiny">输入条码并查询后，会在这里显示单条预览。</p>
            ) : null}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStep(0)}>
                上一步
              </button>
              <button type="button" className="btn btn--primary btn--sm" disabled={kind === 'off' && !offProduct} onClick={() => setStep(2)}>
                下一步：校验
              </button>
            </div>
          </div>
        </Section>
      ) : null}

      {step === 2 ? (
        <Section title="第三步：校验报告" sub="通过 / 不通过与原因">
          <Card className="stack stack--sm">
            <div className="ad-stats">
              <div className="ad-stat ad-stat--moss">
                <span className="ad-stat__k">通过</span>
                <span className="ad-stat__v">{check.pass}</span>
                <span className="ad-stat__n">可写入本机日志</span>
              </div>
              <div className="ad-stat ad-stat--ochre">
                <span className="ad-stat__k">不通过</span>
                <span className="ad-stat__v">{check.fail}</span>
                <span className="ad-stat__n">跳过，并列出原因</span>
              </div>
            </div>
            {check.problems.length ? (
              <ul className="m-issues">
                {check.problems.slice(0, 12).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : (
              <Notice tone="moss">没有发现问题。</Notice>
            )}
            {check.problems.length > 12 ? <p className="tiny">另有 {check.problems.length - 12} 条未展开。</p> : null}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStep(1)}>
                上一步
              </button>
              <button type="button" className="btn btn--primary btn--sm" disabled={kind === 'off' && !offProduct} onClick={() => setStep(3)}>
                下一步：确认
              </button>
            </div>
          </Card>
        </Section>
      ) : null}

      {step === 3 ? (
        <Section title="第四步：确认写入" sub="只写本机，不改种子">
          <Card className="stack stack--sm">
            <p className="muted">
              将记录一次导入：类型「{current?.label}」，共 {preview.length} 条，通过 {check.pass} 条。
              {kind === 'off' ? ' 条码查询结果同时写入本机历史记录。' : ''}
            </p>
            {kind === 'off' && !offProduct ? <Notice tone="ochre">还没有查询到条码商品，请返回预览步骤查询。</Notice> : null}
            <p className="tiny">{additivesNote}</p>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" disabled={kind === 'off' && !offProduct} onClick={commit}>
                <Icon name="check" size={16} />
                确认写入本机
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStep(0)}>
                取消
              </button>
            </div>
            {done ? <Notice tone="moss">{done}</Notice> : null}
          </Card>
        </Section>
      ) : null}

      <Section title="导入日志" sub={`${logs.length} 条，只在本机`}>
        {logs.length ? (
          <div className="ad-scroll">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>类型</th>
                  <th className="num">条数</th>
                  <th className="num">通过</th>
                  <th className="num">跳过</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="num">{new Date(l.at).toLocaleString('zh-CN')}</td>
                    <td>{KINDS.find((k) => k.id === l.kind)?.label ?? l.kind}</td>
                    <td className="num">{l.count}</td>
                    <td className="num">{l.passed}</td>
                    <td className="num">{l.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card>
            <EmptyState
              art="board"
              title="还没有导入记录"
              text="按上面的向导走一遍，每次导入都会在这里留一条本机日志。"
              actions={
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setStep(0)}>
                  开始导入
                </button>
              }
            />
          </Card>
        )}
      </Section>

      <Card className="card--flat stack stack--sm">
        <p className="ad-note">导入不改变种子文件，也不影响前台判定结果。要更新种子需改代码并重跑测试。</p>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
