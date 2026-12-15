import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { ClauseCite } from '../../components/domain'
import { Icon, OUTCOME_LABEL } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { ProductPicker } from '../../components/merchant'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, Section, SourceBadge, useCopy } from '../../components/ui'
import { dataSourceLine } from '../../lib/copy'
import { NUTRIENT_LABEL, NUTRIENT_UNIT, extractAddedObject, fmtNum, per100Nutrient, per100Text, splitClaimsByRule } from '../../lib/engine'
import { listVersions, upsertProduct } from '../../lib/models'
import { claimById, claimsUpdatedAt } from '../../lib/seed'
import { LEVEL_LABEL, type FixLevel } from '../../lib/selfcheck'
import { readKV, storageAvailable, uid, writeKV } from '../../lib/store'
import type { ClaimEvaluation, ClaimRule, ProductData } from '../../lib/types'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 标签文案工坊 `/merchant/label-studio`（09 §3.19）
 * 只改语言，不改数值：原文 → 风险等级 → 三种改写建议（保留原意 / 去掉禁用词 / 改为定量表述）
 * 建议全部来自 claims.json 的规则与 examples（正例 / 反例），不发明新数值。
 */

type OptionKey = 'keep' | 'wording' | 'quant'

interface Rewrite {
  key: OptionKey
  title: string
  /** 建议替换成的标签文字；没有就说明为什么给不出 */
  text: string
  note: string
  blocked?: string
}

interface StudioDraft {
  id: string
  productId: string
  productName: string
  from: string
  to: string
  note: string
  at: string
}

const DRAFT_KEY = 'merchant:studio-drafts'

const OBJECT_NUTRIENT: { test: RegExp; key: string }[] = [
  { test: /反式/, key: 'transFat' },
  { test: /饱和/, key: 'saturatedFat' },
  { test: /蔗糖/, key: 'sucrose' },
  { test: /胆固醇/, key: 'cholesterol' },
  { test: /纤维/, key: 'fiber' },
  { test: /蛋白/, key: 'protein' },
  { test: /能量|热量|卡/, key: 'energy' },
  { test: /钠|盐/, key: 'sodium' },
  { test: /油|脂/, key: 'fat' },
  { test: /糖/, key: 'sugar' },
]

const BANNED_RE = /(不添加|0添加|零添加|未添加|无添加|不使用|0使用)/

function levelOf(ev: ClaimEvaluation): FixLevel {
  if (ev.current.status === 'not_meets') return 'must'
  if (ev.current.status === 'needs_check' || ev.current.status === 'insufficient_evidence') return 'should'
  return 'tip'
}

function nutrientOfObject(text: string): string | null {
  for (const o of OBJECT_NUTRIENT) {
    if (o.test.test(text)) return o.key
  }
  return null
}

function quantitativeLine(data: ProductData, key: string | null): { text: string; blocked?: string } {
  if (!key) return { text: '', blocked: '这句没有对应的营养素，给不出定量表述。' }
  const label = NUTRIENT_LABEL[key] ?? key
  const v = per100Nutrient(data, key)
  if (v === null) return { text: '', blocked: `缺${label}标示值，写不出含量。先在营养成分表里补上。` }
  const digits = key === 'sodium' || key === 'cholesterol' || key === 'energy' ? 0 : 1
  return { text: `${label} ${fmtNum(v, digits)} ${NUTRIENT_UNIT[key]}/${per100Text(data)}` }
}

