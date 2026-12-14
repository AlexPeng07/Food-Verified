import { useMemo, useState } from 'react'
import '../../styles/admin.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { additives, additivesNote, ingredients, labelFixtures, manifest, standards } from '../../lib/seed'
import { readKV, writeKV } from '../../lib/store'
import { evaluateProduct } from '../../lib/engine'
import { demoProducts } from '../../lib/seed'

type Kind = 'fixture' | 'additive' | 'ingredient'

const KINDS: { id: Kind; label: string; desc: string; available: boolean }[] = [
  { id: 'fixture', label: '合成标签图 + 真值字段', desc: `${labelFixtures.length} 张合成示例，含真实字段与预期结论`, available: true },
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

/**
 * 数据导入 /admin/import —— 选择类型 → 预览前 20 条 → 校验报告 → 确认写入本机
 */
export default function AdminImportPage() {
  const [kind, setKind] = useState<Kind>('fixture')
  const [step, setStep] = useState(0)
  const [done, setDone] = useState<string>('')
  const [logs, setLogs] = useState<ImportLog[]>(() => readKV<ImportLog[]>(LOG_KEY, []))

  const preview = useMemo(() => {
    if (kind === 'fixture') {
      return labelFixtures.map((f) => ({
        title: f.name,
        meta: `${f.basis} · ${f.claims.length} 条声称 · 图 ${f.front} / ${f.back}`,
        issues: [] as string[],
      }))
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
  }, [kind])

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
  }, [kind])

  const commit = () => {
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
    setDone(`已把 ${check.pass} 条记入本机导入日志。种子本身不变。`)
    setStep(0)
  }

  const steps = ['选择类型', '预览', '校验报告', '确认写入']
  const current = KINDS.find((k) => k.id === kind)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="数据导入"
        title="导入向导"
        lead="这一版没有接 Open Food Facts 与 GB 2760 的外部抓取，能导入的是种子里的合成示例与词条。导入只写本机日志，不改种子。"
        right={<span className="ad-badge ad-badge--draft">离线</span>}
      />

      <Card className="card--sunken">
        <div className="row" style={{ gap: 14 }}>
          <Mascot pose="card" size={84} />
          <div className="stack stack--sm" style={{ flex: 1 }}>
            <p className="muted">
              种子清单共 {manifest.files?.length ?? 24} 个文件。导入步骤：选类型 → 看前 20 条 → 看校验报告 → 确认。未通过校验的条目不写入。
            </p>
            <div className="row" style={{ gap: 8 }}>
              <span className="tag tag--moss">标准 {standards.length} 份</span>
              <span className="tag tag--plain">合成图 {labelFixtures.length} 张</span>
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
        <Section title="第一步：选择导入类型" sub="只有本机已有的种子可导入">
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
                    <SourceBadge kind="demo" />
                    {kind === k.id ? <span className="tag tag--moss">已选</span> : null}
                  </span>
                </span>
                <span className="m-option__text">{k.desc}</span>
              </button>
            ))}
            <Notice tone="sand">
              Open Food Facts 与 GB 2760 的在线抓取本轮未接入：没有可验证的接口凭据，也不编造抓取结果。
            </Notice>
            <button type="button" className="btn btn--primary btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>
              下一步：预览
            </button>
          </div>
        </Section>
      ) : null}

      {step === 1 ? (
        <Section title="第二步：预览前 20 条" sub={current?.label}>
          <div className="stack stack--sm">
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
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStep(0)}>
                上一步
              </button>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setStep(2)}>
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
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setStep(3)}>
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
            </p>
            <p className="tiny">{additivesNote}</p>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn--primary btn--sm" onClick={commit}>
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
