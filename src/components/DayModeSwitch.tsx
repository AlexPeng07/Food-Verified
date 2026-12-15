import { Link } from 'react-router-dom'
import { FeatureIcon } from './Icons'
import { todayStr } from '../lib/models'

/**
 * 饮食日记 ↔ 个性化分析 的同日切换条：
 * 两边共用同一份当日记录，切换时保留当前日期，避免来回重新选日期。
 */
export function DayModeSwitch({ date, active }: { date: string; active: 'diary' | 'analysis' }) {
  const q = date && date !== todayStr() ? `?date=${date}` : ''
  const item = (key: 'diary' | 'analysis', to: string, icon: 'notepad' | 'chart', title: string, hint: string) => (
    <Link
      to={`${to}${q}`}
      className={`day-switch__item${active === key ? ' is-active' : ''}`}
      aria-current={active === key ? 'page' : undefined}
    >
      <FeatureIcon name={icon} size={20} />
      <span>
        <strong>{title}</strong>
        <em>{hint}</em>
      </span>
    </Link>
  )
  return (
    <nav className="day-switch" aria-label="饮食日记与个性化分析切换">
      {item('diary', '/diary', 'notepad', '饮食日记', '记下这一天的三餐')}
      {item('analysis', '/analysis', 'chart', '个性化分析', '对照目标、看缺口与搭配')}
    </nav>
  )
}
