import '../../styles/u3.css'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge, useCopy } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { buildCitation } from '../../lib/engine'
import { allergenClasses, foodReference, foodReferenceSource, profileTargets, quiz } from '../../lib/seed'
import { getBusiness } from '../../lib/models'
import { storageAvailable } from '../../lib/store'

/**
 * 校园与食堂 `/school`（09 §2.24）
 * 一句“学校应当公开什么” + 依据条款 → 带量食谱模板 → 营养供给量估算 → 致敏提示模板 → 公示页示例 → 讲座一页纸。
 * 只引用已入库条款；未选择食堂档口时提示先去商家端选择业态。
 */

interface Template {
  id: string
  name: string
  note: string
  items: { foodId: string; grams: number }[]
}

const TEMPLATES: Template[] = [
  {
    id: 'breakfast',
    name: '早餐模板',
    note: '一人份示例，克数可改',
    items: [
      { foodId: 'food-006', grams: 40 },
      { foodId: 'food-041', grams: 250 },
      { foodId: 'food-035', grams: 50 },
      { foodId: 'food-023', grams: 150 },
    ],
  },
  {
    id: 'lunch',
    name: '午餐模板',
    note: '一人份示例，克数可改',
    items: [
      { foodId: 'food-001', grams: 150 },
      { foodId: 'food-034', grams: 100 },
      { foodId: 'food-014', grams: 200 },
      { foodId: 'food-009', grams: 100 },
      { foodId: 'food-050', grams: 8 },
    ],
  },
  {
    id: 'dinner',
    name: '晚餐模板',
    note: '一人份示例，克数可改',
    items: [
      { foodId: 'food-002', grams: 100 },
      { foodId: 'food-037', grams: 120 },
      { foodId: 'food-013', grams: 200 },
      { foodId: 'food-017', grams: 100 },
      { foodId: 'food-050', grams: 6 },
    ],
  },
]

const MACRO_LABEL: Record<string, string> = { protein: '蛋白质', fat: '脂肪', carb: '碳水化合物' }

