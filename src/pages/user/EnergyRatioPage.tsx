import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u2.css'
import '../../styles/u4.css'
import { Mascot, MascotNote } from '../../components/Mascot'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { fmtNum } from '../../lib/engine'
import { macroEnergyOf, ratioStatus, scaleNutrition, type RatioStatus } from '../../lib/energyRatio'
import { foodCategories, foodReference, foodReferenceLicense, foodReferenceSource, profileTargets } from '../../lib/seed'

const QUICK_FOODS = ['米饭', '鸡蛋', '牛奶', '苹果', '豆腐', '燕麦片']

const STATUS_TEXT: Record<RatioStatus, string> = {
  low: '低于参考区间',
  in: '在参考区间内',
  high: '高于参考区间',
}

const STATUS_TONE: Record<RatioStatus, string> = {
  low: 'stone',
  in: 'moss',
  high: 'ochre',
}

const catName = new Map(foodCategories.map((c) => [c.code, c.name]))

/**
 * 供能比计算 `/energy-ratio` —— 选一种食物，按 4 / 9 / 4 kcal 折算三大营养素供能占比，
 * 再对照全天膳食的参考区间，并按克数折算一份的能量与营养素。只做算术换算与对照。
 */
export default function EnergyRatioPage() {
  const initial = foodReference.find((f) => f.query === '米饭') ?? foodReference[0]
  const [foodId, setFoodId] = useState(initial?.id ?? '')
  const [grams, setGrams] = useState('100')

  const picked = foodReference.find((f) => f.id === foodId) ?? foodReference[0]
  const energy = useMemo(() => macroEnergyOf({ protein: picked.protein, fat: picked.fat, carb: picked.carb }), [picked])

  const gramNum = Number(grams)
  const gramsValid = grams.trim() !== '' && Number.isFinite(gramNum) && gramNum > 0 && gramNum <= 5000
  const portion = gramsValid ? scaleNutrition(picked, gramNum) : null

  const proteinRange = profileTargets.macros.proteinPct as [number, number]
  const fatRange = profileTargets.macros.fatPct as [number, number]
  const carbRange = profileTargets.macros.carbPct as [number, number]
  const ranges: { key: 'protein' | 'fat' | 'carb'; label: string; pct: number; range: [number, number] }[] = [
    { key: 'protein', label: '蛋白质供能占比', pct: energy.proteinPct, range: proteinRange },
    { key: 'fat', label: '脂肪供能占比', pct: energy.fatPct, range: fatRange },
    { key: 'carb', label: '碳水供能占比', pct: energy.carbPct, range: carbRange },
  ]
  const diff = Math.round(picked.energyKcal) - Math.round(energy.totalKcal)

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="供能比计算"
        title="三种营养素，各占多少能量"
        lead="选一种食物，按蛋白质 4、脂肪 9、碳水 4 kcal/g 折算供能占比，再对照全天膳食的参考区间。"
        right={
          <Link className="btn btn--soft btn--sm" to="/foods">
            去食物库
          </Link>
        }
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">
              同样 100 kcal，来自脂肪还是来自碳水，能量来源的结构完全不同。这里把成分表里的三个克数换算成供能占比，只做算术与对照。
            </p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="magnifier" size={84} />
          </div>
        </div>
      </Card>

      <Section title="选一种食物" sub={`来自食物参考库（精选 ${foodReference.length} 条）· 每 100 g 可食部`}>
        <Card className="stack">
          <div className="u2-form">
            <Field label="食物" htmlFor="er-food" hint={picked ? `${catName.get(picked.category) ?? '未归类'} · ${picked.name}` : undefined}>
              <select id="er-food" className="select" value={picked.id} onChange={(e) => setFoodId(e.target.value)}>
                {foodReference.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="吃多少（g）" htmlFor="er-grams" hint="用于下面按份量折算，1–5000 g">
              <input
                id="er-grams"
                className="input num"
                type="number"
                inputMode="decimal"
                min={1}
                max={5000}
                step={10}
                value={grams}
                placeholder="如 100"
                onChange={(e) => setGrams(e.target.value)}
              />
            </Field>
          </div>
          <div className="chiprow" role="group" aria-label="常见食物快速选择">
            {QUICK_FOODS.map((name) => {
              const f = foodReference.find((x) => x.query === name || x.name === name)
              if (!f) return null
              return (
                <button
                  key={f.id}
                  type="button"
                  className="filter"
                  aria-pressed={f.id === picked.id}
                  onClick={() => setFoodId(f.id)}
                >
                  {name}
                </button>
              )
            })}
          </div>
          <p className="tiny">
            参考值：每 100 g 含蛋白质 {fmtNum(picked.protein)} g · 脂肪 {fmtNum(picked.fat)} g · 碳水 {fmtNum(picked.carb)} g · 标示能量 {fmtNum(picked.energyKcal, 0)} kcal。
          </p>
        </Card>
      </Section>

      <Section title="供能占比" sub="每 100 g 的三大营养素折算能量与占比">
        <Card className="stack stack--sm">
          <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <h2 className="card__title">{picked.name} · 每 100 g</h2>
            <SourceBadge kind="ref" />
          </div>

          <div
            className="er-bar"
            role="img"
            aria-label={`供能占比：蛋白质 ${energy.proteinPct}%，脂肪 ${energy.fatPct}%，碳水 ${energy.carbPct}%`}
          >
            {energy.proteinPct > 0 ? (
              <span
                className="er-bar__seg er-bar__seg--protein"
                style={{ width: `${energy.proteinPct}%` }}
                title={`蛋白质 ${energy.proteinPct}%`}
              />
            ) : null}
            {energy.fatPct > 0 ? (
              <span className="er-bar__seg er-bar__seg--fat" style={{ width: `${energy.fatPct}%` }} title={`脂肪 ${energy.fatPct}%`} />
            ) : null}
            {energy.carbPct > 0 ? (
              <span
                className="er-bar__seg er-bar__seg--carb"
                style={{ width: `${energy.carbPct}%` }}
                title={`碳水 ${energy.carbPct}%`}
              />
            ) : null}
          </div>

          <div className="er-legend">
            <span className="er-legend__item">
              <i className="er-dot er-dot--protein" aria-hidden="true" />
              蛋白质 <b>{energy.proteinPct}%</b>
              <span className="tiny">
                {fmtNum(picked.protein)} g × 4 = {fmtNum(energy.proteinKcal, 0)} kcal
              </span>
            </span>
            <span className="er-legend__item">
              <i className="er-dot er-dot--fat" aria-hidden="true" />
              脂肪 <b>{energy.fatPct}%</b>
              <span className="tiny">
                {fmtNum(picked.fat)} g × 9 = {fmtNum(energy.fatKcal, 0)} kcal
              </span>
            </span>
            <span className="er-legend__item">
              <i className="er-dot er-dot--carb" aria-hidden="true" />
              碳水 <b>{energy.carbPct}%</b>
              <span className="tiny">
                {fmtNum(picked.carb)} g × 4 = {fmtNum(energy.carbKcal, 0)} kcal
              </span>
            </span>
          </div>

          <p className="tiny">
            按 4 / 9 / 4 折算的三大营养素能量合计 {fmtNum(energy.totalKcal, 0)} kcal / 100 g
            {Math.abs(diff) >= 5
              ? `，与成分表能量 ${fmtNum(picked.energyKcal, 0)} kcal 相差 ${Math.abs(Math.round(diff))} kcal；差额常见于膳食纤维等也计入能量与数据取整，上面的占比按折算值计算。`
              : '，与成分表能量基本一致。'}
          </p>
        </Card>
      </Section>

      <Section title="对照全天参考区间" sub="参考区间用于全天膳食的整体结构，单种食物只用来了解它的供能结构">
        <Card className="stack">
          {ranges.map((r) => {
            const status = ratioStatus(r.pct, r.range)
            const [lo, hi] = r.range
            const marker = Math.min(99, Math.max(1, r.pct))
            return (
              <div key={r.key} className="er-range">
                <div className="er-range__head">
                  <span className="er-range__name">{r.label}</span>
                  <span className="er-range__pct">{r.pct}%</span>
                  <span className={`tag tag--${STATUS_TONE[status]}`}>{STATUS_TEXT[status]}</span>
                </div>
                <div
                  className="er-range__track"
                  role="img"
                  aria-label={`${r.label} ${r.pct}%，参考区间 ${lo}%–${hi}%`}
                >
                  <span className="er-range__band" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
                  <span className={`er-range__mark er-range__mark--${r.key}`} style={{ left: `${marker}%` }} />
                </div>
                <span className="tiny">
                  参考区间 {lo}%–{hi}%（{r.label.replace('供能占比', '')}）
                </span>
              </div>
            )
          })}
          <Notice tone="sand">
            参考区间来自《中国居民膳食营养素参考摄入量（2023 版）》与《中国居民膳食指南（2022）》：蛋白质 10%–20%、脂肪 20%–30%、碳水 50%–65%，描述的是全天膳食的整体供能结构；单种食物高低都不代表能不能吃，也不能替代全天搭配。
          </Notice>
        </Card>
      </Section>

      <Section title={`按 ${gramsValid ? fmtNum(gramNum, 0) : '—'} g 折算这一份`} sub="克数可以在上面随时改">
        <Card className="stack stack--sm">
          {portion ? (
            <>
              <div className="u2-stats">
                <div className="u2-stat">
                  <div className="u2-stat__k">能量（成分表）</div>
                  <div className="u2-stat__v">
                    {portion.kcal}
                    <span className="u2-stat__u">kcal</span>
                  </div>
                </div>
                <div className="u2-stat">
                  <div className="u2-stat__k">蛋白质</div>
                  <div className="u2-stat__v">
                    {fmtNum(portion.protein)}
                    <span className="u2-stat__u">g</span>
                  </div>
                </div>
                <div className="u2-stat">
                  <div className="u2-stat__k">脂肪</div>
                  <div className="u2-stat__v">
                    {fmtNum(portion.fat)}
                    <span className="u2-stat__u">g</span>
                  </div>
                </div>
                <div className="u2-stat">
                  <div className="u2-stat__k">碳水</div>
                  <div className="u2-stat__v">
                    {fmtNum(portion.carb)}
                    <span className="u2-stat__u">g</span>
                  </div>
                </div>
                <div className="u2-stat">
                  <div className="u2-stat__k">膳食纤维</div>
                  <div className="u2-stat__v">
                    {fmtNum(portion.fiber)}
                    <span className="u2-stat__u">g</span>
                  </div>
                </div>
                <div className="u2-stat">
                  <div className="u2-stat__k">钠</div>
                  <div className="u2-stat__v">
                    {portion.sodium}
                    <span className="u2-stat__u">mg</span>
                  </div>
                </div>
              </div>
              <p className="u2-formula">这一份的能量与营养素 = 每 100 g 参考值 × 克数 ÷ 100</p>
            </>
          ) : (
            <p className="muted">上面「吃多少（g）」填一个 1–5000 之间的数字，这里会按份量折算能量与营养素。</p>
          )}
          <p className="tiny">供能占比不受克数影响；克数只改变这一份的总量与各营养素克数。</p>
        </Card>
      </Section>

      <Card className="card--sunken">
        <MascotNote
          pose="magnifier"
          text="供能占比高只说明这种食物里某一类营养素贡献的能量多；要不要吃、吃多少，还要看全天吃了什么、吃了多少。"
        />
      </Card>

      <Card className="card--flat stack stack--sm">
        <p className="tiny">
          食物成分参考值来源：{foodReferenceSource}。{foodReferenceLicense}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn btn--ghost btn--sm" to="/foods">
            去食物库查数值
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/exchange">
            食物交换表
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/diary">
            去饮食日记
          </Link>
        </div>
        <Notice tone="sand">本页只处理你选中的食物与克数，按 4 / 9 / 4 kcal/g 做算术换算并对照参考区间。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
