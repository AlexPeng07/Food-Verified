import '../../styles/u3.css'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Filters, Notice, PageHead, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { allProductById, allProducts, archiveProducts } from '../../lib/seed'
import { NOTE_TAGS, addNote, getHistory, getProduct, listHistory, listNotes, listProducts, type Note } from '../../lib/models'
import { DEMO_COMMUNITY_NOTES } from '../../lib/demoData'
import { storageAvailable } from '../../lib/store'

/**
 * 社区 `/community`（09 §2.13）
 * 只读示例笔记 + 本机笔记，全部挂在商品下面；发布必须先选商品与关联项。
 * 笔记只保存在当前浏览器；示例内容不可编辑。无本机内容时显示示例笔记。
 */

type FilterKey = 'all' | 'shared' | 'example' | 'mine'

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'shared', label: `社区 ${DEMO_COMMUNITY_NOTES.length}` },
  { value: 'mine', label: '我的' },
  { value: 'example', label: '示例' },
]

/** 社区共享笔记：由模拟用户「我爱吃吃」发布，所有访客可见 */
const SHARED_NOTES: Note[] = DEMO_COMMUNITY_NOTES.map((n) => ({ ...n }))

/** 示例笔记：由社区上传商品 + 预设关联项拼出，只读，仅用于展示页面结构，不是真实用户内容 */
const EXAMPLE_NOTES: (Note & { example: true })[] = archiveProducts.slice(0, 4).map((p, i) => ({
  id: `example-${p.id}`,
  productId: p.id,
  productName: p.name,
  tags: [NOTE_TAGS[i % NOTE_TAGS.length], NOTE_TAGS[(i + 4) % NOTE_TAGS.length]],
  at: '',
  example: true as const,
}))

function sourceOf(productId: string): { kind: SourceKind; label: string } {
  if (getHistory(productId)) return { kind: 'photo', label: '我的核验' }
  const known = allProductById.get(productId)
  if (known?.source === 'demo') return { kind: 'demo', label: '示例商品' }
  if (known?.source === 'provided') return { kind: 'provided', label: '社区上传档案' }
  if (getProduct(productId)) return { kind: 'merchant', label: '商家产品' }
  return { kind: 'crowd', label: '来源不明' }
}

function resultLink(productId: string): string | undefined {
  if (getHistory(productId) || allProductById.get(productId) || getProduct(productId)) return `/result/${productId}`
  return undefined
}

function fmtAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('zh-CN')
}

