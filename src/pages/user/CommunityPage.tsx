import '../../styles/u3.css'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Field, Filters, Notice, PageHead, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { allProductById, allProducts } from '../../lib/seed'
import {
  NOTE_TAGS,
  addNote,
  getHistory,
  getProduct,
  getProfile,
  listHistory,
  listLikedNotes,
  listNotes,
  listProducts,
  toggleLikedNote,
  type Note,
} from '../../lib/models'
import { DEMO_COMMUNITY_NOTES } from '../../lib/demoData'
import { mascotReact } from '../../lib/mascotBus'
import { getIdentity, storageAvailable } from '../../lib/store'

/**
 * 商品笔记 `/community`
 * 社区共享笔记 + 我的笔记，全部挂在商品下面；可以写口语化感受并选填关联标签，也可以给有帮助的笔记点赞。
 */

type FilterKey = 'all' | 'shared' | 'mine'

/** 社区共享笔记：模拟社区用户的真实体验，所有访客可见 */
const SHARED_NOTES: Note[] = DEMO_COMMUNITY_NOTES.map((n) => ({ ...n, tags: [...n.tags] }))

const QUICK_OPENERS = [
  '这个糖好好吃，只不过热量有点高，一颗解馋刚刚好',
  '味道很合我口味，下次还会再买',
  '和上次买的味道一样，包装换了新版本',
]

function sourceOf(productId: string): { kind: SourceKind; label: string } {
  const known = allProductById.get(productId)
  if (known?.source === 'demo') return { kind: 'demo', label: '示例商品' }
  if (known?.source === 'provided') return { kind: 'provided', label: '社区上传档案' }
  if (getHistory(productId)) return { kind: 'photo', label: '我的核验' }
  if (getProduct(productId)) return { kind: 'merchant', label: '商家产品' }
  return { kind: 'crowd', label: '来源不明' }
}

function resultLink(productId: string): string | undefined {
  if (getHistory(productId) || allProductById.has(productId) || getProduct(productId)) return `/result/${productId}`
  return undefined
}

function productMeta(productId: string): string {
  const known = allProductById.get(productId)
  if (known) return [known.brand, known.spec, known.category].filter(Boolean).join(' · ')
  const mine = getProduct(productId)
  if (mine) return [mine.spec, mine.category].filter(Boolean).join(' · ')
  return ''
}

function thumbOf(productId: string): string | undefined {
  const file = allProductById.get(productId)?.images?.front
  return file ? `/archive/${file}` : undefined
}

function fmtAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('zh-CN')
}

