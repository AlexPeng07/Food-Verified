/**
 * 复核台的本机状态 —— 没有服务端，复核决定只写在这台设备。
 * 不提供“写回种子”的假功能：规则与标准是只读种子。
 */
import { readKV, writeKV } from './store'
import { listContributions } from './models'
import { demoProducts } from './seed'

export type ReviewStatus = 'pending' | 'approved' | 'returned' | 'flagged'

export interface ReviewDecision {
  id: string
  targetId: string
  targetName: string
  status: ReviewStatus
  at: string
  checks: string[]
}

const KEY = 'admin:reviews'

export function listDecisions(): ReviewDecision[] {
  return readKV<ReviewDecision[]>(KEY, [])
}

export function decisionOf(targetId: string): ReviewDecision | undefined {
  return listDecisions().find((d) => d.targetId === targetId)
}

export function saveDecision(d: Omit<ReviewDecision, 'id' | 'at'>): ReviewDecision {
  const next: ReviewDecision = { ...d, id: `rv-${Date.now().toString(36)}`, at: new Date().toISOString() }
  writeKV(KEY, [next, ...listDecisions().filter((x) => x.targetId !== d.targetId)])
  return next
}

export interface QueueItem {
  id: string
  name: string
  kind: '示例档案' | '本机贡献'
  note: string
  claims: number
}

export function buildQueue(): QueueItem[] {
  const fromDemo: QueueItem[] = demoProducts.map((p) => ({
    id: p.id,
    name: p.name,
    kind: '示例档案',
    note: `${p.claims.length} 条声称 · ${p.category ?? '未填品类'}`,
    claims: p.claims.length,
  }))
  const fromLocal: QueueItem[] = listContributions().map((c) => ({
    id: c.id,
    name: c.product.name,
    kind: '本机贡献',
    note: `${new Date(c.at).toLocaleString('zh-CN')} · ${c.status}`,
    claims: c.product.claims.length,
  }))
  return [...fromLocal, ...fromDemo]
}

export const STATUS_LABEL: Record<ReviewStatus, string> = {
  pending: '待复核',
  approved: '已通过',
  returned: '已退回',
  flagged: '标记待核验',
}

export const CHECK_ITEMS = [
  '标签字段与包装原文一致',
  '声称绑定到了正确的规则',
  '条款号与生效日期无误',
  '缺数据时输出证据不足',
] as const
