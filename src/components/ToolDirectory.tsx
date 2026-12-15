import { useState } from 'react'
import type { ToolEntry, ToolGroup } from '../lib/toolDirectory'
import { FunctionCard } from './ui'
import '../styles/tool-directory.css'

/**
 * 分组功能目录：顶部可按分组筛选（默认「全部」），每组标题 + 说明 + 功能卡网格。
 * 入口页「功能台」与用户页「身体与实用工具」共用，保持入口与说明一致。
 * 传入 collapsible 时，「全部」视图每组只先展示前几张卡，可按组展开查看全部。
 */
export function ToolDirectory({
  groups,
  collapsible = false,
  initialVisible = 4,
  onToolClick,
}: {
  groups: ToolGroup[]
  collapsible?: boolean
  initialVisible?: number
  onToolClick?: (entry: ToolEntry, group: ToolGroup) => void
}) {
  const [active, setActive] = useState<string>('all')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  const visible = active === 'all' ? groups : groups.filter((g) => g.id === active)

  return (
    <div className="tooldir">
      <div className="tooldir__tabs" role="group" aria-label="功能分组">
        <button type="button" className="filter" aria-pressed={active === 'all'} onClick={() => setActive('all')}>
          全部
          <span className="tooldir__count">{total}</span>
        </button>
        {groups.map((g) => (
          <button key={g.id} type="button" className="filter" aria-pressed={active === g.id} onClick={() => setActive(g.id)}>
            {g.title}
            <span className="tooldir__count">{g.items.length}</span>
          </button>
        ))}
      </div>

      {visible.map((group) => {
        const foldable = collapsible && active === 'all' && group.items.length > initialVisible
        const isExpanded = Boolean(expanded[group.id])
        const shownItems = foldable && !isExpanded ? group.items.slice(0, initialVisible) : group.items
        return (
          <section key={group.id} className="tooldir__group" aria-label={group.title}>
            <div className="tooldir__grouphead">
              <h3 className="tooldir__title">{group.title}</h3>
              <p className="tooldir__sub">{group.sub}</p>
            </div>
            <div className="desk">
              {shownItems.map((item) => (
                <FunctionCard
                  key={`${group.id}-${item.to}-${item.title}`}
                  to={item.to}
                  icon={item.icon}
                  title={item.title}
                  hint={item.hint}
                  onNavigate={onToolClick ? () => onToolClick(item, group) : undefined}
                />
              ))}
            </div>
            {foldable ? (
              <button
                type="button"
                className="tooldir__toggle"
                aria-expanded={isExpanded}
                onClick={() => setExpanded((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
              >
                {isExpanded ? '收起' : `展开全部 ${group.items.length} 项`}
              </button>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
