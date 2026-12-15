import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { NutritionTable } from '../../components/domain'
import { Icon, OUTCOME_LABEL } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { ProductPicker } from '../../components/merchant'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, Section, SourceBadge } from '../../components/ui'
import { basisText, evaluateProduct, splitClaimsByRule } from '../../lib/engine'
import { listVersions, productToData, upsertProduct, type MerchantProduct, type ProductVersion } from '../../lib/models'
import { allergenById } from '../../lib/seed'
import { storageAvailable } from '../../lib/store'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 版本历史 `/merchant/history`（09 §3.13）
 * 时间线（版本号、时间、修改者、变更摘要）→ 版本对比（字段级）→ 快照回看 → 回滚（生成新版本，不覆盖）
 */

const NUTRIENT_KEYS: { key: string; label: string }[] = [
  { key: 'energyKcal', label: '能量（kcal）' },
  { key: 'protein', label: '蛋白质（g）' },
  { key: 'fat', label: '脂肪（g）' },
  { key: 'saturatedFat', label: '饱和脂肪（g）' },
  { key: 'transFat', label: '反式脂肪（g）' },
  { key: 'carb', label: '碳水化合物（g）' },
  { key: 'sugar', label: '糖（g）' },
  { key: 'fiber', label: '膳食纤维（g）' },
  { key: 'sodium', label: '钠（mg）' },
  { key: 'cholesterol', label: '胆固醇（mg）' },
]

function text(v: unknown): string {
  if (v === null || v === undefined || v === '') return '未标示'
  return String(v)
}

function diffSnapshots(a: MerchantProduct, b: MerchantProduct): { field: string; before: string; after: string }[] {
  const out: { field: string; before: string; after: string }[] = []
  const push = (field: string, before: unknown, after: unknown) => {
    const x = text(before)
    const y = text(after)
    if (x !== y) out.push({ field, before: x, after: y })
  }
  push('名称', a.name, b.name)
  push('规格', a.spec, b.spec)
  push('品类', a.category, b.category)
  push('标示基准', basisText(productToData(a)), basisText(productToData(b)))
  push('净含量', a.basis.netContent ? `${a.basis.netContent} ${a.basis.netUnit === 'ml' ? 'mL' : 'g'}` : '', b.basis.netContent ? `${b.basis.netContent} ${b.basis.netUnit === 'ml' ? 'mL' : 'g'}` : '')
  push('配料表', a.ingredientsText, b.ingredientsText)
  push('声称', a.claims.map((c) => c.text).join('、'), b.claims.map((c) => c.text).join('、'))
  push(
    '致敏声明',
    a.allergenDeclared.map((id) => allergenById.get(id)?.name ?? id).join('、'),
    b.allergenDeclared.map((id) => allergenById.get(id)?.name ?? id).join('、'),
  )
  for (const k of NUTRIENT_KEYS) {
    push(k.label, (a.nutrition as Record<string, unknown>)[k.key], (b.nutrition as Record<string, unknown>)[k.key])
  }
  push('公示状态', a.public ? `已生成（${new Date(a.public.generatedAt).toLocaleDateString('zh-CN')}）` : '未生成', b.public ? `已生成（${new Date(b.public.generatedAt).toLocaleDateString('zh-CN')}）` : '未生成')
  push('预设问答', (a.faq ?? []).length, (b.faq ?? []).length)
  return out
}

function summaryOf(versions: ProductVersion[], index: number): string {
  const cur = versions[index]
  const prev = versions[index + 1]
  if (!prev) return '第一个版本'
  const diff = diffSnapshots(prev.snapshot, cur.snapshot)
  if (!diff.length) return '与上一版相同'
  const names = diff.slice(0, 4).map((d) => d.field)
  return `改了 ${diff.length} 项：${names.join('、')}${diff.length > 4 ? '…' : ''}`
}

