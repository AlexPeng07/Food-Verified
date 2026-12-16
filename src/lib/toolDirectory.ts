/**
 * 功能目录 —— 入口页「功能台」与用户页「身体与实用工具」共用的分组数据。
 * 只做路径与入口整理，不放业务逻辑；所有目标均为已注册的用户端路由。
 */
import type { FeatureIconName } from '../components/Icons'

export interface ToolEntry {
  to: string
  icon: FeatureIconName
  title: string
  hint?: string
}

export interface ToolGroup {
  id: string
  title: string
  sub: string
  items: ToolEntry[]
}

export const CONSUMER_TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'ai',
    title: '小据 AI',
    sub: '独立 AI 工作台、自由对话与带来源的答疑',
    items: [
      { to: '/ai', icon: 'spark', title: '小据 AI 工作台', hint: '整页自由对话与标签解读' },
      { to: '/ask', icon: 'chat', title: 'AI 答疑', hint: '检索增强，带来源引用' },
    ],
  },
  {
    id: 'body',
    title: '身体与饮食',
    sub: '身体参考、饮食记录与一餐搭配',
    items: [
      { to: '/profile', icon: 'human', title: '身体档案', hint: 'BMI 与参考区间' },
      { to: '/analysis', icon: 'spark', title: 'AI 个性化分析', hint: '解读、追问与周小结' },
      { to: '/diary', icon: 'notepad', title: '饮食日记', hint: '三餐记录与营养汇总' },
      { to: '/intake', icon: 'checklist', title: '摄入记录', hint: '糖 / 钠 / 能量摄入' },
      { to: '/weight', icon: 'chart', title: '体重趋势', hint: '称重记录与变化曲线' },
      { to: '/goals', icon: 'ring', title: '目标挑战', hint: '7 天小挑战' },
      { to: '/cook', icon: 'pot', title: '来做菜', hint: '按现有食材配一餐' },
      { to: '/lists', icon: 'list', title: '购物清单', hint: '要买的东西先记下' },
    ],
  },
  {
    id: 'food',
    title: '食物与营养',
    sub: '成分表、GI、嘌呤与食物换算',
    items: [
      { to: '/foods', icon: 'apple', title: '食物库', hint: '成分 / GI / 嘌呤速查' },
      { to: '/foods?tab=gi', icon: 'curve', title: 'GI 分级', hint: '116 条低中高分级' },
      { to: '/foods?tab=purine', icon: 'molecule', title: '嘌呤查询', hint: '398 条分级与别名' },
      { to: '/rankings', icon: 'chart', title: '营养排行', hint: '按品类看高低' },
      { to: '/energy-ratio', icon: 'ring', title: '供能比计算', hint: '三大营养素供能占比' },
      { to: '/exchange', icon: 'cup', title: '食物交换表', hint: '90 kcal 等量换算' },
      { to: '/translate', icon: 'translate', title: '文字 / 配料翻译', hint: '逐词解释词义' },
      { to: '/compare', icon: 'compare', title: '同类对比', hint: '同品类五项并排' },
    ],
  },
  {
    id: 'tools',
    title: '实用小工具',
    sub: '读标签、算份量、比单价，随手可用',
    items: [
      { to: '/tools', icon: 'wrench', title: '工具台', hint: '六个小工具合集' },
      { to: '/tools?tool=unit', icon: 'calculator', title: '单价比较', hint: '每 100 g(mL) 比价' },
      { to: '/tools?tool=allergen', icon: 'molecule', title: '过敏原速查', hint: '粘贴配料表查八类' },
      { to: '/tools?tool=portion', icon: 'compare', title: '份量换算', hint: '每份折算每 100 g' },
      { to: '/tools?tool=nrv', icon: 'ring', title: 'NRV% 计算', hint: '按参考值算比例' },
      { to: '/tools?tool=energy', icon: 'chart', title: '能量换算', hint: 'kJ ↔ kcal 互转' },
      { to: '/tools?tool=salt', icon: 'cup', title: '盐糖换算', hint: '钠 ↔ 食盐、糖 ↔ 方糖' },
      { to: '/shelf-life', icon: 'calendar', title: '保质期储存', hint: '到期日推算与储存' },
    ],
  },
  {
    id: 'verify',
    title: '核验与档案',
    sub: '拍照、查档、对比与留痕，一站完成',
    items: [
      { to: '/scan', icon: 'camera', title: '拍商品 / 拍商家码', hint: '包装识别与商家公示' },
      { to: '/products', icon: 'box', title: '商品档案', hint: '57 件可看配料与标签' },
      { to: '/shops', icon: 'shop', title: '商家公示', hint: '看良心食品小作坊全部信息' },
      { to: '/scan/barcode', icon: 'qr', title: '拍商家码 / 扫条码', hint: '商家公示与商品身份' },
      { to: '/favorites', icon: 'folder', title: '我的收藏', hint: '想再看的商品存这里' },
      { to: '/history', icon: 'history', title: '核验历史', hint: '每一次核验记录' },
      { to: '/changes', icon: 'clock', title: '标签变更', hint: '两次核验差异对比' },
      { to: '/contribute', icon: 'upload', title: '纠错贡献', hint: '导出贡献包给复核台' },
    ],
  },
  {
    id: 'learn',
    title: '学习与社区',
    sub: '查词、看条款、做小题、逛笔记',
    items: [
      { to: '/search', icon: 'booklet', title: '全站搜索', hint: '商品、食物、标准、商家打通' },
      { to: '/ingredients', icon: 'booklet', title: '成分词典', hint: '配料表里的词查这里' },
      { to: '/additives', icon: 'molecule', title: '添加剂查询', hint: '按功能类别查 CNS 号' },
      { to: '/claims', icon: 'tag', title: '声称词典', hint: '19 条声称条件与四态' },
      { to: '/standards', icon: 'qbook', title: '标准条款库', hint: '条款原文与生效日期' },
      { to: '/topics', icon: 'leaf', title: '科普专题', hint: '每个专题挂标准条款' },
      { to: '/myths', icon: 'quote', title: '话术拆解', hint: '常见误读逐句拆解' },
      { to: '/quiz', icon: 'spark', title: '知识闯关', hint: '12 题标签知识热身' },
      { to: '/school', icon: 'tray', title: '校园食堂', hint: '公开清单与带量食谱' },
      { to: '/share', icon: 'tag', title: '分享卡', hint: '一键生成结论卡' },
      { to: '/community', icon: 'pen', title: '商品笔记', hint: '看真实感受，写两句评论' },
      { to: '/me', icon: 'user', title: '我的档案', hint: '收藏、数据与导出备份' },
    ],
  },
]