function buildRewrites(ev: ClaimEvaluation, data: ProductData, rule: ClaimRule | null): Rewrite[] {
  const per = per100Text(data)
  const banned = BANNED_RE.test(ev.claimText)

  if (!rule) {
    const q = quantitativeLine(data, nutrientOfObject(ev.claimText))
    return [
      {
        key: 'keep',
        title: '保留原意',
        text: '',
        note: '这句不在已核对规则内，工具给不出“保留原意还能核对”的写法。',
        blocked: '未收录的表述不判对错，也不给改写。',
      },
      {
        key: 'wording',
        title: '去掉禁用词',
        text: '',
        note: banned ? '“不添加/不使用”这类措辞按 GB 7718—2025 4.4.2.2 自 2027-03-16 起不得使用。' : '这句里没有“不添加/不使用”这类措辞。',
        blocked: banned ? '删掉整句即可：配料表如实列出就是最清楚的说明。' : '没有可去掉的措辞。',
      },
      {
        key: 'quant',
        title: '改为定量表述',
        text: q.text,
        note: q.text ? '把含量直接写出来，消费者和监管都能核对。' : '',
        blocked: q.blocked,
      },
    ]
  }

  if (rule.id === 'nonfried') {
    return [
      { key: 'keep', title: '保留原意', text: '', note: '“非油炸”不属于 GB 28050 含量声称体系，标签证明不了工艺。', blocked: '保留原表述需要另附工艺说明，工具无法代写。' },
      { key: 'wording', title: '去掉禁用词', text: '', note: '这句没有禁用措辞。', blocked: '没有可去掉的措辞。' },
      { key: 'quant', title: '改为定量表述', text: '', note: '工艺类表述没有对应的含量可写。', blocked: '不属于含量声称体系，没有可定量的项。' },
    ]
  }

  const objectText = rule.id === 'no_added' ? extractAddedObject(ev.claimText) : ''
  const key = rule.nutrient ?? nutrientOfObject(objectText || ev.claimText)
  const label = key ? NUTRIENT_LABEL[key] ?? key : ''
  const value = key ? per100Nutrient(data, key) : null
  const quant = quantitativeLine(data, key)
  const cond = ev.current.conditionText ? `（条件：${ev.current.conditionText}）` : ''

  const keep: Rewrite =
    ev.current.status === 'meets'
      ? {
          key: 'keep',
          title: '保留原意',
          text: ev.claimText,
          note: `标示值满足条件${cond}。保留原表述，并确认营养成分表里${label}的数值与这句对得上。`,
        }
      : {
          key: 'keep',
          title: '保留原意',
          text: '',
          note: `按当前标示值${value === null ? '（缺标示值）' : `（${fmtNum(value)} ${key ? NUTRIENT_UNIT[key] : ''}/${per}）`}，原表述与标签信息对不上${cond}。`,
          blocked: '要保留原意，得先让配方或标示值满足条件；工具不改数值。',
        }

  const wording: Rewrite = banned
    ? {
        key: 'wording',
        title: '去掉禁用词',
        text: '',
        note: '“不添加/不使用”及其同义语自 2027-03-16 起不得使用（GB 7718—2025 4.4.2.2）；现行版要求按 4.1.4.2 定量标示。',
        blocked: '这类表述没有“换个说法”的空间：删掉整句，配料表如实列出。',
      }
    : {
        key: 'wording',
        title: '去掉禁用词',
        text: rule.aliases[0] ?? rule.label,
        note: `把口语写法换成标准里的同义语（GB 28050 附录 C 表 C.2）。只换词，不动数值。`,
      }

  const quantRewrite: Rewrite = {
    key: 'quant',
    title: '改为定量表述',
    text: quant.text,
    note: quant.text ? `规则示例的写法：${rule.examples?.positive ?? '把含量直接写出来'}。写完记得在营养成分表里同步标示。` : '',
    blocked: quant.blocked,
  }

  return [keep, wording, quantRewrite]
}

