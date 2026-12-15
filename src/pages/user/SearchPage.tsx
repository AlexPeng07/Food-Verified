import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/search.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, PageHead } from '../../components/ui'
import {
  SEARCH_KIND_LABEL,
  SEARCH_KIND_ORDER,
  SEARCH_SUGGESTIONS,
  buildCompositionHit,
  searchAll,
  type SearchGroup,
  type SearchHit,
  type SearchKind,
} from '../../lib/globalSearch'
import { loadComposition } from '../../lib/seed'
import { DATA_COUNTS, TOTAL_DATA_COUNT } from '../../lib/dataStats'
import { mascotReact } from '../../lib/mascotBus'
import { matchCompositionName } from '../../lib/foodSearch'

/**
 * 全站搜索 `/search?q=`
 * 一次搜索覆盖商品档案、全部食物数据（精选、全量成分表、GI、嘌呤）、声称规则、标准条款、
 * 成分词、添加剂、术语、话术、问答、专题、食谱、储存、闯关、商家公示、社区笔记与功能入口。
 */

const SHOW_FIRST = 7

function coverCounts() {
  return [
    {
      label: '商品档案',
      value: DATA_COUNTS.products,
      unit: '件',
      detail: `社区上传 ${DATA_COUNTS.archiveProducts} 件 · 合成示例 ${DATA_COUNTS.demoProducts} 件`,
    },
    {
      label: '食物数据',
      value: DATA_COUNTS.foodTotal,
      unit: '条',
      detail: `精选 ${DATA_COUNTS.foodReference} · 全量成分表 ${DATA_COUNTS.composition.toLocaleString('zh-CN')} · GI ${DATA_COUNTS.gi} · 嘌呤 ${DATA_COUNTS.purine}`,
    },
    { label: '声称规则', value: DATA_COUNTS.claims, unit: '条', detail: '含量声称、比较声称与功能声称条件' },
    {
      label: '标准与条款',
      value: DATA_COUNTS.standards + DATA_COUNTS.clauses,
      unit: '条',
      detail: `${DATA_COUNTS.standards} 项标准 · ${DATA_COUNTS.clauses} 条可引用条款`,
    },
    { label: '成分词条', value: DATA_COUNTS.ingredients, unit: '个', detail: '常见配料词义与致敏映射' },
    { label: '食品添加剂', value: DATA_COUNTS.additives, unit: '条', detail: '已核对 CNS、INS 与功能类别' },
    { label: '致敏物质', value: DATA_COUNTS.allergens, unit: '类', detail: '八类致敏物质与隐性名称' },
    {
      label: '术语 / 话术',
      value: DATA_COUNTS.glossary + DATA_COUNTS.myths,
      unit: '条',
      detail: `术语 ${DATA_COUNTS.glossary} 条 · 话术拆解 ${DATA_COUNTS.myths} 条`,
    },
    {
      label: '问答 / 专题 / 食谱 / 储存 / 闯关',
      value: DATA_COUNTS.faqs + DATA_COUNTS.topics + DATA_COUNTS.recipes + DATA_COUNTS.storage + DATA_COUNTS.quiz,
      unit: '条',
      detail: `问答 ${DATA_COUNTS.faqs} · 专题 ${DATA_COUNTS.topics} · 食谱 ${DATA_COUNTS.recipes} · 储存 ${DATA_COUNTS.storage} · 闯关 ${DATA_COUNTS.quiz}`,
    },
  ]
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlight(text: string, query: string): ReactNode {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRe)
  if (!tokens.length) return text
  let re: RegExp
  try {
    re = new RegExp(`(${tokens.join('|')})`, 'gi')
  } catch {
    return text
  }
  const parts = text.split(re)
  if (parts.length <= 1) return text
  return parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))
}