function num(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '无成分数据'
  return String(Number(v.toFixed(digits)))
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export default function SchoolPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [templateId, setTemplateId] = useState('lunch')
  const [grams, setGrams] = useState<Record<string, number>>({})
  const [picked, setPicked] = useState<string[]>([])
  const { copied, copy } = useCopy()

  const business = useMemo(() => (storageOk ? getBusiness() : null), [storageOk])
  const isCanteen = business?.type === 'canteen'

  const template = TEMPLATES.find((t) => t.id === templateId)

  const rows = useMemo(() => {
    if (!template) return []
    return template.items.map((it) => {
      const food = foodReference.find((f) => f.id === it.foodId)
      const g = grams[it.foodId] ?? it.grams
      const k = food ? g / 100 : 0
      return {
        foodId: it.foodId,
        name: food?.name ?? '未收录的食材',
        grams: g,
        hasData: Boolean(food),
        kcal: food ? food.energyKcal * k : null,
        protein: food ? food.protein * k : null,
        fat: food ? food.fat * k : null,
        carb: food ? food.carb * k : null,
        fiber: food ? food.fiber * k : null,
        sodium: food ? food.sodium * k : null,
      }
    })
  }, [template, grams])

  const totals = useMemo(() => {
    const sum = (key: 'kcal' | 'protein' | 'fat' | 'carb' | 'fiber' | 'sodium') =>
      rows.reduce((acc, r) => (r[key] === null ? acc : acc + (r[key] as number)), 0)
    const kcal = sum('kcal')
    const protein = sum('protein')
    const fat = sum('fat')
    const carb = sum('carb')
    return {
      kcal,
      protein,
      fat,
      carb,
      fiber: sum('fiber'),
      sodium: sum('sodium'),
      proteinPct: kcal > 0 ? ((protein * 4) / kcal) * 100 : null,
      fatPct: kcal > 0 ? ((fat * 9) / kcal) * 100 : null,
      carbPct: kcal > 0 ? ((carb * 4) / kcal) * 100 : null,
    }
  }, [rows])

  const recipeText = useMemo(() => {
    if (!template) return ''
    const lines = rows.map((r) => `${r.name} ${r.grams} g`)
    return `${template.name}（一人份，带量食谱）\n${lines.join('\n')}\n合计约 ${num(totals.kcal, 0)} kcal · 蛋白质 ${num(totals.protein)} g · 脂肪 ${num(totals.fat)} g · 碳水化合物 ${num(totals.carb)} g · 钠 ${num(totals.sodium, 0)} mg\n数值为按食物成分表参考值估算，不是标签标示值。`
  }, [template, rows, totals])

  const allergenText = useMemo(() => {
    const names = allergenClasses.filter((c) => picked.includes(c.id)).map((c) => c.name)
    if (!names.length) return '本餐使用八类致敏物质中的：暂无（请按实际配料勾选后生成）。'
    return `本餐含：${names.join('、')}。\n如共用生产车间、生产线可能带入，请另行提示。`
  }, [picked])

  const handout = useMemo(() => {
    const lines: string[] = []
    lines.push('食安有据 · 标签讲座一页纸')
    lines.push('')
    lines.push('一、五个最常见的标签问题')
    quiz.slice(0, 5).forEach((q, i) => {
      lines.push(`${i + 1}. ${q.q}`)
      lines.push(`   答：${q.options[q.answer]}`)
      lines.push(`   依据：${q.explain}`)
    })
    lines.push('')
    lines.push('二、核对三步')
    lines.push('1) 先看配料表：按加入量递减排列，≤2% 的配料可不按顺序。')
    lines.push('2) 再看营养成分表：注意基准是每 100 g、每 100 mL 还是每份。')
    lines.push('3) 最后对声称：含量声称要同时满足含量要求与限制性条件。')
    lines.push('')
    lines.push(`三、说明：${COPY.userDisclaimer}`)
    return lines.join('\n')
  }, [])

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="校园与食堂" title="学校应当公开什么" lead="把配料、致敏提示和带量食谱摆出来，家长才核得动。" />
        <Card>
          <ErrorState
            title="本机存储不可用"
            text="浏览器禁用了本地存储，读不到商家端业态设置。模板仍可浏览，但无法判断是否已选择食堂档口。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="校园与食堂"
        title="学校应当公开什么"
        lead="把配料、致敏提示和带量食谱摆出来，家长才核得动。本页只引用已入库条款；学校食堂的专门规定未入库，这里不引用。"
      />

      {isCanteen ? (
        <Notice tone="moss">已选择食堂档口：模板可以复制到商家端继续用。</Notice>
      ) : (
        <Notice tone="ochre">
          先在商家端选择食堂档口，模板才好接着用。<Link to="/merchant/onboard">去选择业态</Link>
        </Notice>
      )}

      <Card className="card--sunken">
        <MascotNote pose="write" text="带量食谱的克数可以改，改完下面的估算会跟着变；数值只是参考值，不是标签标示值。" />
      </Card>

      <Section title="依据条款" sub="只列已入库条款，可点开官方检索渠道">
        <Card className="stack">
          <ClauseCite cite={buildCitation('GB 7718—2025', '4.1')} />
          <ClauseCite cite={buildCitation('GB 7718—2025', '4.12.1')} />
          <ClauseCite cite={buildCitation('GB 7718—2025', '9.2')} />
          <p className="tiny">以上条款来自本机标准库；学校食堂的专门规定未入库，本页不引用，也不作解读。</p>
        </Card>
      </Section>

      <Section title="带量食谱模板" sub="一人份示例；克数可改，估算随之更新">
        <div className="stack">
          <div className="chiprow">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="filter"
                aria-pressed={templateId === t.id}
                onClick={() => {
                  setTemplateId(t.id)
                  setGrams({})
                }}
              >
                {t.name}
              </button>
            ))}
            <button type="button" className="filter" aria-pressed={templateId === ''} onClick={() => setTemplateId('')}>
              先不选
            </button>
          </div>

          {template ? (
            <Card className="stack">
              <div className="row row--between">
                <strong className="u3-recipe-name">{template.name}</strong>
                <SourceBadge kind="ref" label="参考值" />
              </div>
              <p className="tiny">
                {template.note} · 成分参考来自 {foodReferenceSource}，不是标签标示值。
              </p>
              <div className="table-scroll">
                <table className="gridtable">
                  <thead>
                    <tr>
                      <th scope="col">食材</th>
                      <th scope="col" className="num">
                        克数 g
                      </th>
                      <th scope="col" className="num">
                        能量 kcal
                      </th>
                      <th scope="col" className="num">
                        蛋白质 g
                      </th>
                      <th scope="col" className="num">
                        脂肪 g
                      </th>
                      <th scope="col" className="num">
                        碳水 g
                      </th>
                      <th scope="col" className="num">
                        钠 mg
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.foodId}>
                        <td className="u3-wrap-text">{r.name}</td>
                        <td className="num">
                          <input
                            className="input u3-gram"
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            aria-label={`${r.name}克数`}
                            value={r.grams}
                            onChange={(e) => {
                              const v = e.target.value === '' ? 0 : Number(e.target.value)
                              setGrams((prev) => ({ ...prev, [r.foodId]: Number.isNaN(v) ? 0 : v }))
                            }}
                          />
                        </td>
                        <td className="num">{num(r.kcal, 0)}</td>
                        <td className="num">{num(r.protein)}</td>
                        <td className="num">{num(r.fat)}</td>
                        <td className="num">{num(r.carb)}</td>
                        <td className="num">{num(r.sodium, 0)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td>
                        <strong>合计</strong>
                      </td>
                      <td className="num">{rows.reduce((a, r) => a + r.grams, 0)}</td>
                      <td className="num">{num(totals.kcal, 0)}</td>
                      <td className="num">{num(totals.protein)}</td>
                      <td className="num">{num(totals.fat)}</td>
                      <td className="num">{num(totals.carb)}</td>
                      <td className="num">{num(totals.sodium, 0)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="tiny">缺成分数据的食材显示“无成分数据”，不补 0，也不估算。</p>
            </Card>
          ) : (
            <Card>
              <EmptyState
                art="shelf"
                title="还没有选食谱模板"
                text="上面点一个模板，或先不选。模板只是示例，实际带量食谱要按食堂的菜谱来。"
                actions={
                  <button type="button" className="btn btn--soft btn--sm" onClick={() => setTemplateId('lunch')}>
                    用午餐模板
                  </button>
                }
              />
            </Card>
          )}
        </div>
      </Section>

      {template ? (
        <Section title="营养供给量估算" sub="按食物成分表参考值折算，属于估算">
          <Card className="stack">
            <div className="u3-ratio">
              {(['protein', 'fat', 'carb'] as const).map((k) => {
                const pct = k === 'protein' ? totals.proteinPct : k === 'fat' ? totals.fatPct : totals.carbPct
                const range = k === 'protein' ? profileTargets.macros.proteinPct : k === 'fat' ? profileTargets.macros.fatPct : profileTargets.macros.carbPct
                return (
                  <div className="u3-ratio__row" key={k}>
                    <span>{MACRO_LABEL[k]}</span>
                    <div className="bar" role="img" aria-label={`${MACRO_LABEL[k]}供能比 ${pct === null ? '无法计算' : `${pct.toFixed(0)}%`}`}>
                      <div className="bar__fill" style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
                    </div>
                    <span className="u3-ratio__value">{pct === null ? '无法计算' : `${pct.toFixed(0)}%`}</span>
                    <span className="tiny" style={{ gridColumn: '2 / -1' }}>
                      参考范围 {range[0]}–{range[1]}% <SourceBadge kind="ref" />
                    </span>
                  </div>
                )
              })}
            </div>
            <dl className="kv">
              <dt>能量</dt>
              <dd className="num">{num(totals.kcal, 0)} kcal</dd>
              <dt>膳食纤维</dt>
              <dd className="num">{num(totals.fiber)} g</dd>
              <dt>钠</dt>
              <dd className="num">{num(totals.sodium, 0)} mg</dd>
            </dl>
            <p className="tiny">
              供能比按蛋白质 4 kcal/g、脂肪 9 kcal/g、碳水化合物 4 kcal/g 折算。参考范围来自 {profileTargets.sources.join('、')}，面向成人；未成年人的口径请以专业意见为准。本页只做算术，不作评价。
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn--soft btn--sm" onClick={() => void copy(recipeText)}>
                <Icon name="copy" size={16} />
                {copied ? '已复制带量食谱' : '复制带量食谱'}
              </button>
              <Link className="btn btn--ghost btn--sm" to="/merchant/check/nutrition">
                复制到商家端使用
              </Link>
            </div>
            <pre className="u3-template">{recipeText}</pre>
          </Card>
        </Section>
      ) : null}

      <Section title="致敏提示模板" sub="八类取自 GB 7718—2025 4.12.1；按实际配料勾选">
        <Card className="stack">
          <div className="chiprow">
            {allergenClasses.map((cls) => (
              <button
                key={cls.id}
                type="button"
                className="filter"
                aria-pressed={picked.includes(cls.id)}
                onClick={() => setPicked((prev) => (prev.includes(cls.id) ? prev.filter((x) => x !== cls.id) : [...prev, cls.id]))}
              >
                {cls.name}
              </button>
            ))}
          </div>
          <pre className="u3-template">{allergenText}</pre>
          <div className="btn-row">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => void copy(allergenText)}>
              <Icon name="copy" size={16} />
              复制致敏提示
            </button>
            <Link className="btn btn--ghost btn--sm" to="/merchant/check/ingredients">
              复制到商家端使用
            </Link>
          </div>
          <p className="tiny">提示语由你按实际配料勾选生成；共用车间、生产线可能带入的情况请另行说明。</p>
        </Card>
      </Section>

      <Section title="公示页示例" sub="企业自查公示，非官方数字标签">
        <Card className="stack stack--sm">
          <p className="muted">{COPY.publicDisclaimer}</p>
          <p className="tiny">公示页展示的是商家自述的标签信息，扫码端用同一套规则重新判定。</p>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/m?d=demo-1">
              看公示页示例
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/merchant/public">
              去商家端生成
            </Link>
          </div>
        </Card>
      </Section>

      <Section title="讲座一页纸" sub="五个常见标签问题 + 核对三步，可下载或打印">
        <Card className="stack stack--sm">
          <pre className="u3-template">{handout}</pre>
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => downloadText('food-verified-lecture.txt', handout)}>
              <Icon name="download" size={16} />
              下载一页纸
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => window.print()}>
              <Icon name="print" size={16} />
              打印
            </button>
            <Link className="btn btn--ghost btn--sm" to="/quiz">
              配合知识闯关
            </Link>
          </div>
          <p className="tiny">题目与解析来自本机题库，条款引用来自标准库。</p>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