export default function LabelStudioPage() {
  const { id, setId, product, check, refresh } = useMerchantProduct()
  const { copied, copy } = useCopy()
  const [picked, setPicked] = useState<Record<string, OptionKey>>({})
  const [notice, setNotice] = useState('')
  const [drafts, setDrafts] = useState<StudioDraft[]>(() => readKV<StudioDraft[]>(DRAFT_KEY, []))
  const [storageOk] = useState(() => storageAvailable())

  const built = useMemo(() => {
    if (!product || !check) return null
    try {
      const data = check.evaluation.product
      const { ruled, unruled } = splitClaimsByRule(check.evaluation.claims)
      const rows = ruled.map((ev) => {
        const rule = ev.ruleId ? claimById.get(ev.ruleId) ?? null : null
        return { ev, rule, level: levelOf(ev), rewrites: buildRewrites(ev, data, rule) }
      })
      return { data, rows, unruled: unruled.map((c) => c.claimText), versions: listVersions(product.id).slice(0, 6) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [product, check])

  const saveDrafts = (next: StudioDraft[]) => {
    setDrafts(next)
    writeKV(DRAFT_KEY, next)
  }

  const adopt = (from: string, to: string) => {
    if (!product) return
    const nextClaims = product.claims.map((c) => (c.text === from ? { ...c, text: to, id: undefined } : c))
    const saved = upsertProduct({ ...product, claims: nextClaims })
    setNotice(`已把「${from}」改成「${to}」，保存为 v${saved.version}。修正清单会按新档案重算。`)
    refresh()
  }

  const addDraft = (from: string, to: string, note: string) => {
    if (!product) return
    const next: StudioDraft[] = [
      { id: uid(), productId: product.id, productName: product.name, from, to, note, at: new Date().toISOString() },
      ...drafts.filter((d) => !(d.productId === product.id && d.from === from && d.to === to)),
    ]
    saveDrafts(next)
    setNotice('已记入改版草稿。')
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>标签文案工坊</h1>
        </header>
        <Card>
          <ErrorState title="数据存储不可用" text="浏览器禁用了站点存储，读不到产品档案与改版草稿。" onRetry={() => window.location.reload()} retryLabel="重新加载" />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  if (!product || !check) {
    return (
      <div className="stack stack--lg">
        <header className="stack stack--sm">
          <span className="tag tag--ochre">工具</span>
          <h1>标签文案工坊</h1>
          <p className="lead">先建一个产品档案，把包装上的宣传语加进来。</p>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <EmptyState
            art="box"
            title="还没有产品档案"
            text="建档时在第四步把宣传语逐条加进来，这里就能给出改写建议。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/merchant/products/new">
                去建档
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
          <h1>标签文案工坊</h1>
        </header>
        <ProductPicker value={id} onChange={setId} />
        <Card>
          <ErrorState
            title="改写建议没生成出来"
            text="声称或营养数据里有读不懂的字段。回档案检查后重试。"
            onRetry={() => window.location.reload()}
            retryLabel="重新生成"
            detail={built && 'error' in built ? built.error : undefined}
          />
        </Card>
        <Disclaimer kind="merchant" />
      </div>
    )
  }

  const myDrafts = drafts.filter((d) => d.productId === product.id)
  const draftText = myDrafts.map((d, i) => `${i + 1}. 「${d.from}」→ ${d.to ? `「${d.to}」` : '（删掉整句）'}\n   ${d.note}`).join('\n')

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">工具</span>
        <h1>标签文案工坊</h1>
        <p className="lead">只改语言，不改数值。三种改写都来自标准里的条件与规则示例，不会替你发明含量。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="write" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            {built.rows.length
              ? `共 ${built.rows.length} 条可核对声称。改写只是换说法，数值要你自己在档案里改。`
              : built.unruled.length
                ? '包装上的宣传语暂未收录到核对规则，只记录原文；这里先不生成改写建议。'
                : '这件产品还没有声称。先去档案第四步把宣传语加进来。'}
          </div>
        </div>
      </Card>

      {notice ? <Notice tone="moss">{notice}</Notice> : null}

      <Section title="逐条改写" sub="问题—依据—建议；每条给三种写法">
        {built.rows.length ? (
          <div className="stack">
            {built.rows.map(({ ev, rule, level, rewrites }) => {
              const pickedKey = picked[ev.claimText]
              const pickedOption = rewrites.find((r) => r.key === pickedKey)
              return (
                <Card key={ev.claimText} className="stack">
                  <div className="row row--between">
                    <strong className="card__title">{ev.claimText}</strong>
                    <span className={`level level--${level}`}>{LEVEL_LABEL[level]}</span>
                  </div>

                  <div className="row" style={{ gap: 8 }}>
                    <span className={`tag tag--${ev.current.status === 'meets' ? 'moss' : ev.current.status === 'not_meets' ? 'ochre' : 'stone'}`}>
                      现行：{OUTCOME_LABEL[ev.current.status]}
                    </span>
                    {ev.next.status !== ev.current.status ? (
                      <span className="tag tag--ochre">新标：{OUTCOME_LABEL[ev.next.status]}</span>
                    ) : null}
                    {rule && rule.status === 'active' ? (
                      <span className="tag tag--stone" title={`规则已按标准原文核对（${rule.reviewedAt ?? claimsUpdatedAt}）`}>
                        规则已核对
                      </span>
                    ) : (
                      <span className="tag tag--stone" title="规则库状态：核对中">
                        规则核对中
                      </span>
                    )}
                  </div>

                  <div className="tri">
                    <span className="tri__k">问题</span>
                    <p>{ev.current.reason}</p>
                    <span className="tri__k">依据</span>
                    <p className="cite__code">
                      {ev.current.citations.length ? ev.current.citations.map((c) => `${c.standardCode} ${c.clause}`).join('；') : rule ? '规则未附条款' : '该表述不在已收录规则内'}
                    </p>
                    <span className="tri__k">建议</span>
                    <p>
                      {level === 'must'
                        ? '这句与标签信息冲突。先让数值或配料对得上，或换成下面的定量表述。'
                        : level === 'should'
                          ? '需要核对附加条件或补数据；可以先换成下面更好核对的写法。'
                          : '当前没有待改项，保持数值与表述一致即可。'}
                    </p>
                  </div>

                  {ev.current.citations.slice(0, 2).map((c, i) => (
                    <ClauseCite key={`${c.standardCode}-${c.clause}-${i}`} cite={c} />
                  ))}

                  {rule?.examples ? (
                    <div className="m-split m-split--even">
                      <div className="m-compare__box">
                        <div className="m-compare__k">
                          规则示例 · 正例 <SourceBadge kind="ref" label="规则示例" />
                        </div>
                        <p className="muted">{rule.examples.positive}</p>
                      </div>
                      <div className="m-compare__box">
                        <div className="m-compare__k">
                          规则示例 · 反例 <SourceBadge kind="ref" label="规则示例" />
                        </div>
                        <p className="muted">{rule.examples.negative}</p>
                      </div>
                    </div>
                  ) : null}

                  <div className="grid grid--3">
                    {rewrites.map((r) => (
                      <div key={r.key} className={`m-option${pickedKey === r.key ? ' m-option--picked' : ''}`}>
                        <div className="m-option__head">
                          <strong>{r.title}</strong>
                          {r.blocked ? <span className="tag tag--stone">给不出</span> : <span className="tag tag--moss">可用</span>}
                        </div>
                        {r.text ? <p className="m-option__text">{r.text}</p> : <p className="muted">{r.blocked}</p>}
                        {r.note ? <p className="tiny">{r.note}</p> : null}
                        <div className="btn-row" style={{ marginTop: 'auto' }}>
                          <button type="button" className="btn btn--ghost btn--sm" aria-pressed={pickedKey === r.key} onClick={() => setPicked((prev) => ({ ...prev, [ev.claimText]: r.key }))}>
                            {pickedKey === r.key ? '已选中' : '对比这条'}
                          </button>
                          {r.text ? (
                            <button type="button" className="btn btn--soft btn--sm" onClick={() => adopt(ev.claimText, r.text)}>
                              采纳并写回
                            </button>
                          ) : null}
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => addDraft(ev.claimText, r.text, r.blocked ?? r.note)}>
                            记入草稿
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {pickedOption ? (
                    <div className="m-compare">
                      <div className="m-compare__box">
                        <div className="m-compare__k">原文</div>
                        <p className="m-option__text">{ev.claimText}</p>
                      </div>
                      <div className="m-compare__box m-compare__box--new">
                        <div className="m-compare__k">{pickedOption.title}</div>
                        <p className="m-option__text">{pickedOption.text || '（删掉整句）'}</p>
                      </div>
                    </div>
                  ) : null}

                  {ev.notes.length ? (
                    <ul className="tiny" style={{ margin: 0, paddingLeft: 18 }}>
                      {ev.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              )
            })}
          </div>
        ) : (
          <Card>
            {built.unruled.length ? (
              <p className="muted" style={{ margin: 0 }}>
                包装上还有 {built.unruled.length} 条宣传语暂未收录到核对规则，只记录原文，不判对错，也不生成改写建议。
              </p>
            ) : (
              <EmptyState
                art="card"
                title="这件产品还没有声称"
                text="没有声称就不用改写。去档案第四步把包装上的宣传语逐条加进来。"
                actions={
                  <Link className="btn btn--primary btn--sm" to={`/merchant/products/new?id=${product.id}`}>
                    去加声称
                  </Link>
                }
              />
            )}
          </Card>
        )}
      </Section>

      {built.rows.length > 0 && built.unruled.length > 0 ? (
        <Notice tone="sand">
          另有 {built.unruled.length} 条宣传语暂未收录到核对规则：{built.unruled.join('、')}。这些说法只记录原文，不判对错，也不生成改写建议。
        </Notice>
      ) : null}

      {/* ---------- 改版草稿 ---------- */}
      <Section title="改版草稿" sub="保存在个人空间；采纳写回后修正清单会重算">
        {myDrafts.length ? (
          <Card className="stack stack--sm">
            <div className="m-rows">
              {myDrafts.map((d) => (
                <div key={d.id} className="m-diff">
                  <span className="m-diff__f">原文</span>
                  <span className="m-diff__a">{d.from}</span>
                  <span className="m-diff__b">{d.to || '（删掉整句）'}</span>
                  <span className="tiny" style={{ gridColumn: '1 / -1' }}>
                    {d.note} · {new Date(d.at).toLocaleString('zh-CN')}
                  </span>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => saveDrafts(drafts.filter((x) => x.id !== d.id))}
                    >
                      移除这条
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn--soft btn--sm" onClick={() => copy(draftText)}>
                <Icon name="copy" size={16} />
                {copied ? '已复制' : '复制草稿文字'}
              </button>
              <Link className="btn btn--ghost btn--sm" to="/merchant/fixes">
                看修正清单
              </Link>
            </div>
          </Card>
        ) : (
          <Card>
            <p className="muted">还没有记下改版草稿。上面每条建议都可以“记入草稿”。</p>
          </Card>
        )}
      </Section>

      {/* ---------- 可打印草稿 ---------- */}
      <Section title="可打印草稿" sub="自查建议草稿；打印时只留这一段">
        <Card className="stack stack--sm">
          <div className="row row--between">
            <strong>{product.name} · 标签文案自查建议</strong>
            <button type="button" className="btn btn--soft btn--sm m-no-print" onClick={() => window.print()}>
              <Icon name="print" size={18} />
              打印
            </button>
          </div>
          {built.rows.length ? (
            <div className="m-scroll">
              <table className="gridtable">
                <thead>
                  <tr>
                    <th>原文</th>
                    <th>等级</th>
                    <th>建议写法</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {built.rows.map(({ ev, level, rewrites }) => {
                    const usable = rewrites.find((r) => r.text)
                    return (
                      <tr key={ev.claimText}>
                        <td>{ev.claimText}</td>
                        <td>{LEVEL_LABEL[level]}</td>
                        <td>{usable ? usable.text : '（删掉整句）'}</td>
                        <td>
                          <span className="tiny">{usable ? usable.note : rewrites[0].blocked}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">没有声称，草稿里没有内容。</p>
          )}
          <p className="tiny">自查建议草稿。改写只涉及语言，不改变标签上的数值事实。</p>
          <Disclaimer kind="merchant" />
        </Card>
      </Section>

      {/* ---------- 版本记录 ---------- */}
      <Section title="版本记录" sub="每次保存与采纳都会留一条">
        <div className="list">
          {built.versions.length ? (
            built.versions.map((v) => (
              <div key={v.id} className="list__item">
                <span className="list__main">
                  <span className="list__title num">v{v.version}</span>
                  <span className="list__sub">
                    {new Date(v.at).toLocaleString('zh-CN')} · {v.snapshot.public ? '含公示码' : '未公示'} · {v.snapshot.claims.length} 条声称
                  </span>
                </span>
                <Link className="link-btn" to="/merchant/history">
                  回看
                </Link>
              </div>
            ))
          ) : (
            <div className="list__item">
              <span className="list__main">
                <span className="list__sub">还没有版本记录。</span>
              </span>
            </div>
          )}
        </div>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/merchant/check/claim">
          回到声称自查
        </Link>
        <Link className="btn btn--ghost" to={`/merchant/products/new?id=${product.id}`}>
          去档案里改数值
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看修正清单
        </Link>
      </div>

      <Card className="stack stack--sm">
        <p className="tiny">{dataSourceLine(check.evaluation.judgeDate, check.evaluation.ruleVersion, check.evaluation.dataSource)}</p>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