export default function CommunityPage() {
  const [params] = useSearchParams()
  const queryProductId = (params.get('productId') ?? '').trim()
  const queryFilter = params.get('filter') === 'mine' ? 'mine' : 'all'
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [filter, setFilter] = useState<FilterKey>(queryFilter)
  const [tick, setTick] = useState(0)
  const [productId, setProductId] = useState(queryProductId)
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (queryProductId) setProductId(queryProductId)
  }, [queryProductId])

  useEffect(() => {
    setFilter(queryFilter)
  }, [queryFilter])

  const mine = useMemo(() => (storageOk ? listNotes() : []), [storageOk, tick])
  const likedIds = useMemo(() => (storageOk ? listLikedNotes() : []), [storageOk, tick])
  const myName = useMemo(() => getProfile().nickname || getIdentity('user').nickname || '我', [tick])

  const productOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const r of listHistory()) map.set(r.id, r.name)
    for (const p of allProducts) if (!map.has(p.id)) map.set(p.id, p.name)
    for (const p of listProducts()) if (!map.has(p.id)) map.set(p.id, p.name)
    if (queryProductId && !map.has(queryProductId)) {
      const known = allProductById.get(queryProductId)
      const history = getHistory(queryProductId)
      const merchant = getProduct(queryProductId)
      const name = known?.name ?? history?.name ?? merchant?.name
      if (name) map.set(queryProductId, name)
    }
    return [...map.entries()]
  }, [tick, queryProductId])

  const selectedName = productOptions.find(([id]) => id === productId)?.[1] ?? ''

  const visible = useMemo(() => {
    const sorted = (list: Note[]) => [...list].sort((a, b) => b.at.localeCompare(a.at))
    if (filter === 'mine') return sorted(mine)
    if (filter === 'shared') return sorted(SHARED_NOTES)
    return sorted([...SHARED_NOTES, ...mine])
  }, [filter, mine])

  const mineIds = useMemo(() => new Set(mine.map((n) => n.id)), [mine])

  const filterOptions = useMemo(
    () => [
      { value: 'all' as const, label: `全部 ${SHARED_NOTES.length + mine.length}` },
      { value: 'shared' as const, label: `示例动态 ${SHARED_NOTES.length}` },
      { value: 'mine' as const, label: `我的笔记 ${mine.length}` },
    ],
    [mine.length],
  )

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]))
    setFormError('')
  }

  const submit = () => {
    if (!productId) {
      setFormError('先选一件商品。')
      return
    }
    const clean = text.trim()
    if (!clean && !tags.length) {
      setFormError('写一句感受，或选一个关联项，都可以发布。')
      return
    }
    const name = selectedName || allProductById.get(productId)?.name || getHistory(productId)?.name || getProduct(productId)?.name || '未命名商品'
    addNote({
      productId,
      productName: name,
      text: clean || undefined,
      tags,
      author: myName,
    })
    setText('')
    setTags([])
    setFormError('')
    setFilter((prev) => (prev === 'shared' ? 'all' : prev))
    setTick((t) => t + 1)
    toast(`已发布笔记：${name}`, { actionLabel: '看我的笔记', actionTo: '/community?filter=mine' })
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="社区" title="商品笔记" lead="把吃过的真实感受写在商品下面，帮下一位挑选的人少踩雷。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，笔记暂时读不出来也写不进去。社区动态仍可浏览。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="社区"
        title="商品笔记"
        lead="把吃过的真实感受写在商品下面：好吃、踩雷、配料变化，都能帮到下一位挑选的人。"
      />

      <Notice tone="sand">
        社区动态里带「示例笔记」角标的是合成演示内容，用于展示笔记与「有帮助」互动；你写的笔记只保存在本机，会挂在对应商品下面并在「我的笔记」里找到。
      </Notice>

      <Card className="card--sunken">
        <MascotNote
          pose="write"
          text="挑一件商品，像跟朋友聊天一样写两句——「这个糖好好吃，只不过热量有点高」，真实就够了。"
        />
      </Card>

      <Section title="写一条" sub="选商品、写两句感受，也可以顺手加个标签" id="write">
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

          <Field
            label="写点感受"
            htmlFor="cm-text"
            hint="像跟朋友聊天一样：好不好吃、甜不甜、会不会再买…最多 140 字。"
            error={formError && productId ? formError : undefined}
            badge={
              <span className="tiny num" style={{ marginLeft: 'auto' }}>
                {text.length}/140
              </span>
            }
          >
            <textarea
              id="cm-text"
              className="textarea"
              value={text}
              maxLength={140}
              placeholder="例如：这个糖好好吃，只不过热量有点高，一颗解馋刚刚好。"
              onChange={(e) => {
                setText(e.target.value)
                setFormError('')
              }}
            />
          </Field>

          <div className="chiprow">
            <span className="tiny">没想好怎么写？试试：</span>
            {QUICK_OPENERS.map((x) => (
              <button
                key={x}
                type="button"
                className="filter"
                onClick={() => {
                  setText(x)
                  setFormError('')
                }}
              >
                {x}
              </button>
            ))}
          </div>

          <Field label="关联标签（选填）" hint="点选最贴近的感受或变化，也可以不选。">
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
              发布笔记
              <Icon name="arrow-right" size={18} />
            </button>
            {productId ? (
              <Link className="btn btn--ghost" to={`/result/${productId}`}>
                看这件的结论
              </Link>
            ) : null}
          </div>
          <p className="tiny">
            {selectedName ? `发布后会挂在「${selectedName}」下面，也能在「我的档案」里找到。` : '发布后会挂在对应商品下面，也能在「我的档案」里找到。'}
          </p>
        </Card>
      </Section>

      <Section title="笔记" sub={`共 ${SHARED_NOTES.length + mine.length} 条 · 示例动态 ${SHARED_NOTES.length} 条 · 我的 ${mine.length} 条`}>
        <div className="stack">
          <Filters value={filter} options={filterOptions} onChange={setFilter} ariaLabel="筛选笔记来源" />

          {visible.length ? (
            <div className="u3-note-feed">
              {visible.map((n) => {
                const src = sourceOf(n.productId)
                const to = resultLink(n.productId)
                const thumb = thumbOf(n.productId)
                const meta = productMeta(n.productId)
                const liked = likedIds.includes(n.id)
                const likeCount = (n.likes ?? 0) + (liked ? 1 : 0)
                const author = n.author || myName
                const isMineNote = mineIds.has(n.id)
                const productBody = (
                  <>
                    <span className="u3-notecard__thumb" aria-hidden="true">
                      {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Icon name="edit" size={20} />}
                    </span>
                    <span className="u3-notecard__product-text">
                      <strong className="u3-wrap-text">{n.productName}</strong>
                      {meta ? <span className="tiny">{meta}</span> : null}
                    </span>
                  </>
                )
                return (
                  <Card key={n.id} className="u3-notecard stack stack--sm">
                    <div className="u3-notecard__product">
                      {to ? (
                        <Link className="u3-notecard__product-link" to={to}>
                          {productBody}
                        </Link>
                      ) : (
                        <span className="u3-notecard__product-link">{productBody}</span>
                      )}
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <SourceBadge kind={src.kind} label={src.label} />
                        {isMineNote ? <span className="tag tag--moss">我的笔记</span> : <SourceBadge kind="demo" label="示例笔记" />}
                      </div>
                    </div>
                    {n.text ? <p className="u3-notecard__text">{n.text}</p> : null}
                    {n.tags.length ? (
                      <div className="chiprow">
                        {n.tags.map((t) => (
                          <span className="tag tag--plain" key={t}>
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="u3-notecard__foot">
                      <span className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
                        <span className="u3-note__avatar" aria-hidden="true">
                          {author.slice(0, 1)}
                        </span>
                        <span className="tiny">{author}</span>
                        <span className="tiny num">{fmtAt(n.at)}</span>
                      </span>
                      <button
                        type="button"
                        className="u3-helpful"
                        aria-pressed={liked}
                        onClick={() => {
                          const nextLiked = !liked
                          toggleLikedNote(n.id)
                          setTick((t) => t + 1)
                          mascotReact({
                            pose: nextLiked ? 'thumb' : 'wave',
                            face: nextLiked ? 'happy' : 'smile',
                            message: nextLiked ? '「有帮助」+1，谢谢你的反馈！' : '已取消「有帮助」标记。',
                            tone: nextLiked ? 'success' : 'note',
                          })
                        }}
                      >
                        <Icon name="heart" size={15} />
                        有帮助 {likeCount}
                      </button>
                    </div>
                  </Card>
                )
              })}
            </div>
          ) : (
            <Card>
              <EmptyState
                art="board"
                title={filter === 'mine' ? '还没写笔记' : '还没有笔记'}
                text="挑一件商品，写两句真实感受，第一条随时可以开始。"
                actions={
                  <a className="btn btn--soft btn--sm" href="#cm-product">
                    去写一条
                  </a>
                }
              />
            </Card>
          )}
        </div>
      </Section>
    </div>
  )
}