function mergeGroups(groups: SearchGroup[], fullFoods: SearchHit[]): SearchGroup[] {
  const next = groups.map((g) => ({ ...g, hits: [...g.hits] }))
  if (fullFoods.length) {
    let foodGroup = next.find((g) => g.kind === 'food')
    if (!foodGroup) {
      foodGroup = { kind: 'food', label: SEARCH_KIND_LABEL.food, hits: [] }
      next.push(foodGroup)
    }
    const seen = new Set(foodGroup.hits.map((h) => h.title.replace(/\s+/g, '').toLowerCase()))
    for (const h of fullFoods) {
      const key = h.title.replace(/\s+/g, '').toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      foodGroup.hits.push(h)
    }
  }
  return next
    .filter((g) => g.hits.length > 0)
    .sort((a, b) => SEARCH_KIND_ORDER.indexOf(a.kind) - SEARCH_KIND_ORDER.indexOf(b.kind))
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const qParam = (params.get('q') ?? '').trim()
  const [draft, setDraft] = useState(qParam)
  const [active, setActive] = useState<'all' | SearchKind>('all')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [fullFoods, setFullFoods] = useState<SearchHit[]>([])
  const [fullState, setFullState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    setDraft(qParam)
    setActive('all')
    setExpanded({})
  }, [qParam])

  /* 异步加载全量成分表（3477 条），把站内全部食物也纳入搜索 */
  useEffect(() => {
    if (!qParam) {
      setFullFoods([])
      setFullState('idle')
      return
    }
    let alive = true
    setFullState('loading')
    loadComposition()
      .then((list) => {
        if (!alive) return
        const hits: SearchHit[] = []
        for (let i = 0; i < list.length && hits.length < 80; i += 1) {
          const it = list[i]
          if (!matchCompositionName(it.name, qParam)) continue
          hits.push(
            buildCompositionHit(
              `${it.source === '中国食物成分表' ? 'c' : 'm'}-${i}`,
              it.name,
              it.energyKcal,
              it.protein,
              it.sodium,
            ),
          )
        }
        setFullFoods(hits)
        setFullState('ready')
      })
      .catch(() => {
        if (!alive) return
        setFullFoods([])
        setFullState('error')
      })
    return () => {
      alive = false
    }
  }, [qParam])

  const base = useMemo(() => searchAll(qParam, 10), [qParam])
  const groups = useMemo(() => mergeGroups(base.groups, fullFoods), [base, fullFoods])
  const total = useMemo(() => groups.reduce((n, g) => n + g.hits.length, 0), [groups])
  const visibleGroups = active === 'all' ? groups : groups.filter((g) => g.kind === active)

  const submit = (value?: string) => {
    const next = (value ?? draft).trim()
    if (next) {
      mascotReact({
        pose: 'search',
        face: 'happy',
        message: `开始翻找「${next.slice(0, 10)}」相关的商品、食物和标准…`,
        tone: 'info',
      })
    }
    setParams(next ? { q: next } : {})
  }

  const goto = (word: string) => {
    setDraft(word)
    setParams({ q: word })
  }

  const coverage = useMemo(coverCounts, [])

  return (
    <div className="stack stack--lg searchpage">
      <PageHead
        eyebrow="全站搜索"
        title="搜一次，把站内信息都翻出来"
        lead={`平台已收录 ${TOTAL_DATA_COUNT.toLocaleString('zh-CN')} 条可检索数据：商品档案、全部食物数据、声称规则、标准条款、成分词、添加剂、商家公示、商品笔记和功能入口，都在同一个搜索里。`}
      />

      <Card className="card--sunken">
        <MascotNote pose="search" text="输入关键词，我会把商品、食物、声称、条款、笔记和功能入口一起翻出来；全量成分表也会同步补全。" />
      </Card>

      <Card className="searchpage__box stack stack--sm">
        <form
          className="search searchpage__form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Icon name="search" size={20} />
          <input
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="搜商品、食物、声称、标准、商家、笔记或功能"
            aria-label="全站搜索"
          />
          {draft ? (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setDraft('')
                setParams({})
              }}
            >
              清空
            </button>
          ) : null}
          <button type="submit" className="btn btn--primary btn--sm">
            搜索
          </button>
        </form>
        <div className="chiprow">
          <span className="tiny searchpage__hint">试试：</span>
          {SEARCH_SUGGESTIONS.map((w) => (
            <button key={w} type="button" className="filter" aria-pressed={qParam === w} onClick={() => goto(w)}>
              {w}
            </button>
          ))}
        </div>
      </Card>

      {!qParam ? (
        <>
          <section className="searchpage__cover" aria-label="平台数据覆盖">
            <div className="searchpage__cover-head">
              <span className="tag tag--moss" style={{ alignSelf: 'flex-start' }}>
                数据覆盖
              </span>
              <h2 className="section__title">
                平台已收录 <b className="num">{TOTAL_DATA_COUNT.toLocaleString('zh-CN')}</b> 条可检索数据
              </h2>
              <p className="tiny">商品档案、食物成分表、GI、嘌呤、声称规则、标准条款、词条、添加剂、问答与专题，全部接入同一个搜索框。</p>
            </div>
            {coverage.map((c) => (
              <div key={c.label} className="searchpage__stat">
                <b className="num">{c.value.toLocaleString('zh-CN')}</b>
                <span>
                  {c.label} <em>{c.unit}</em>
                </span>
                <small>{c.detail}</small>
              </div>
            ))}
          </section>
          <Card className="stack stack--sm">
            <h2 className="card__title">也可以直接去这些入口</h2>
            <div className="searchpage__links">
              <Link className="btn btn--soft btn--sm" to="/products">
                商品档案库
              </Link>
              <Link className="btn btn--soft btn--sm" to="/foods">
                食物库
              </Link>
              <Link className="btn btn--soft btn--sm" to="/shops">
                商家公示
              </Link>
              <Link className="btn btn--soft btn--sm" to="/ai">
                小据 AI 工作台
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/claims">
                声称词典
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/standards">
                标准条款库
              </Link>
            </div>
            <p className="tiny">
              全量食物成分表、GI 分级与嘌呤数据会在输入关键词后一起检索；商家公示产品、商品笔记与每个功能入口同样能搜到。
            </p>
          </Card>
        </>
      ) : (
        <>
          <div className="searchpage__summary">
            <p className="searchpage__count" role="status" aria-live="polite">
              “<strong>{qParam}</strong>” 共找到 <b className="num">{total}</b> 条结果
              {groups.length ? `，覆盖 ${groups.length} 类内容` : ''}
              {fullState === 'loading' ? <span className="tiny"> · 正在补全全量成分表…</span> : null}
              {fullState === 'ready' && fullFoods.length ? <span className="tiny"> · 已同步全量成分表匹配</span> : null}
              {fullState === 'error' ? <span className="tiny"> · 全量成分表暂时未能加载，已显示精选食物结果</span> : null}
            </p>
            {groups.length > 1 ? (
              <div className="filters" role="group" aria-label="结果分类">
                <button type="button" className="filter" aria-pressed={active === 'all'} onClick={() => setActive('all')}>
                  全部
                  <span className="searchpage__chipcount">{total}</span>
                </button>
                {groups.map((g) => (
                  <button key={g.kind} type="button" className="filter" aria-pressed={active === g.kind} onClick={() => setActive(g.kind)}>
                    {g.label}
                    <span className="searchpage__chipcount">{g.hits.length}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {visibleGroups.length ? (
            <div className="stack stack--lg">
              {visibleGroups.map((g) => {
                const open = Boolean(expanded[g.kind])
                const shown = open ? g.hits : g.hits.slice(0, SHOW_FIRST)
                const rest = g.hits.length - shown.length
                return (
                  <section key={g.kind} className="searchpage__group" aria-label={g.label}>
                    <div className="searchpage__grouphead">
                      <h2 className="section__title">{g.label}</h2>
                      <span className="tiny">
                        {g.hits.length} 条{g.kind === 'food' && fullFoods.length ? '（含全量成分表）' : ''}
                      </span>
                    </div>
                    <div className="searchpage__hits">
                      {shown.map((h) => (
                        <Link key={h.id} to={h.to} className="search-hit">
                          <span className="search-hit__kind">{SEARCH_KIND_LABEL[h.kind]}</span>
                          <span className="search-hit__body">
                            <span className="search-hit__title">{highlight(h.title, qParam)}</span>
                            {h.snippet ? <span className="search-hit__snippet">{h.snippet}</span> : null}
                            {h.meta ? <span className="search-hit__meta">{h.meta}</span> : null}
                          </span>
                          <Icon name="chevron-right" size={18} />
                        </Link>
                      ))}
                    </div>
                    {rest > 0 ? (
                      <button
                        type="button"
                        className="link-btn searchpage__more"
                        onClick={() => setExpanded((prev) => ({ ...prev, [g.kind]: true }))}
                      >
                        展开其余 {rest} 条
                      </button>
                    ) : null}
                  </section>
                )
              })}
            </div>
          ) : fullState === 'loading' ? (
            <Card className="card--sunken">
              <p className="muted">正在把全量食物成分表一起找出来…</p>
            </Card>
          ) : (
            <Card>
              <EmptyState
                art="board"
                title={`没有搜到“${qParam}”`}
                text="换个更短的关键词再试一次；也可以直接拍照核验包装，或到商家公示页查看产品信息。"
                actions={
                  <>
                    <Link className="btn btn--primary btn--sm" to="/scan">
                      拍照核验
                    </Link>
                    <Link className="btn btn--soft btn--sm" to="/shops">
                      看商家公示
                    </Link>
                    <Link className="btn btn--ghost btn--sm" to="/products">
                      逛商品档案
                    </Link>
                  </>
                }
              />
            </Card>
          )}
        </>
      )}
    </div>
  )
}
