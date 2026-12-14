import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { ClauseCite, NutrientMeter } from '../../components/domain'
import { Icon } from '../../components/Icons'
import { Mascot, type MascotPose } from '../../components/Mascot'
import { FixCard, ProductPicker } from '../../components/merchant'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, Section, Segmented, SourceBadge } from '../../components/ui'
import { dataSourceLine } from '../../lib/copy'
import { KCAL_TO_KJ, NRV, NUTRIENT_UNIT, basisText, basisType, buildCitation, fmtNum, hasHydrogenatedOil, per100Nutrient, per100Text } from '../../lib/engine'
import { hasDraftRules, medians, mediansLicense, mediansNoteText } from '../../lib/seed'
import { readKV, storageAvailable, writeKV } from '../../lib/store'
import { useMerchantProduct } from '../../lib/useMerchantProduct'
import type { CategoryMedian } from '../../lib/types'

/**
 * 营养结构 `/merchant/check/nutrition`（09 §3.9）
 * NRV% 算术校验 → 六项指标与同类中位数 → 营养素密度 → 应标未标项（现行 / 新标两个视角）
 * 只做算术与对照，不出评分；未标示的项不补 0。
 */

/* ---------- 同类中位数的品类匹配（关键词命中即可，商家可手动改） ---------- */

const MEDIAN_RULES: { name: string; keys: string[] }[] = [
  { name: '婴幼儿食品', keys: ['婴', '幼儿'] },
  { name: '含酒精饮料', keys: ['酒', '啤酒', '白酒', '葡萄酒'] },
  { name: '乳类及制品', keys: ['乳', '奶', '酸奶', '奶粉', '奶酪'] },
  { name: '速食食品', keys: ['方便', '速食', '速冻', '预制', '即食'] },
  { name: '小吃、甜饼', keys: ['饼干', '糕', '面包', '蛋糕', '甜饼', '小吃', '点心', '月饼', '膨化'] },
  { name: '调味品类', keys: ['调味', '酱', '酱油', '醋', '味精', '鸡精', '汤料'] },
  { name: '鱼虾蟹贝类', keys: ['鱼', '虾', '蟹', '贝', '水产', '海产'] },
  { name: '禽肉类及制品', keys: ['鸡', '鸭', '鹅', '禽'] },
  { name: '蓄肉类及制品', keys: ['猪', '牛', '羊', '肉', '火腿', '肠', '培根'] },
  { name: '蛋类及制品', keys: ['蛋'] },
  { name: '菌藻类', keys: ['菌', '藻', '蘑菇'] },
  { name: '坚果、种子类', keys: ['坚果', '花生', '核桃', '杏仁', '籽'] },
  { name: '干豆类及制品', keys: ['豆'] },
  { name: '油脂', keys: ['油'] },
  { name: '糖、果脯和蜜饯、蜂蜜类', keys: ['糖', '蜜', '果脯', '蜜饯'] },
  { name: '蔬菜类及制品', keys: ['蔬菜', '菜'] },
  { name: '水果类及制品', keys: ['水果', '果'] },
  { name: '饮料类', keys: ['饮料', '饮品', '气泡水', '苏打', '茶', '咖啡', '果汁', '水'] },
]

function matchMedian(text: string): CategoryMedian | null {
  const t = (text || '').trim()
  if (!t) return null
  for (const rule of MEDIAN_RULES) {
    if (rule.keys.some((k) => t.includes(k))) {
      const hit = medians.find((c) => c.name === rule.name)
      if (hit) return hit
    }
  }
  return null
}

/* ---------- 六项指标 ---------- */

const SIX: { key: string; label: string; digits: number; medianOf: (m: CategoryMedian) => number | null }[] = [
  { key: 'energy', label: '能量', digits: 0, medianOf: (m) => m.energyKcal * KCAL_TO_KJ },
  { key: 'protein', label: '蛋白质', digits: 1, medianOf: (m) => m.protein },
  { key: 'fat', label: '脂肪', digits: 1, medianOf: (m) => m.fat },
  { key: 'carb', label: '碳水化合物', digits: 1, medianOf: (m) => m.carb },
  { key: 'sodium', label: '钠', digits: 0, medianOf: (m) => m.sodium },
  { key: 'sugar', label: '糖', digits: 1, medianOf: () => null },
]