export default function CommunityPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [filter, setFilter] = useState<FilterKey>('all')
  const [tick, setTick] = useState(0)
  const [productId, setProductId] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [formError, setFormError] = useState('')

  const mine = useMemo(() => (storageOk ? listNotes() : []), [storageOk, tick])

  const productOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const r of listHistory()) map.set(r.id, r.name)
    for (const p of allProducts) if (!map.has(p.id)) map.set(p.id, p.name)
    for (const p of listProducts()) if (!map.has(p.id)) map.set(p.id, p.name)
    return [...map.entries()]
  }, [tick])

  const visible = useMemo(() => {
    if (filter === 'mine') return mine
    if (filter === 'example') return EXAMPLE_NOTES
    if (filter === 'shared') return SHARED_NOTES
    return [...SHARED_NOTES, ...mine, ...EXAMPLE_NOTES]
  }, [filter, mine])

  const groups = useMemo(() => {
    const map = new Map<string, { productId: string; productName: string; notes: (Note & { example?: boolean })[] }>()
    for (const n of visible) {
      const g = map.get(n.productId) ?? { productId: n.productId, productName: n.productName, notes: [] }
      g.notes.push(n)
      map.set(n.productId, g)
    }
    return [...map.values()]
  }, [visible])

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))
    setFormError('')
  }

  const submit = () => {
    if (!productId) {
      setFormError('先选一件商品。')
      return
    }
    if (!tags.length) {
      setFormError('至少选一个关联项。')
      return
    }
    const name = productOptions.find(([id]) => id === productId)?.[1] ?? '未命名商品'
    addNote({ productId, productName: name, tags })
    setTags([])
    setFormError('')
    setTick((t) => t + 1)
    toast(`已保存笔记：${name}`)
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="社区" title="标签笔记" lead="笔记都挂在商品下面，保存在你的个人空间。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，笔记读不出来也写不进去。示例笔记仍可浏览。"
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
      <PageHead eyebrow="社区" title="标签笔记" lead="每条笔记都挂在商品下面，保存在你的个人空间。示例笔记只读，不能编辑。" />

      <Notice tone="sand">笔记保存在你的个人空间，仅自己可见。</Notice>

      <Card className="card--sunken">
        <MascotNote pose="write" text="写下第一条（仅自己可见）。先选一件商品，再选一个关联项，不用自己写句子。" />
      </Card>

      <Section title="写一条" sub="只接收预设关联项，不接收自由文本">
        <Card className="stack">
          <Field label="商品" htmlFor="cm-product" error={formError && !productId ? formError : undefined}>
            <select
              id="cm-product"
              className="select"
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value)
                setFormError('')
              }}
            >
              <option value="">选一件商品</option>
              {productOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="关联项" hint="可多选；没有合适的就先不写" error={formError && productId ? formError : undefined}>
            <div className="chiprow">
              {NOTE_TAGS.map((tag) => (
                <button key={tag} type="button" className="filter" aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                  {tag}
                </button>
              ))}
            </div>
          </Field>

          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={submit}>
              保存笔记
              <Icon name="arrow-right" size={18} />
            </button>
            {productId ? (
              <Link className="btn btn--ghost" to={`/result/${productId}`}>
                看这件的结论
              </Link>
            ) : null}
          </div>
          <p className="tiny">笔记没有点赞、评论和排行榜；它只是你自己的核对记录。</p>
        </Card>
      </Section>

      <Section title="笔记" sub={`社区 ${SHARED_NOTES.length} 条 · 我的 ${mine.length} 条 · 示例 ${EXAMPLE_NOTES.length} 条`}>
        <div className="stack">
          <Filters value={filter} options={FILTER_OPTIONS} onChange={setFilter} ariaLabel="筛选笔记来源" />

          {groups.length ? (
            <div className="stack">
              {groups.map((g) => {
                const src = sourceOf(g.productId)
                const to = resultLink(g.productId)
                return (
                  <Card key={g.productId} className="stack stack--sm">
                    <div className="row row--between">
                      <strong className="u3-wrap-text">{g.productName}</strong>
                      <SourceBadge kind={src.kind} label={src.label} />
                    </div>
                    <div className="stack stack--sm">
                      {g.notes.map((n) => (
                        <div className="u3-note" key={n.id}>
                          <div className="u3-note__head">
                            <div className="chiprow">
                              {n.tags.map((t) => (
                                <span className="tag tag--plain" key={t}>
                                  {t}
                                </span>
                              ))}
                            </div>
                            {'example' in n && n.example ? (
                              <span className="tag tag--stone">示例</span>
                            ) : (
                              <span className="row" style={{ gap: 6 }}>
                                {n.author ? <span className="tag tag--moss">{n.author}</span> : null}
                                <span className="tiny num">{fmtAt(n.at)}</span>
                              </span>
                            )}
                          </div>
                          {'example' in n && n.example ? <p className="tiny">示例笔记，用于说明页面结构。</p> : null}
                        </div>
                      ))}
                    </div>
                    {to ? (
                      <Link className="link-btn" to={to}>
                        看这件的结论
                      </Link>
                    ) : (
                      <span className="tiny">这件商品的核验记录已不存在，笔记仍保留。</span>
                    )}
                  </Card>
                )
              })}
            </div>
          ) : (
            <Card>
              <EmptyState
                art="board"
                title="还没有笔记"
                text="写下第一条（仅自己可见）：在上面选一件商品，再选一个关联项。"
                actions={
                  <>
                    <button type="button" className="btn btn--soft btn--sm" onClick={() => setFilter('all')}>
                      先看示例笔记
                    </button>
                    <a className="btn btn--ghost btn--sm" href="#cm-product">
                      去写一条
                    </a>
                  </>
                }
              />
            </Card>
          )}

          {filter !== 'mine' && !mine.length ? (
            <p className="tiny">
              还没有个人笔记，下面是示例内容。{COPY.demoNote} <SourceBadge kind="demo" />
            </p>
          ) : null}
        </div>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
