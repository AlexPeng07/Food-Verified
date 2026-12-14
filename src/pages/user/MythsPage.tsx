import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { Card, Disclaimer, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { myths } from '../../lib/seed'

const GROUPS = ['全部', '糖与甜味', '脂肪与油', '钠与盐', '添加剂', '配料与工艺', '营养表', '其他'] as const

function groupOf(phrase: string): string {
  if (/糖|甜|蔗糖|果糖|代糖/.test(phrase)) return '糖与甜味'
  if (/脂|油|反式|饱和|胆固醇|脱脂/.test(phrase)) return '脂肪与油'
  if (/钠|盐|咸/.test(phrase)) return '钠与盐'
  if (/添加|防腐|色素|香精|零添加|0添加/.test(phrase)) return '添加剂'
  if (/配料|工艺|油炸|手工|现做|鲜|天然|纯/.test(phrase)) return '配料与工艺'
  if (/营养|蛋白|能量|卡|纤维|NRV/.test(phrase)) return '营养表'
  return '其他'
}

/**
 * 营销话术拆解 /myths —— 24 条常见话术：原话 → 字面 → 实际 → 怎么核对
 */
export default function MythsPage() {
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<string>('全部')
  const [open, setOpen] = useState<string | null>(myths[0]?.id ?? null)

  const list = useMemo(() => {
    const key = q.trim()
    return myths.filter((m) => {
      if (group !== '全部' && groupOf(m.phrase) !== group) return false
      if (!key) return true
      return `${m.phrase}${m.literal}${m.reality}${m.check}`.includes(key)
    })
  }, [q, group])

  const counts = useMemo(() => {
    const map: Record<string, number> = { 全部: myths.length }
    for (const m of myths) {
      const g = groupOf(m.phrase)
      map[g] = (map[g] ?? 0) + 1
    }
    return map
  }, [])

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="话术拆解"
        title="包装上这句话，实际在说什么"
        lead={`${myths.length} 条常见说法：先看字面意思，再看标准里的实际口径，最后给一条自己能做的核对动作。`}
      />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text stack stack--sm">
            <p className="muted">
              话术不是错，只是常常少说半句。拆开的目的不是让你不买，而是让你知道这句话到底承诺了什么。
            </p>
            <div className="u1-chiprow">
              <span className="tag tag--moss">原话</span>
              <span className="tag tag--plain">字面</span>
              <span className="tag tag--stone">实际</span>
              <span className="tag tag--ochre">怎么核对</span>
            </div>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="alert" size={84} />
          </div>
        </div>
      </Card>

      <div className="stack stack--sm">
        <SearchBar value={q} onChange={setQ} placeholder="搜一句广告语，如：零添加、非油炸" ariaLabel="搜索话术" />
        <div className="u1-chiprow">
          {GROUPS.filter((g) => g === '全部' || counts[g]).map((g) => (
            <button key={g} type="button" className="u1-index__chip" aria-pressed={group === g} onClick={() => setGroup(g)}>
              {g}
              <span className="tiny" style={{ marginLeft: 4 }}>
                {counts[g] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      <Section title={`${list.length} 条话术`} sub="点开看四处对照">
        {list.length ? (
          <div className="stack">
            {list.map((m) => {
              const isOpen = open === m.id
              return (
                <article key={m.id} className="u1-myth">
                  <button type="button" className="u1-myth__btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)}>
                    <span className="row row--between">
                      <span className="u1-myth__phrase">{m.phrase}</span>
                      <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={18} />
                    </span>
                    <span className="u1-myth__literal">字面：{m.literal}</span>
                  </button>
                  {isOpen ? (
                    <div className="u1-myth__body stack stack--sm">
                      <div className="u1-myth__tri">
                        <div className="u1-myth__cell">
                          <span className="u1-myth__k">实际在说什么</span>
                          {m.reality}
                        </div>
                        <div className="u1-myth__cell">
                          <span className="u1-myth__k">你可以怎么核对</span>
                          {m.check}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 8 }}>
                        <Link className="btn btn--ghost btn--sm" to="/claims">
                          看同类声称的条件
                        </Link>
                        <Link className="btn btn--ghost btn--sm" to="/translate">
                          把这句话拆开
                        </Link>
                        <Link className="btn btn--ghost btn--sm" to="/scan">
                          拍包装核对
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="board"
              title="没有匹配的话术"
              text="换一个关键词，或者清空筛选看全部。"
              actions={
                <button
                  type="button"
                  className="btn btn--soft btn--sm"
                  onClick={() => {
                    setQ('')
                    setGroup('全部')
                  }}
                >
                  清空筛选
                </button>
              }
            />
          </Card>
        )}
      </Section>

      <Card className="card--flat stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <SourceBadge kind="ref" label="规则库" />
          <span className="tiny">话术口径按现行 GB 7718—2011 与 GB 28050—2011；2025 版实施后的变化另标。</span>
        </div>
        <p className="tiny">拆解聚焦话术本身，帮你把包装文案与配料表对照着看。</p>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