/* ---------- 应标未标项 ---------- */

type ViewMode = 'both' | 'current' | 'next'

const LABEL_ROWS: { key: string; label: string; current: string; next: string; differs: boolean }[] = [
  { key: 'energy', label: '能量', current: '强制标示', next: '1+6 版式', differs: false },
  { key: 'protein', label: '蛋白质', current: '强制标示（核心营养素）', next: '1+6 版式', differs: false },
  { key: 'fat', label: '脂肪', current: '强制标示（核心营养素）', next: '1+6 版式', differs: false },
  { key: 'carb', label: '碳水化合物', current: '强制标示（核心营养素）', next: '1+6 版式', differs: false },
  { key: 'sodium', label: '钠', current: '强制标示（核心营养素）', next: '1+6 版式', differs: false },
  { key: 'saturatedFat', label: '饱和脂肪', current: '做对应含量声称时必须标示', next: '1+6 版式', differs: true },
  { key: 'sugar', label: '糖', current: '做对应含量声称时必须标示', next: '1+6 版式', differs: true },
  { key: 'transFat', label: '反式脂肪', current: '配料含氢化油脂时必须标示', next: '同现行口径，以官方文本为准', differs: false },
  { key: 'fiber', label: '膳食纤维', current: '非强制；作声称时标示', next: '非强制；作声称时标示', differs: false },
  { key: 'cholesterol', label: '胆固醇', current: '非强制；作声称时标示', next: '非强制；作声称时标示', differs: false },
]

const DENSITY: { key: string; label: string; unit: string; digits: number }[] = [
  { key: 'protein', label: '蛋白质', unit: 'g', digits: 1 },
  { key: 'fat', label: '脂肪', unit: 'g', digits: 1 },
  { key: 'carb', label: '碳水化合物', unit: 'g', digits: 1 },
  { key: 'fiber', label: '膳食纤维', unit: 'g', digits: 1 },
  { key: 'sodium', label: '钠', unit: 'mg', digits: 0 },
]

function pct(v: number | null, ref: number | null | undefined): number | null {
  if (v === null || !ref) return null
  return Math.round((v / ref) * 100)
}

