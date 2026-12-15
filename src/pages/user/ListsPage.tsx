import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { getBusiness, getHistory, getProduct, listFavorites, listLists, productToData, saveLists, type ShoppingList } from '../../lib/models'
import { uid } from '../../lib/store'
import { archiveProducts, allProductById, foodReference } from '../../lib/seed'
import { detectAllergens } from '../../lib/engine'
import type { ProductData } from '../../lib/types'

function resolveListProduct(id: string): { product: ProductData; to: string; kind: SourceKind; label: string } | undefined {
  const hist = getHistory(id)
  if (hist) return { product: hist.product, to: `/result/${id}`, kind: 'photo', label: '我的核验' }
  const known = allProductById.get(id)
  if (known) {
    return {
      product: known,
      to: `/products/${id}`,
      kind: known.source === 'demo' ? 'demo' : 'provided',
      label: known.source === 'demo' ? '示例' : '社区上传',
    }
  }
  const mp = getProduct(id)
  if (mp) return { product: productToData(mp, getBusiness()), to: `/result/${id}`, kind: 'merchant', label: '商家产品' }
  return undefined
}

/**
 * 购物清单 /lists?add=名称&productId= —— 清单只在本机，勾选即存
 */
export default function ListsPage() {
  const [params, setParams] = useSearchParams()
  const [lists, setLists] = useState<ShoppingList[]>(() => {
    const existing = listLists()
    if (existing.length) return existing
    const seeded: ShoppingList[] = [{ id: uid(), name: '本周采购', items: [] }]
    saveLists(seeded)
    return seeded
  })
  const [activeId, setActiveId] = useState(() => listLists()[0]?.id ?? '')
  const [draft, setDraft] = useState('')
  const [newName, setNewName] = useState('')

  const active = lists.find((l) => l.id === activeId) ?? lists[0]

  const persist = (next: ShoppingList[]) => {
    setLists(next)
    saveLists(next)
  }

  const addItem = (name: string, productId?: string) => {
    const clean = name.trim()
    if (!clean || !active) return
    if (active.items.some((i) => i.name === clean)) {
      toast(`「${clean}」已在清单「${active.name}」里`, { tone: 'sand' })
      return
    }
    const next = lists.map((l) =>
      l.id === active.id ? { ...l, items: [...l.items, { id: uid(), name: clean, productId, done: false }] } : l,
    )
    persist(next)
    setDraft('')
    const sp = new URLSearchParams(params)
    sp.delete('add')
    sp.delete('productId')
    setParams(sp, { replace: true })
    toast(`已加入清单「${active.name}」：${clean}`, { actionLabel: '去记一餐', actionTo: '/diary' })
  }

  const toggleItem = (itemId: string) => {
    if (!active) return
    const target = active.items.find((i) => i.id === itemId)
    persist(lists.map((l) => (l.id === active.id ? { ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) } : l)))
    if (target) toast(target.done ? `已标记未买：${target.name}` : `已标记已买：${target.name}`)
  }

  const removeItem = (itemId: string) => {
    if (!active) return
    const target = active.items.find((i) => i.id === itemId)
    persist(lists.map((l) => (l.id === active.id ? { ...l, items: l.items.filter((i) => i.id !== itemId) } : l)))
    if (target) toast(`已从清单移除：${target.name}`)
  }

  const createList = () => {
    const name = newName.trim() || `清单 ${lists.length + 1}`
    const next = [...lists, { id: uid(), name, items: [] }]
    persist(next)
    setActiveId(next[next.length - 1].id)
    setNewName('')
    toast(`已新建清单「${name}」`)
  }

  const fromQuery = params.get('add')

  const suggestions = useMemo(() => {
    const favs = listFavorites().map((id) => allProductById.get(id)).filter(Boolean)
    const demo = archiveProducts.slice(0, 6)
    const foods = foodReference.slice(0, 8).map((f) => f.name)
    return { favs: favs.slice(0, 4), demo, foods }
  }, [])

  const done = active?.items.filter((i) => i.done).length ?? 0

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="购物清单" title="要买的东西，先记下来" lead="清单保存在你的个人空间，买完一项勾一项，状态实时保存。" />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">从档案库或结果页点「加入购物清单」，条目会直接落到这里，并记下它对应哪件商品。</p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="card" size={84} />
          </div>
        </div>
      </Card>

      {fromQuery ? (
        <Card className="stack stack--sm">
          <Notice tone="moss">
            要把「{fromQuery}」加进「{active?.name ?? '清单'}」吗？
          </Notice>
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => addItem(fromQuery, params.get('productId') ?? undefined)}>
              加入清单
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                const sp = new URLSearchParams(params)
                sp.delete('add')
                sp.delete('productId')
                setParams(sp, { replace: true })
              }}
            >
              不用了
            </button>
          </div>
        </Card>
      ) : null}

      <Section title="我的清单" sub={`${lists.length} 份 · 当前「${active?.name ?? '—'}」`}>
        <div className="stack stack--sm">
          <div className="u1-chiprow">
            {lists.map((l) => (
              <button key={l.id} type="button" className="filter" aria-pressed={active?.id === l.id} onClick={() => setActiveId(l.id)}>
                {l.name}
                <span className="tiny" style={{ marginLeft: 4 }}>
                  {l.items.length}
                </span>
              </button>
            ))}
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <input
                className="input"
                style={{ minWidth: 120, maxWidth: 160, minHeight: 44, padding: '6px 10px' }}
                value={newName}
                placeholder="新清单名"
                aria-label="新清单名称"
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="button" className="btn btn--ghost btn--sm" onClick={createList}>
                <Icon name="plus" size={16} />
                新建
              </button>
            </div>
          </div>

          <Card className="stack">
            {active?.items.length ? (
              <>
                <div className="row row--between">
                  <span className="count">
                    已买 {done} / {active.items.length}
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      persist(lists.map((l) => (l.id === active.id ? { ...l, items: [] } : l)))
                      toast(`已清空清单「${active.name}」`)
                    }}
                  >
                    清空这一份
                  </button>
                </div>
                <div>
                  {active.items.map((i) => {
                    const resolved = i.productId ? resolveListProduct(i.productId) : undefined
                    const p = resolved?.product
                    const hits = p ? detectAllergens(p.ingredientsText) : []
                    return (
                      <div key={i.id} className={`u2-item${i.done ? ' is-done' : ''}`}>
                        <input type="checkbox" checked={i.done} onChange={() => toggleItem(i.id)} aria-label={`标记 ${i.name} 已买`} style={{ marginTop: 4 }} />
                        <div className="u2-item__main">
                          <div className="u2-item__name">{i.name}</div>
                          <div className="u2-item__meta">
                            {resolved && p ? (
                              <>
                                档案：{p.name} <SourceBadge kind={resolved.kind} label={resolved.label} />
                              </>
                            ) : (
                              '手动添加'
                            )}
                            {hits.length ? ` · 含致敏物质：${hits.map((h) => h.className).join('、')}` : ''}
                          </div>
                        </div>
                        {resolved ? (
                          <Link className="link-btn" to={resolved.to}>
                            看详情
                          </Link>
                        ) : null}
                        <button type="button" className="link-btn" onClick={() => removeItem(i.id)} aria-label={`移除 ${i.name}`}>
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              </>
            ) : (
              <EmptyState
                art="box"
                title="这份清单还是空的"
                text="从下面点一个常用项，或在结果页把商品加进来。"
                actions={
                  <>
                    <Link className="btn btn--primary btn--sm" to="/products">
                      去档案库挑几件
                    </Link>
                    <Link className="btn btn--ghost btn--sm" to="/scan">
                      先核验一件
                    </Link>
                  </>
                }
              />
            )}

            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <input
                className="input"
                value={draft}
                placeholder="加一项，如：原味酸奶"
                aria-label="添加清单条目"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addItem(draft)
                  }
                }}
              />
              <button type="button" className="btn btn--soft" onClick={() => addItem(draft)}>
                添加
              </button>
            </div>
            <p className="tiny">条目名仅在个人清单中使用，不会公开，也不进入任何社区内容。</p>
          </Card>
        </div>
      </Section>

      <Section title="常用项" sub="点一下加进当前清单">
        <div className="stack stack--sm">
          {suggestions.favs.length ? (
            <Card className="card--flat stack stack--sm">
              <strong className="tiny">我的收藏</strong>
              <div className="u1-chiprow">
                {suggestions.favs.map((p) => (
                  <button key={p!.id} type="button" className="filter" onClick={() => addItem(p!.name.replace('示例·', ''), p!.id)}>
                    {p!.name.replace('示例·', '')}
                  </button>
                ))}
              </div>
            </Card>
          ) : null}
          <Card className="card--flat stack stack--sm">
            <strong className="tiny">社区上传档案</strong>
            <div className="u1-chiprow">
              {suggestions.demo.map((p) => (
                <button key={p.id} type="button" className="filter" onClick={() => addItem(p.name, p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
          </Card>
          <Card className="card--flat stack stack--sm">
            <strong className="tiny">食物参考库</strong>
            <div className="u1-chiprow">
              {suggestions.foods.map((name) => (
                <button key={name} type="button" className="filter" onClick={() => addItem(name)}>
                  {name}
                </button>
              ))}
            </div>
          </Card>
        </div>
      </Section>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn--ghost btn--sm" to="/products">
            去档案库
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/me">
            导出备份
          </Link>
        </div>
        <Field label="" htmlFor="noop" hint="清单里的致敏提示只按配料表文本匹配，不能替代包装上的致敏标示。">
          <span id="noop" className="sr-only">
            说明
          </span>
        </Field>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