export const MERCHANT_TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'merchant',
    title: '商家自查',
    sub: '印之前先照一照：建档、自查、公示与物料',
    items: [
      { to: '/merchant', icon: 'shop', title: '商家工作台', hint: '建档与三项自查' },
      { to: '/merchant/check/claim', icon: 'checklist', title: '声称自查', hint: '四态结论与替代表述' },
      { to: '/merchant/label-studio', icon: 'pen', title: '标签文案工坊', hint: '改写留痕与替代表述' },
      { to: '/merchant/nutrition-label', icon: 'notepad', title: '营养标签生成器', hint: '版式与 NRV% 对照' },
      { to: '/merchant/public', icon: 'qr', title: '公示与二维码', hint: '生成公示页与扫码物料' },
      { to: '/merchant/standard-watch', icon: 'clock', title: '标准更新提醒', hint: '2025 新标过渡期差异' },
    ],
  },
]

export const ENTRY_TOOL_GROUPS: ToolGroup[] = [...CONSUMER_TOOL_GROUPS, ...MERCHANT_TOOL_GROUPS]

export function countTools(groups: ToolGroup[]): number {
  return groups.reduce((sum, g) => sum + g.items.length, 0)
}

const TOOL_GRID_GAP = 12

/**
 * 根据目录可用宽度与条目数计算均衡的网格列数：
 * 1) 按宽度选择舒适的最小卡片宽度，得到最多可放下的列数；
 * 2) 优先选择能整除条目数的列数：只要每一行都能坐满，就绝不空出一格；
 * 3) 无法整除时从多到少尝试列数，优先让最后一行至少填满 65% 或只有一行；
 * 4) 例如 6 项在放得下 5 列的宽度里会选 3 列，排成 3 + 3 而不是 5 + 1。
 */
export function balancedToolColumns(count: number, availableWidth: number): number {
  if (!Number.isFinite(count) || count <= 1) return 1
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return Math.min(count, 3)
  const minCard = availableWidth >= 640 ? 150 : availableWidth >= 430 ? 124 : 112
  const maxCols = Math.max(
    1,
    Math.min(count, Math.floor((availableWidth + TOOL_GRID_GAP) / (minCard + TOOL_GRID_GAP))),
  )
  if (maxCols <= 1) return 1
  for (let cols = maxCols; cols >= 2; cols--) {
    if (count % cols === 0) return cols
  }
  for (let cols = maxCols; cols >= 2; cols--) {
    const rows = Math.ceil(count / cols)
    const last = count - (rows - 1) * cols
    if (rows === 1 || last / cols >= 0.65) return cols
  }
  return maxCols
}