export default function CheckNutritionPage() {
  const { id, setId, product, check } = useMerchantProduct()
  const [view, setView] = useState<ViewMode>('both')
  const [medianPick, setMedianPick] = useState<string>('auto')
  const [declared, setDeclared] = useState<Record<string, string>>({})
  const [storageOk] = useState(() => storageAvailable())

  const productId = product?.id ?? ''

  useEffect(() => {
    setDeclared(productId ? readKV<Record<string, string>>(`merchant:nrv:${productId}`, {}) : {})
  }, [productId])

  const built = useMemo(() => {
    if (!product || !check) return null
    try {
      const ev = check.evaluation
      const data = ev.product
      const per = per100Text(data)
      const serving = basisType(data) === 'serving'
      const noServingSize = serving && !data.basis.servingSize
      const hydro = hasHydrogenatedOil(data)

      const auto = matchMedian(data.category ?? '')
      const chosen = medianPick === 'auto' ? auto : medians.find((m) => String(m.code) === medianPick) ?? null

      const six = SIX.map((row) => {
        const value = per100Nutrient(data, row.key)
        const median = chosen ? row.medianOf(chosen) : null
        const ref = NRV[row.key] ?? null
        return {
          ...row,
          value,
          unit: NUTRIENT_UNIT[row.key],
          ref,
          percent: pct(value, ref),
          median,
          medianPercent: pct(median, ref),
        }
      })

      const nrv = ev.nrv.map((n) => {
        const raw = n.value !== null && n.nrv ? (n.value / n.nrv) * 100 : null
        return { ...n, raw }
      })

      const kcal100 = (() => {
        const kj = per100Nutrient(data, 'energy')
        return kj === null ? null : kj / KCAL_TO_KJ
      })()

      const density = DENSITY.map((d) => {
        const v = per100Nutrient(data, d.key)
        const out = v === null || kcal100 === null || kcal100 <= 0 ? null : (v / kcal100) * 100
        return { ...d, value: v, per100kcal: out }
      })

      const net = data.basis.netContent ?? null
      const netUnit = data.basis.netUnit === 'ml' ? 'mL' : 'g'
      const pack = SIX.map((row) => {
        const v = per100Nutrient(data, row.key)
        return { ...row, unit: NUTRIENT_UNIT[row.key], value: v === null || !net ? null : (v * net) / 100 }
      })

      const n = data.nutrition
      const p = n.protein ?? null
      const f = n.fat ?? null
      const c = n.carb ?? null
      const fb = n.fiber ?? 0
      const energyPartsOk = p !== null && f !== null && c !== null
      const kj = energyPartsOk ? p * 17 + f * 37 + c * 17 + fb * 8 : null

      return {
        ev,
        data,
        per,
        serving,
        noServingSize,
        hydro,
        auto,
        chosen,
        six,
        nrv,
        kcal100,
        density,
        net,
        netUnit,
        pack,
        energyPartsOk,
        energyParts: { p, f, c, fb },
        energyKj: kj,
        energyKcal: kj === null ? null : kj / KCAL_TO_KJ,
      }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [product, check, medianPick])

  const setDeclaredNrv = (key: string, raw: string) => {
    const next = { ...declared, [key]: raw }
    setDeclared(next)
    if (productId) writeKV(`merchant:nrv:${productId}`, next)
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">小工作台</span>
          <h1>营养结构</h1>
        </header>
        <Card>
          <ErrorState
            title="本机存储不可用"
            text="浏览器禁用了本地存储，读不到产品档案。可以换浏览器或开启存储后重试。"
            onRetry={() => window.location.reload()}
            retryLabel="重新加载"
          />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  if (!product || !check) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">小工作台</span>
          <h1>营养结构</h1>
          <p className="lead">先建一个产品档案，再来看 NRV%、同类中位数和应标未标项。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="照着标签填也能建档，拍照不是必须的。"
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                  建第一个档案
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/merchant">
                  回工作台
                </Link>
              </>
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
          <span className="tag tag--ochre">小工作台</span>
          <h1>营养结构</h1>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <ErrorState
            title="这一页没算出来"
            text="营养数据里有读不懂的字段。回档案里检查基准与数值后重试。"
            onRetry={() => window.location.reload()}
            retryLabel="重新计算"
            detail={built && 'error' in built ? built.error : undefined}
          />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  const fixes = check.fixes.filter((f) => f.area === 'nutrition')
  const kcal100 = built.kcal100
  const missingLabels = LABEL_ROWS.filter((r) => r.key !== 'transFat' && r.key !== 'fiber' && r.key !== 'cholesterol' && r.key !== 'saturatedFat' && r.key !== 'sugar' && per100Nutrient(built.data, r.key) === null).map((r) => r.label)
  const pose: MascotPose = check.counts.must > 0 ? 'alert' : missingLabels.length || built.noServingSize ? 'question' : 'magnifier'
  const citeMandatory = buildCitation('GB 28050—2011', '4.1')
  const citeTrans = buildCitation('GB 28050—2011', '4.4')
  const citeBasis = buildCitation('GB 28050—2011', '6.1')
  const citeNext = buildCitation('GB 28050—2025', '附录C 表C.1')

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">小工作台 · 营养</span>
        <h1>营养结构</h1>
        <p className="lead">只做算术与对照：NRV% 怎么算出来、和同类中位数差多少、哪些项该标没标。不出评分。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose={pose} size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {check.counts.must > 0
              ? `有 ${check.counts.must} 项必改，营养这一块占 ${fixes.filter((f) => f.level === 'must').length} 项。`
              : missingLabels.length
                ? `强制项里还缺${missingLabels.join('、')}，补上才能算 NRV%。`
                : built.noServingSize
                  ? '按份标示但没写每份的量，折算不到每 100 g(mL)。'
                  : '强制项齐了。下面每一行都能看到算式。'}
          </div>
        </div>
      </Card>

      {built.noServingSize ? (
        <Notice tone="ochre">
          按份标示但缺每份的量，所有数值都折算不到每 100 g(mL)。
          <Link to={`/merchant/products/new?id=${product.id}`} style={{ marginLeft: 8 }}>
            去补每份的量
          </Link>
        </Notice>
      ) : null}

      {/* ---------- 基准 ---------- */}
      <Section title="标示基准" sub="所有换算都从这一行出发">
        <Card className="stack stack--sm">
          <div className="m-rows">
            <div className="m-rowline">
              <span className="m-rowline__k">原始标示基准</span>
              <span className="m-rowline__v">{basisText(built.data)}</span>
            </div>
            <div className="m-rowline">
              <span className="m-rowline__k">对照口径</span>
              <span className="m-rowline__v">每 {built.per}</span>
            </div>
            <div className="m-rowline">
              <span className="m-rowline__k">净含量</span>
              <span className="m-rowline__v">
                {built.net ? (
                  `${built.net} ${built.netUnit}`
                ) : (
                  <>
                    未录入
                    <Link to={`/merchant/products/new?id=${product.id}`} style={{ marginLeft: 8 }}>
                      补录
                    </Link>
                  </>
                )}
              </span>
            </div>
          </div>
          <p className="tiny">换算依据：GB 28050—2011 6.1。用“份”标示时必须写明每份的量。</p>
          <ClauseCite cite={citeBasis} />
        </Card>
      </Section>

      {/* ---------- NRV% 算术校验 ---------- */}
      <Section title="NRV% 算术校验" sub="把包装上印的百分比填进来，和算出来的比一比">
        <Card className="stack">
          <div className="m-scroll">
            <table className="gridtable">
              <thead>
                <tr>
                  <th>项目</th>
                  <th className="num">每 {built.per}</th>
                  <th className="num">
                    NRV 参考值 <SourceBadge kind="ref" />
                  </th>
                  <th>算式</th>
                  <th className="num">算出</th>
                  <th className="num">包装印的</th>
                  <th>比对</th>
                </tr>
              </thead>
              <tbody>
                {built.nrv.map((n) => {
                  const raw = declared[n.key] ?? ''
                  const parsed = raw.trim() === '' ? null : Number(raw)
                  const valid = parsed !== null && !Number.isNaN(parsed)
                  const diff = valid && n.percent !== null ? parsed - n.percent : null
                  return (
                    <tr key={n.key}>
                      <td>{n.label}</td>
                      <td className="num">{n.value === null ? <span className="muted">未标示</span> : `${fmtNum(n.value, n.key === 'energy' || n.key === 'sodium' ? 0 : 1)} ${n.unit}`}</td>
                      <td className="num">{n.nrv === null ? '—' : `${n.nrv} ${n.unit}`}</td>
                      <td>
                        {n.raw === null ? (
                          <span className="tiny">缺标示值或参考值，算不出</span>
                        ) : (
                          <span className="num tiny">
                            {fmtNum(n.value, 2)} ÷ {n.nrv} × 100 = {n.raw.toFixed(1)}%
                          </span>
                        )}
                      </td>
                      <td className="num">{n.percent === null ? '—' : `${n.percent}%`}</td>
                      <td className="num">
                        <input
                          className="m-num-input"
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          aria-label={`${n.label}包装上印的 NRV%`}
                          value={raw}
                          onChange={(e) => setDeclaredNrv(n.key, e.target.value)}
                        />
                      </td>
                      <td>
                        {!valid ? (
                          <span className="tiny">填了才比对</span>
                        ) : n.percent === null ? (
                          <span className="tag tag--stone">无法比对</span>
                        ) : diff === null ? (
                          <span className="tiny">—</span>
                        ) : diff === 0 ? (
                          <span className="tag tag--moss">一致</span>
                        ) : (
                          <span className="tag tag--ochre">{diff > 0 ? `高 ${diff}` : `低 ${Math.abs(diff)}`} 个百分点</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="tiny">
            NRV% 按 GB 28050 附录 A 的参考值、以每 {built.per} 计算，结果四舍五入到整数。糖、反式脂肪没有 NRV 参考值，不算百分比。你填的数只留在这台设备上，不写进档案。
          </p>

          <div className="m-split">
            <div className="stack stack--sm">
              <strong>能量算术校验</strong>
              {built.energyPartsOk && built.energyKj !== null && built.energyKcal !== null ? (
                <>
                  <div className="m-formula">
                    蛋白质 {fmtNum(built.energyParts.p, 1)} × 17 + 脂肪 {fmtNum(built.energyParts.f, 1)} × 37 + 碳水 {fmtNum(built.energyParts.c, 1)} × 17 + 膳食纤维{' '}
                    {fmtNum(built.energyParts.fb, 1)} × 8 = {fmtNum(built.energyKj, 0)} kJ ÷ 4.184 ≈ {fmtNum(built.energyKcal, 0)} kcal
                  </div>
                  <p className="tiny">
                    标示 {built.ev.energyCheck?.labeledKcal ?? '未标示'} kcal
                    {built.ev.energyCheck?.deviation !== null && built.ev.energyCheck?.deviation !== undefined
                      ? ` · 偏差 ${(built.ev.energyCheck.deviation * 100).toFixed(0)}%`
                      : ''}
                    。按原始标示基准（{basisText(built.data)}）计算。
                  </p>
                  {built.ev.energyCheck?.tip ? <p className="change">{built.ev.energyCheck.tip}</p> : null}
                </>
              ) : (
                <p className="muted">缺蛋白质、脂肪或碳水化合物的标示值，能量算术校验做不了。</p>
              )}
            </div>
            <div className="stack stack--sm">
              <strong>和什么比</strong>
              <p className="tiny">能量折算系数：蛋白质 17 kJ/g、脂肪 37 kJ/g、碳水化合物 17 kJ/g、膳食纤维 8 kJ/g；1 kcal = 4.184 kJ。</p>
              <p className="tiny">偏差超过 20% 只给提示，不作判定：标签不写各配料用量，糖醇等因素也会让折算值偏低。</p>
            </div>
          </div>
        </Card>
      </Section>

      {/* ---------- 六项指标与同类中位数 ---------- */}
      <Section title="六项指标与同类中位数" sub="竖线是同类中位数占 NRV 的位置，只作对照">
        <Card className="stack">
          <div className="row" style={{ gap: 8 }}>
            <label className="field__label" htmlFor="median-pick">
              对照品类
            </label>
            <select id="median-pick" className="select" style={{ maxWidth: 320 }} value={medianPick} onChange={(e) => setMedianPick(e.target.value)}>
              <option value="auto">
                自动匹配：{built.auto ? built.auto.name : '未匹配到（请手动选）'}
              </option>
              {medians.map((m) => (
                <option key={m.code} value={String(m.code)}>
                  {m.name}（n={m.n}）
                </option>
              ))}
            </select>
            <SourceBadge kind="ref" />
          </div>

          {built.chosen ? (
            <div className="stack stack--sm">
              {built.six.map((row) => (
                <NutrientMeter
                  key={row.key}
                  label={row.label}
                  value={row.value}
                  unit={row.unit}
                  percent={row.percent}
                  median={row.medianPercent}
                />
              ))}
              <div className="m-scroll">
                <table className="gridtable">
                  <thead>
                    <tr>
                      <th>项目</th>
                      <th className="num">本品每 {built.per}</th>
                      <th className="num">同类中位数</th>
                      <th className="num">差值</th>
                      <th className="num">中位数占 NRV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {built.six.map((row) => {
                      const diff = row.value !== null && row.median !== null ? row.value - row.median : null
                      return (
                        <tr key={row.key}>
                          <td>{row.label}</td>
                          <td className="num">{row.value === null ? <span className="muted">未标示</span> : `${fmtNum(row.value, row.digits)} ${row.unit}`}</td>
                          <td className="num">
                            {row.median === null ? (
                              <span className="muted">{row.key === 'sugar' ? '该品类未提供' : '—'}</span>
                            ) : (
                              `${fmtNum(row.median, row.digits)} ${row.unit}`
                            )}
                          </td>
                          <td className="num">{diff === null ? '—' : `${diff > 0 ? '+' : ''}${fmtNum(diff, row.digits)} ${row.unit}`}</td>
                          <td className="num">{row.medianPercent === null ? '—' : `${row.medianPercent}%`}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="tiny">
                {built.chosen.name} · 样本 n={built.chosen.n} · 中位数按每 100 g 可食部，能量已折算为 kJ。{mediansNoteText}
              </p>
              <p className="tiny">{mediansLicense}</p>
            </div>
          ) : (
            <EmptyState
              art="board"
              title="没匹配到同类中位数"
              text="档案里的品类是商家自己填的，没有命中中位数表里的品类。手动选一个最接近的品类就能对照。"
              actions={
                <>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setMedianPick(String(medians[0].code))}>
                    用第一个品类试试
                  </button>
                  <Link className="btn btn--ghost btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                    去档案里改品类
                  </Link>
                </>
              }
            />
          )}
        </Card>
      </Section>

      {/* ---------- 营养素密度 ---------- */}
      <Section title="营养素密度" sub="每 100 kcal 里有多少，只做换算">
        <Card className="stack stack--sm">
          {kcal100 === null || kcal100 <= 0 ? (
            <p className="muted">缺能量标示值，算不出每 100 kcal 的口径。</p>
          ) : (
            <>
              <div className="m-tiles">
                {built.density.map((d) => (
                  <div key={d.key} className="m-tile">
                    <span className="m-tile__k">{d.label} / 100 kcal</span>
                    <span className="m-tile__v">{d.per100kcal === null ? '未标示' : `${fmtNum(d.per100kcal, d.digits)} ${d.unit}`}</span>
                    <span className="m-tile__n">
                      {d.value === null ? '标签未标示' : `${fmtNum(d.value, d.digits)} ${d.unit} ÷ ${kcal100.toFixed(0)} kcal × 100`}
                    </span>
                  </div>
                ))}
              </div>
              <p className="tiny">
                能量按每 {built.per} {kcal100.toFixed(0)} kcal 折算。密度只是换一种口径看同一个数，不表示高低好坏。
              </p>
            </>
          )}
        </Card>
      </Section>

      {/* ---------- 应标未标项 ---------- */}
      <Section title="应标未标项" sub="现行标准与 2025 新标分开看；新标只作改版预览">
        <Card className="stack">
          <Segmented
            value={view}
            options={[
              { value: 'both', label: '两个视角并排' },
              { value: 'current', label: '按现行标准' },
              { value: 'next', label: '按新标准' },
            ]}
            onChange={setView}
            ariaLabel="应标未标项的标准视角"
          />

          <div className="m-scroll">
            <table className="gridtable">
              <thead>
                <tr>
                  <th>项目</th>
                  {view !== 'next' ? <th>现行（GB 28050—2011）</th> : null}
                  {view !== 'current' ? <th>新标（2027-03-16 实施）</th> : null}
                  <th>本品</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {LABEL_ROWS.map((row) => {
                  const present = per100Nutrient(built.data, row.key) !== null
                  const note =
                    row.key === 'transFat'
                      ? built.hydro
                        ? `配料含“${built.hydro}”，触发标示义务`
                        : '配料未见氢化油脂'
                      : row.differs && view !== 'current'
                        ? '两个版本要求不同'
                        : built.noServingSize
                          ? '缺每份的量，无法折算'
                          : ''
                  return (
                    <tr key={row.key}>
                      <td>{row.label}</td>
                      {view !== 'next' ? <td>{row.current}</td> : null}
                      {view !== 'current' ? (
                        <td>
                          {row.next}
                          {row.differs ? <span className="tag tag--ochre" style={{ marginLeft: 6 }}>有变化</span> : null}
                        </td>
                      ) : null}
                      <td>
                        <span className={`tag ${present ? 'tag--moss' : 'tag--stone'}`}>{present ? '已标示' : '未标示'}</span>
                      </td>
                      <td>
                        <span className="tiny">{note}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="m-split m-split--even">
            {view !== 'next' ? (
              <div className="stack stack--sm">
                <strong>现行依据</strong>
                <ClauseCite cite={citeMandatory} />
                <ClauseCite cite={citeTrans} />
              </div>
            ) : null}
            {view !== 'current' ? (
              <div className="stack stack--sm">
                <strong>新标依据（未实施）</strong>
                <ClauseCite cite={citeNext} />
                <p className="tiny">
                  2025 版强制标示项的逐条条款尚未录入；表里的“1+6 版式”只作改版预览，请以官方发布文本为准。
                </p>
              </div>
            ) : null}
          </div>
        </Card>
      </Section>

      {/* ---------- 整包视角 ---------- */}
      <Section title="整包换算" sub={built.net ? `按净含量 ${built.net} ${built.netUnit}` : '缺净含量，换算不了'}>
        {built.net ? (
          <Card className="stack stack--sm">
            <div className="m-scroll">
              <table className="gridtable">
                <thead>
                  <tr>
                    <th>项目</th>
                    <th className="num">整包（{built.net} {built.netUnit}）</th>
                    <th className="num">每 {built.per}</th>
                  </tr>
                </thead>
                <tbody>
                  {built.pack.map((row) => (
                    <tr key={row.key}>
                      <td>{row.label}</td>
                      <td className="num">{row.value === null ? <span className="muted">未标示</span> : `${fmtNum(row.value, row.digits)} ${row.unit}`}</td>
                      <td className="num">
                        {per100Nutrient(built.data, row.key) === null ? (
                          <span className="muted">未标示</span>
                        ) : (
                          `${fmtNum(per100Nutrient(built.data, row.key), row.digits)} ${row.unit}`
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny">整包数值 = 每 {built.per} 数值 × 净含量 ÷ 100。只是换算，不代表一次吃完。</p>
          </Card>
        ) : (
          <Card>
            <EmptyState
              art="frame"
              title="缺净含量，整包算不出来"
              text="净含量在档案的“基本信息”里。补上之后这里会给出整包的六项数值。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                    去补净含量
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/merchant/fixes">
                    看修正清单
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      {/* ---------- 修正项 ---------- */}
      <Section title="营养这一块怎么改" sub="问题—依据—建议">
        {fixes.length ? (
          <div className="stack">
            {fixes.map((f) => (
              <FixCard key={f.id} item={f} />
            ))}
          </div>
        ) : (
          <Card className="card--sunken">
            <div className="mascot-slot">
              <div style={{ flex: 'none', width: 84 }}>
                <Mascot pose="thumb" size={84} />
              </div>
              <div className="bubble" style={{ marginBottom: 10 }}>
                营养这一块没有待改项。
              </div>
            </div>
          </Card>
        )}
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/merchant/nutrition-label">
          去营养标签生成器
        </Link>
        <Link className="btn btn--ghost" to={`/merchant/products/new?id=${product.id}`}>
          去档案里补数值
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看全部修正清单
        </Link>
      </div>

      <Card className="stack stack--sm">
        <p className="tiny">{dataSourceLine(built.ev.judgeDate, built.ev.ruleVersion, built.ev.dataSource)}</p>
        <p className="tiny">
          <Icon name="info" size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
          {hasDraftRules ? '规则待核验，仅供参考。' : '规则已按标准原文核对，仅供参考。'}未标示的项一律显示“未标示”，不补 0。
        </p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