export default function HistoryPage() {
  const { id, setId, product, business, refresh } = useMerchantProduct()
  const [viewId, setViewId] = useState<string>('')
  const [leftId, setLeftId] = useState<string>('')
  const [rightId, setRightId] = useState<string>('')
  const [notice, setNotice] = useState('')
  const [storageOk] = useState(() => storageAvailable())

  const built = useMemo(() => {
    if (!product) return null
    try {
      const all = listVersions(product.id).sort((a, b) => b.version - a.version)
      const items = all.map((v, i) => ({ v, summary: summaryOf(all, i) }))
      const view = all.find((v) => v.id === viewId) ?? all[0]
      const left = all.find((v) => v.id === leftId) ?? all[1] ?? all[0]
      const right = all.find((v) => v.id === rightId) ?? all[0]
      const viewData = view ? productToData(view.snapshot, business) : null
      const viewEval = viewData ? evaluateProduct(viewData) : null
      const diff = left && right ? diffSnapshots(left.snapshot, right.snapshot) : []
      return { all, items, view, viewData, viewEval, left, right, diff }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [product, business, viewId, leftId, rightId])

  const rollback = (v: ProductVersion) => {
    if (!product) return
    const s = v.snapshot
    const saved = upsertProduct({
      id: s.id,
      name: s.name,
      spec: s.spec,
      category: s.category,
      basis: s.basis,
      nutrition: s.nutrition,
      ingredientsText: s.ingredientsText,
      claims: s.claims,
      allergenDeclared: s.allergenDeclared,
      faq: s.faq,
      note: s.note,
      public: s.public,
    })
    setNotice(
      `已回滚到 v${v.version} 的内容，并保存为新的 v${saved.version}。历史版本都还在。${
        s.public ? '回滚后的档案带着旧公示码，旧码仍可解码；改版后需要重新生成并重印。' : ''
      }`,
    )
    refresh()
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>版本历史</h1>
        </header>
        <Card>
          <ErrorState title="数据存储不可用" text="浏览器禁用了站点存储，读不到版本记录。" onRetry={() => window.location.reload()} retryLabel="重新加载" />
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
          <h1>版本历史</h1>
          <p className="lead">先建一个产品档案，每次保存都会留一条版本。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <EmptyState
            art="shelf"
            title="还没有产品档案"
            text="版本记录跟着产品走，没有档案就没有版本。"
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

  if (!built || 'error' in built) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>版本历史</h1>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <ErrorState
            title="版本记录读不出来"
            text="存储里的版本数据可能损坏了。可以先导出备份，再清掉这条产品的历史。"
            onRetry={() => window.location.reload()}
            retryLabel="重新读取"
            detail={built && 'error' in built ? built.error : undefined}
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
        <h1>版本历史</h1>
        <p className="lead">每次保存与生成公示码都会留一条。回滚会生成新版本，不会覆盖历史。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      {notice ? <Notice tone="moss">{notice}</Notice> : null}

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="sit" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {built.all.length > 1 ? `一共 ${built.all.length} 个版本。点任意一条都能回看当时的档案。` : '目前只有 1 个版本，再保存一次就能对比了。'}
          </div>
        </div>
      </Card>

      {built.all.length < 2 ? (
        <Card>
          <EmptyState
            art="shelf"
            title="尚无历史版本"
            text="只有 1 个版本时没有可对比的历史。回档案改一处再保存，就会多一个版本。"
            actions={
              <Link className="btn btn--primary btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                去改一处
              </Link>
            }
          />
        </Card>
      ) : null}

      {/* ---------- 时间线 ---------- */}
      <Section title="时间线" sub="修改者一栏：以当前商家账号记录每次操作">
        {built.items.length ? (
          <div className="timeline">
            {built.items.map(({ v, summary }) => (
              <div key={v.id} className="timeline__item">
                <Card className="card--flat stack stack--sm">
                  <div className="row row--between">
                    <strong className="num">v{v.version}</strong>
                    <span className="tiny">{new Date(v.at).toLocaleString('zh-CN')}</span>
                  </div>
                  <p className="muted">{summary}</p>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="tag tag--stone">修改者：当前账号</span>
                    {v.snapshot.public ? <span className="tag tag--moss">含公示码</span> : <span className="tag tag--plain">未公示</span>}
                    <span className="tag tag--plain">{v.snapshot.claims.length} 条声称</span>
                  </div>
                  <div className="btn-row">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setViewId(v.id)}>
                      <Icon name="eye" size={16} />
                      回看这一版
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => rollback(v)}>
                      <Icon name="history" size={16} />
                      回滚到这一版
                    </button>
                  </div>
                </Card>
              </div>
            ))}
          </div>
        ) : (
          <Card>
            <p className="muted">这个产品还没有版本记录。保存一次档案就会生成 v1。</p>
          </Card>
        )}
      </Section>

      {/* ---------- 版本对比 ---------- */}
      {built.all.length >= 2 ? (
        <Section title="版本对比" sub="字段级差异：左边是旧版，右边是新版">
          <Card className="stack">
            <div className="grid grid--2">
              <label className="field">
                <span className="field__label">旧版</span>
                <select className="select" value={built.left?.id ?? ''} onChange={(e) => setLeftId(e.target.value)}>
                  {built.all.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version} · {new Date(v.at).toLocaleString('zh-CN')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">新版</span>
                <select className="select" value={built.right?.id ?? ''} onChange={(e) => setRightId(e.target.value)}>
                  {built.all.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version} · {new Date(v.at).toLocaleString('zh-CN')}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {built.left && built.right && built.left.id === built.right.id ? (
              <p className="muted">左右选的是同一个版本。</p>
            ) : built.diff.length ? (
              <div>
                <div className="m-diff" style={{ borderBottom: '1px solid var(--ink-16)' }}>
                  <span className="m-diff__f">字段</span>
                  <span className="tiny">v{built.left?.version}</span>
                  <span className="tiny">v{built.right?.version}</span>
                </div>
                {built.diff.map((d) => (
                  <div key={d.field} className="m-diff">
                    <span className="m-diff__f">{d.field}</span>
                    <span className="m-diff__a">{d.before}</span>
                    <span className="m-diff__b">{d.after}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">这两个版本的内容完全一致。</p>
            )}
          </Card>
        </Section>
      ) : null}

      {/* ---------- 快照回看 ---------- */}
      {built.view && built.viewData && built.viewEval ? (
        <Section title={`快照回看 · v${built.view.version}`} sub={`保存于 ${new Date(built.view.at).toLocaleString('zh-CN')}`}>
          <Card className="stack">
            <div className="row row--between">
              <strong className="card__title">{built.view.snapshot.name}</strong>
              <SourceBadge kind="merchant" />
            </div>
            <div className="m-rows">
              <div className="m-rowline">
                <span className="m-rowline__k">规格 / 品类</span>
                <span className="m-rowline__v">
                  {built.view.snapshot.spec || '未标示'} · {built.view.snapshot.category || '未标示'}
                </span>
              </div>
              <div className="m-rowline">
                <span className="m-rowline__k">标示基准</span>
                <span className="m-rowline__v">{basisText(built.viewData)}</span>
              </div>
              <div className="m-rowline">
                <span className="m-rowline__k">配料表</span>
                <span className="m-rowline__v m-break">{built.view.snapshot.ingredientsText || '未提供'}</span>
              </div>
              <div className="m-rowline">
                <span className="m-rowline__k">致敏声明</span>
                <span className="m-rowline__v">
                  {built.view.snapshot.allergenDeclared.length ? built.view.snapshot.allergenDeclared.map((x) => allergenById.get(x)?.name ?? x).join('、') : '未声明'}
                </span>
              </div>
              <div className="m-rowline">
                <span className="m-rowline__k">公示码</span>
                <span className="m-rowline__v">
                  {built.view.snapshot.public ? `已生成 · ${new Date(built.view.snapshot.public.generatedAt).toLocaleString('zh-CN')}` : '未生成'}
                </span>
              </div>
            </div>

            <div className="stack stack--sm">
              <strong>当时声称的判定</strong>
              {(() => {
                const { ruled, unruled } = splitClaimsByRule(built.viewEval.claims)
                if (ruled.length) {
                  return (
                    <>
                      {ruled.map((c) => (
                        <div key={c.claimText} className="m-rowline">
                          <span className="m-rowline__k">{c.claimText}</span>
                          <span className="m-rowline__v">{OUTCOME_LABEL[c.current.status]}</span>
                        </div>
                      ))}
                      {unruled.length ? (
                        <p className="tiny" style={{ margin: 0 }}>
                          另有 {unruled.length} 条宣传语暂未收录到核对规则：{unruled.map((c) => c.claimText).join('、')}。
                        </p>
                      ) : null}
                    </>
                  )
                }
                if (unruled.length) {
                  return (
                    <p className="tiny" style={{ margin: 0 }}>
                      这一版有 {unruled.length} 条宣传语暂未收录到核对规则，只记录原文：{unruled.map((c) => c.claimText).join('、')}。
                    </p>
                  )
                }
                return <p className="muted">这一版没有声称。</p>
              })()}
            </div>

            <NutritionTable product={built.viewData} evaluation={built.viewEval} mode="per100" />
            <p className="tiny">快照按当前规则库重新判定，用于回看当时的内容；最新结论以最新记录为准。</p>
          </Card>
        </Section>
      ) : null}

      <div className="btn-row">
        <Link className="btn btn--soft" to={`/merchant/products/new?id=${product.id}`}>
          去改档案
        </Link>
        <Link className="btn btn--ghost" to="/merchant/export">
          导出备份
        </Link>
      </div>

      <Card className="stack stack--sm">
        <p className="tiny">版本记录保存在你的个人空间，最多保留 200 条。更换设备前可先导出备份。</p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
