import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { balancedToolColumns, type ToolEntry, type ToolGroup } from '../lib/toolDirectory'
import { FunctionCard } from './ui'
import '../styles/tool-directory.css'

/**
 * 分组功能目录：顶部可按分组筛选（默认「全部」），每组标题 + 说明 + 功能卡网格。
 * 入口页「功能台」与用户页「身体与实用工具」共用，保持入口与说明一致。
 * 网格列数按目录实际宽度与每组条目数均衡计算，避免最后一行落单撑满。
 */
export function ToolDirectory({
  groups,
  onToolClick,
}: {
  groups: ToolGroup[]
  onToolClick?: (entry: ToolEntry, group: ToolGroup) => void
}) {
  const [active, setActive] = useState<string>('all')
  const rootRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  const visible = active === 'all' ? groups : groups.filter((g) => g.id === active)
  // 目录容器减去分组内边距与边框后，才是卡片网格的实际可用宽度
  const deskWidth = width > 0 ? Math.max(0, width - 30) : 0

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const update = () => setWidth(el.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="tooldir" ref={rootRef}>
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

      {visible.map((group) => (
        <section key={group.id} className="tooldir__group" aria-label={group.title}>
          <div className="tooldir__grouphead">
            <h3 className="tooldir__title">{group.title}</h3>
            <p className="tooldir__sub">{group.sub}</p>
          </div>
          <div
            className="desk"
            style={{ '--desk-cols': balancedToolColumns(group.items.length, deskWidth) } as CSSProperties}
          >
            {group.items.map((item) => (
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
        </section>
      ))}
    </div>
  )
}
