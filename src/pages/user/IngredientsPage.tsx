import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { Card, Disclaimer, Filters, FunctionCard, Notice, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { allergenById, ingredients, manifest } from '../../lib/seed'
import { useKV } from '../../lib/store'
import type { Ingredient } from '../../lib/types'

/* 种子里的 additive 字段是 { cns, functions } 对象，类型声明写的是 string，这里按实际结构读取 */
type AdditiveRef = { cns: string; functions: string[] }

function additiveRefOf(ing: Ingredient): AdditiveRef | null {
  const raw = (ing as unknown as { additive?: AdditiveRef | string | null }).additive
  if (!raw || typeof raw === 'string') return null
  return raw
}

function usePending(q: string): { applied: string; busy: boolean } {
  const applied = useDeferredValue(q)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (applied === q) {
      setBusy(false)
      return
    }
    const t = window.setTimeout(() => setBusy(true), 160)
    return () => window.clearTimeout(t)
  }, [q, applied])
  return { applied, busy }
}

function suggest(q: string, list: Ingredient[]): Ingredient[] {
  const chars = Array.from(new Set(q.replace(/\s+/g, '').split('')))
  if (!chars.length) return []
  return list
    .map((i) => ({ i, score: chars.filter((c) => i.name.includes(c) || i.aliases.some((a) => a.includes(c))).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.i)
}

const PAGE_SIZE = 24

/**
 * 成分词典 `/ingredients`（09 §2.9）
 * 搜索（名称 / 别名 / 类别 / CNS）、类别筛选、首字索引、最近查询（本机）、词条卡。
 */
export default function IngredientsPage() {
  const [q, setQ] = useState('')
  const { applied, busy } = usePending(q)
  const [bucket, setBucket] = useState('all')
  const [cat, setCat] = useState('全部')
  const [first, setFirst] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [recent, setRecent] = useKV<string[]>('recent:ingredients', [])

  const categories = useMemo(() => ['全部', ...Array.from(new Set(ingredients.map((i) => i.category)))], [])
  const firstChars = useMemo(() => {
    const map = new Map<string, number>()
    for (const i of ingredients) {
      const c = i.name.slice(0, 1)
      map.set(c, (map.get(c) ?? 0) + 1)
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
  }, [])

  const withRef = useMemo(() => ingredients.filter((i) => additiveRefOf(i) !== null).length, [])
  const withAllergen = useMemo(() => ingredients.filter((i) => i.allergens.length > 0).length, [])

  const list = useMemo(() => {
    const key = applied.trim().toLowerCase()
    return ingredients.filter((i) => {
      const ref = additiveRefOf(i)
      const isAdditive = i.category === '食品添加剂' || ref !== null
      if (bucket === 'additive' && !isAdditive) return false
      if (bucket === 'plain' && isAdditive) return false
      if (cat !== '全部' && i.category !== cat) return false
      if (first && i.name.slice(0, 1) !== first) return false
      if (!key) return true
      return (
        i.name.toLowerCase().includes(key) ||
        i.aliases.some((a) => a.toLowerCase().includes(key)) ||
        i.category.toLowerCase().includes(key) ||
        i.summary.toLowerCase().includes(key) ||
        (ref?.cns ?? '').toLowerCase().includes(key)
      )
    })
  }, [applied, bucket, cat, first])

  useEffect(() => {
    setLimit(PAGE_SIZE)
  }, [applied, bucket, cat, first])

  const remember = (term: string) => {
    const t = term.trim()
    if (!t) return
    setRecent((prev) => [t, ...prev.filter((x) => x !== t)].slice(0, 8))
  }

  const shown = list.slice(0, limit)
  const filtered = bucket !== 'all' || cat !== '全部' || first !== '' || applied.trim() !== ''
  const seedFile = manifest.files.find((f) => f.file === 'ingredients.json')

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="成分词典" title="配料表里的词，查这里" lead="把配料表上的词翻译成人话：是什么、属于哪一类、要不要提示致敏。只解释词义，不评价好坏。" />

      <Card tape="left" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="apple" size={40} />
              <span className="u1-hero__title">先搜一个词</span>
            </div>
            <p className="u1-hero__text">支持名称、别名、类别和 CNS 号。词条来自种子数据，没有收录的词会明确告诉你“尚未收录”。</p>
            <SearchBar value={q} onChange={setQ} onSubmit={() => remember(q)} placeholder="搜配料名、别名或 CNS 号" ariaLabel="搜索成分词典" />
            {recent.length ? (
              <div className="u1-chiprow">
                <span className="tiny">最近查询：</span>
                {recent.map((r) => (
                  <button key={r} type="button" className="u1-index__chip" onClick={() => setQ(r)}>
                    {r}
                  </button>
                ))}
                <button type="button" className="link-btn" onClick={() => setRecent([])}>
                  清空记录
                </button>
              </div>
            ) : (
              <p className="tiny">还没有查询记录。搜过的词会留在这台设备上，方便回头再查。</p>
            )}
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="magnifier" text="我不判断哪种配料更好，只把词条和致敏提示摆出来。" />
          </div>
        </div>

        <div className="u1-stats">
          <div className="u1-stat">
            <div className="u1-stat__num">{ingredients.length}</div>
            <div className="u1-stat__label">条词条</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{categories.length - 1}</div>
            <div className="u1-stat__label">个类别</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{withRef}</div>
            <div className="u1-stat__label">条带 GB 2760 位置</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{withAllergen}</div>
            <div className="u1-stat__label">条标注致敏类别</div>
          </div>
        </div>
      </Card>

      <Section title="词条列表" sub={`共 ${list.length} 条${filtered ? '（已筛选）' : ''}`}>
        <div className="stack stack--sm">
          <Filters
            value={bucket}
            options={[
              { value: 'all', label: '全部' },
              { value: 'plain', label: '普通配料' },
              { value: 'additive', label: '食品添加剂' },
            ]}
            onChange={setBucket}
            ariaLabel="按大类筛选"
          />
          <Filters value={cat} options={categories.map((c) => ({ value: c, label: c }))} onChange={setCat} ariaLabel="按类别筛选" />
          <details className="u1-details">
            <summary>
              <Icon name="filter" size={16} />
              首字索引（{firstChars.length} 个首字）
            </summary>
            <div className="u1-details__body">
              <div className="u1-index">
                <button type="button" className="u1-index__chip" aria-pressed={first === ''} onClick={() => setFirst('')}>
                  全部
                </button>
                {firstChars.map(([c, n]) => (
                  <button
                    key={c}
                    type="button"
                    className="u1-index__chip"
                    aria-label={`${c} 开头，${n} 个词条`}
                    aria-pressed={first === c}
                    onClick={() => setFirst(first === c ? '' : c)}
                  >
                    {c}
                    <span className="tiny" style={{ marginLeft: 4, color: 'inherit' }}>
                      {n}
                    </span>
                  </button>
                ))}
              </div>
              <p className="tiny u1-gap-top">词库没有拼音字段，这里按名称首字索引，不做拼音归类。</p>
            </div>
          </details>
        </div>

        {busy ? (
          <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        ) : list.length ? (
          <>
            <div className="u1-words u1-gap-top">
              {shown.map((i) => {
                const ref = additiveRefOf(i)
                return (
                  <Link key={i.id} to={`/ingredients/${i.id}`} className="u1-word" onClick={() => remember(i.name)}>
                    <span className="u1-word__name">{i.name}</span>
                    {i.aliases.length ? <span className="u1-word__alias">别名：{i.aliases.join('、')}</span> : null}
                    <span className="u1-word__sum">{i.summary}</span>
                    <span className="u1-word__foot">
                      <span className="tag tag--plain">{i.category}</span>
                      {ref ? <span className="tag tag--stone num">CNS {ref.cns}</span> : null}
                      {i.allergens.map((a) => (
                        <span key={a} className="tag tag--ochre">
                          {allergenById.get(a)?.name ?? a}
                        </span>
                      ))}
                      <span className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                        看词条
                        <Icon name="chevron-right" size={16} />
                      </span>
                    </span>
                  </Link>
                )
              })}
            </div>
            {shown.length < list.length ? (
              <div className="row row--between u1-gap-top">
                <span className="count">
                  已显示 {shown.length} / {list.length} 条
                </span>
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                  再看 {Math.min(PAGE_SIZE, list.length - shown.length)} 条
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <Card className="u1-gap-top">
            <EmptyState
              art="card"
              title="这个词条还没有收录"
              text={`词典里没有匹配「${applied.trim() || first || cat}」的词条。可以提交补充，或者先用标签翻译看看相近的词。`}
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      setQ('')
                      setBucket('all')
                      setCat('全部')
                      setFirst('')
                    }}
                  >
                    清空筛选
                  </button>
                  <Link className="btn btn--primary btn--sm" to={`/translate?text=${encodeURIComponent(applied.trim() || first)}`}>
                    去标签翻译
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/contribute">
                    提交补充
                  </Link>
                </>
              }
            />
            {suggest(applied.trim() || first, ingredients).length ? (
              <div className="stack stack--sm u1-gap-top">
                <p className="tiny">相近词条：</p>
                <div className="u1-chiprow">
                  {suggest(applied.trim() || first, ingredients).map((s) => (
                    <Link key={s.id} to={`/ingredients/${s.id}`} className="tag tag--plain">
                      {s.name}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        )}
      </Section>

      <Section title="相关的几本词典" sub="同一套种子数据，互相跳转">
        <div className="desk">
          <FunctionCard to="/additives" icon="molecule" title="添加剂查询" hint="按功能类别查 CNS" />
          <FunctionCard to="/translate" icon="translate" title="标签翻译" hint="粘贴配料表逐词看" />
          <FunctionCard to="/claims" icon="checklist" title="声称词典" hint="每句话的条件" />
          <FunctionCard to="/standards" icon="qbook" title="标准条款库" hint="条款原文与生效日" />
          <FunctionCard to="/topics/t-allergen" icon="booklet" title="致敏专题" hint="八类致敏物质" />
        </div>
      </Section>

      <Card className="card--flat stack stack--sm">
        <p className="tiny">
          词条来源：{seedFile?.source ?? '种子数据'} · 词条状态：{seedFile?.status ?? '未标注'} · 数据更新 {manifest.updatedAt} <SourceBadge kind="ref" />
        </p>
        <p className="tiny">词库目前没有“营养强化剂”类词条，这一类在添加剂查询里按功能类别查看。</p>
        <Notice tone="sand">词条只解释词义与致敏映射，不做安全性评价，也不代表某种配料的用量。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
