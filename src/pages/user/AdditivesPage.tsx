import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, SkeletonCard } from '../../components/States'
import { Card, Disclaimer, Filters, Notice, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { additiveFunctionGroups, additivesNote, displayableAdditives, ingredients, manifest } from '../../lib/seed'
import { recordTermView } from '../../lib/achievements'
import type { Additive } from '../../lib/types'

const GROUP_CAP = 12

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

function mainName(a: Additive): string {
  return a.name.replace(/[（(].*$/, '').trim() || a.name
}

function innerAliases(a: Additive): string[] {
  const m = a.name.match(/[（(](.*)[)）]/)
  if (!m) return []
  return m[1]
    .split(/[,，、]/)
    .map((s) => s.replace(/^又名/, '').trim())
    .filter((s) => s.length >= 2)
}

/**
 * 添加剂查询 `/additives`（09 §2.11）
 * 按功能类别分组；只展示 displayable 的词条，needsReview 的不展示；词条状态一律标明。
 */
export default function AdditivesPage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const [q, setQ] = useState(qParam)
  const { applied, busy } = usePending(q)
  const [group, setGroup] = useState('全部')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setQ(qParam)
  }, [qParam])

  const groupNames = useMemo(() => Object.keys(additiveFunctionGroups), [])

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const a of displayableAdditives) {
      for (const f of a.functions) map.set(f, (map.get(f) ?? 0) + 1)
    }
    return map
  }, [])

  const searched = useMemo(() => {
    const key = applied.trim().toLowerCase()
    if (!key) return displayableAdditives
    return displayableAdditives.filter(
      (a) =>
        a.name.toLowerCase().includes(key) ||
        a.nameEn.toLowerCase().includes(key) ||
        a.cns.toLowerCase().includes(key) ||
        a.ins.toLowerCase().includes(key) ||
        a.functions.some((f) => f.toLowerCase().includes(key)),
    )
  }, [applied])

  const groups = useMemo(() => {
    const names = group === '全部' ? groupNames : [group]
    return names.map((name) => ({
      name,
      total: counts.get(name) ?? 0,
      items: searched.filter((a) => a.functions.includes(name)),
    }))
  }, [group, groupNames, searched, counts])

  const seedFile = manifest.files.find((f) => f.file === 'additives.json')
  const nothing = searched.length === 0

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="添加剂查询" title="按功能类别查添加剂" lead="每条给出名称、CNS 号、INS 号、功能类别与 GB 2760 页码，可按名称、编号或功能类别搜索。" />

      <Card tape="right" className="u1-hero">
        <div className="u1-hero__top">
          <div className="stack stack--sm">
            <div className="u1-section-icon">
              <FeatureIcon name="molecule" size={40} />
              <span className="u1-hero__title">搜名称、CNS 或 INS</span>
            </div>
            <p className="u1-hero__text">例如“山梨酸钾”“17.003”“阿斯巴甜”。点开词条可以看英文名、页码与关联的配料词条。</p>
            <SearchBar value={q} onChange={setQ} placeholder="搜添加剂名称、CNS、INS 或功能类别" ariaLabel="搜索添加剂" />
          </div>
          <div className="u1-hero__aside">
            <MascotNote pose="magnifier" text="我先给出名称、编号和功能类别；具体使用范围与最大用量可以对照 GB 2760 原文。" />
          </div>
        </div>

        <div className="u1-stats">
          <div className="u1-stat">
            <div className="u1-stat__num">{displayableAdditives.length}</div>
            <div className="u1-stat__label">条已收录词条</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">{groupNames.length}</div>
            <div className="u1-stat__label">个功能类别</div>
          </div>
          <div className="u1-stat">
            <div className="u1-stat__num">GB 2760</div>
            <div className="u1-stat__label">附录 A 表 A.1 来源</div>
          </div>
        </div>

        <Notice tone="sand">{additivesNote}</Notice>
      </Card>

      <Section title="功能类别" sub={`共 ${groupNames.length} 类 · 点类别只看这一类`}>
        <Filters
          value={group}
          options={[{ value: '全部', label: `全部 ${displayableAdditives.length}` }, ...groupNames.map((g) => ({ value: g, label: `${g} ${counts.get(g) ?? 0}` }))]}
          onChange={setGroup}
          ariaLabel="按功能类别筛选"
        />

        {busy ? (
          <div className="stack stack--sm u1-gap-top" aria-busy="true" aria-live="polite">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        ) : nothing ? (
          <Card className="u1-gap-top">
            <EmptyState
              art="card"
              title="词库里没有这条添加剂"
              text={`已收录词条里没有匹配「${applied.trim()}」的记录。可以换个关键词，或去标签翻译、成分词典与官方渠道继续查。`}
              actions={
                <>
                  <button type="button" className="btn btn--soft btn--sm" onClick={() => setQ('')}>
                    清空搜索
                  </button>
                  <Link className="btn btn--primary btn--sm" to={`/translate?text=${encodeURIComponent(applied.trim())}`}>
                    去标签翻译
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/ingredients">
                    查成分词典
                  </Link>
                </>
              }
            />
          </Card>
        ) : (
          <div className="stack u1-gap-top">
            {groups.map((g) => {
              const isOpen = expanded[g.name] === true
              const shown = isOpen ? g.items : g.items.slice(0, GROUP_CAP)
              return (
                <div key={g.name} className="u1-group">
                  <div className="u1-group__head">
                    <h3 className="u1-group__title">{g.name}</h3>
                    <span className="u1-group__count">
                      {g.items.length} 条{applied.trim() ? '（已筛选）' : ''}
                    </span>
                  </div>
                  {g.items.length ? (
                    <>
                      <div className="stack stack--sm">
                        {shown.map((a) => {
                          const id = a.id
                          const isItemOpen = open[id] === true
                          const alias = innerAliases(a)
                          const ing = ingredients.find((i) => i.name === mainName(a) || alias.some((al) => i.name === al || i.aliases.includes(al)))
                          return (
                            <div key={id} className="u1-add">
                              <button
                                type="button"
                                className="u1-add__btn"
                                aria-expanded={isItemOpen}
                                onClick={() => {
                                  if (!isItemOpen) recordTermView(a.name)
                                  setOpen((prev) => ({ ...prev, [id]: !prev[id] }))
                                }}
                              >
                                <span style={{ minWidth: 0 }}>
                                  <span className="u1-add__name">{a.name}</span>
                                  <span className="u1-add__meta">
                                    {a.functions.join('、')}
                                    {a.nameEn ? ` · ${a.nameEn}` : ''}
                                  </span>
                                </span>
                                <span className="u1-add__cns">CNS {a.cns}</span>
                              </button>
                              {isItemOpen ? (
                                <div className="u1-add__body stack stack--sm">
                                  <dl className="kv">
                                    <dt>名称</dt>
                                    <dd className="u1-break">{a.name}</dd>
                                    <dt>英文名</dt>
                                    <dd className="u1-break">{a.nameEn || '未收录'}</dd>
                                    <dt>CNS 号</dt>
                                    <dd className="num">{a.cns}</dd>
                                    <dt>INS 号</dt>
                                    <dd className="num">{a.ins}</dd>
                                    <dt>功能类别</dt>
                                    <dd>{a.functions.join('、')}</dd>
                                    <dt>GB 2760 页码</dt>
                                    <dd className="num">{a.page}</dd>
                                  </dl>
                                  <p className="tiny">具体使用范围与最大使用量以 GB 2760—2024 原文及食品类别为准。</p>
                                  <div className="btn-row">
                                    {ing ? (
                                      <Link className="btn btn--soft btn--sm" to={`/ingredients/${ing.id}`}>
                                        看配料词条
                                      </Link>
                                    ) : null}
                                    <Link className="btn btn--ghost btn--sm" to={`/translate?text=${encodeURIComponent(mainName(a))}`}>
                                      去标签翻译
                                    </Link>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                      {g.items.length > GROUP_CAP ? (
                        <div className="row row--between u1-gap-top">
                          <span className="count">
                            已显示 {shown.length} / {g.items.length} 条
                          </span>
                          <button type="button" className="link-btn" onClick={() => setExpanded((prev) => ({ ...prev, [g.name]: !isOpen }))}>
                            {isOpen ? '收起' : `展开全部 ${g.items.length} 条`}
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <p className="u1-empty-line">
                      该类暂无匹配词条{applied.trim() ? '，换个关键词或切回“全部”功能类别试试' : '，可以先看其他功能类别'}。
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Section>

      <Section title="数据来源与使用说明" sub="词条依据公开国家标准整理">
        <Card className="card--flat stack stack--sm">
          <p className="tiny">
            来源：{seedFile?.source ?? 'GB 2760—2024 附录 A 表 A.1'} · 更新 {manifest.updatedAt} <SourceBadge kind="ref" />
          </p>
          <p className="tiny">具体使用范围与最大使用量取决于食品类别与 GB 2760—2024 的规定，以标准原文和产品标签为准。</p>
          <Disclaimer kind="user" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/ingredients">
          <Icon name="arrow-left" size={18} />
          回成分词典
        </Link>
        <Link className="btn btn--ghost" to="/standards">
          看标准条款库
        </Link>
        <Link className="btn btn--ghost" to="/translate">
          去标签翻译
        </Link>
      </div>
    </div>
  )
}
