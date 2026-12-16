import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Mascot, type MascotPose } from './Mascot'
import { CONSUMER_TOOL_GROUPS, MERCHANT_TOOL_GROUPS, type ToolEntry, type ToolGroup } from '../lib/toolDirectory'
import { readKV, writeKV } from '../lib/store'
import { TOTAL_DATA_COUNT } from '../lib/dataStats'

export const toolGuideKey = (to: string) => `guide:tool:v1:${to}`

interface GroupGuide {
  pose: MascotPose
  lead: string
  steps: string[]
  tip: string
}

const GROUP_GUIDE: Record<string, GroupGuide> = {
  ai: {
    pose: 'wave',
    lead: '小据会结合平台知识库与你的个人记录回答，回答逐字流式出现。',
    steps: [
      '在输入框里直接提问，或点上面的快捷问题开始。',
      '回答里的 [S#] 编号可以点开，查看引用的规则、词条或标准原文。',
      '对话记录保存在你的个人空间，可随时清空重新开始。',
    ],
    tip: '没有把握的数字不会乱写，会直接说明依据来自哪里。',
  },
  body: {
    pose: 'think',
    lead: '身体参考与饮食记录放在一起看，对照结果会随记录实时更新。',
    steps: [
      '先在身体档案里填身高体重，参考区间会自动生成。',
      '把每天吃的东西记进饮食日记或摄入记录，汇总表会同步更新。',
      '个性化分析会按你的记录给出缺口清单与搭配建议，可一键加入清单或记一餐。',
    ],
    tip: '记录越完整，对照越贴近你的日常节奏；页面只做参考对照。',
  },
  food: {
    pose: 'magnifier',
    lead: '按名称、类别或编号查询食物数据，点开就能看到完整依据。',
    steps: [
      '在搜索框输入食物名、配料或关键词，结果会即时筛选。',
      '点进词条查看每 100g 成分、GI 或嘌呤数值与数据来源。',
      '想再对比的食物可以加入清单或收藏，之后回来细看。',
    ],
    tip: '不同来源的数值会有差异，页面会标注数据出处供你核对。',
  },
  tools: {
    pose: 'write',
    lead: '把包装上的数值或规格填进来，结果会按公开规则即时换算。',
    steps: [
      '按页面提示填写份量、克数或标签数值。',
      '换算过程与依据会同步显示，可照着包装原文核对。',
      '需要反复用的结果可以随手记入清单或日记。',
    ],
    tip: '结果只做换算与对照，具体以包装标签标示为准。',
  },
  verify: {
    pose: 'card',
    lead: '拍照、扫码或从档案库选一件商品，就能得到可追溯的核验结果。',
    steps: [
      '拍照上传包装正面、配料表与营养成分表，或直接选择档案商品。',
      '核对自动带入的字段，所有声称会逐条给出四态结论与条款依据。',
      '结果会记入核验历史，方便之后回看或做标签变更对比。',
    ],
    tip: '缺哪项数据页面会如实提示，不会替你补一个猜测的数值。',
  },
  learn: {
    pose: 'tea',
    lead: '按词条、条款和专题查清楚一个说法，再回到包装上核对。',
    steps: [
      '用关键词或分类查找成分、添加剂、声称与标准条款。',
      '点开词条能看到功能类别、条款出处与常见问答。',
      '看完可以顺手做几道小题，或写一条笔记挂在商品下面。',
    ],
    tip: '只解释词义与条件，不替任何品牌或商品下好坏结论。',
  },
  merchant: {
    pose: 'thumb',
    lead: '按建档、自查、改版、公示的顺序走一遍，每一步都留痕可查。',
    steps: [
      '先确认产品档案里的配料表、营养成分表与声称。',
      '三项自查会逐条列出必改、建议改与提示，并给出替代表述。',
      '按修正清单改完再生成公示码；改版后重新生成并重新印刷。',
    ],
    tip: '消费者反馈会汇总到对应产品，可作为下一版改版的依据。',
  },
}

/** 个别功能与所属分组的引导差异较大时，按入口单独写引导 */
const TOOL_GUIDE_OVERRIDE: Record<string, GroupGuide> = {
  '/search': {
    pose: 'search',
    lead: '商品、食物、声称、条款、商家、笔记和功能入口，一次搜索全部翻出来。',
    steps: [
      '输入商品名、食物名或关键词，结果会按类别分组展示。',
      '点开任意结果直接进入对应页面；食物结果会同步补全全量成分表。',
      '没有搜到的话换个更短的关键词，或直接去商品档案、食物库、商家公示。',
    ],
    tip: `平台已收录 ${TOTAL_DATA_COUNT.toLocaleString('zh-CN')} 条可检索数据，覆盖 9 类内容。`,
  },
  '/community': {
    pose: 'write',
    lead: '看看大家吃过的真实感受，也把你自己的一句话写在商品下面。',
    steps: [
      '在「笔记」里逛一逛，按「社区动态」或「我的笔记」筛选，给有共鸣的笔记点「有帮助」。',
      '在「写一条」里选一件商品，像跟朋友聊天一样写两句感受，也可以顺手点选标签。',
      '发布后会挂在对应商品下面，商品页也能看到，在「我的档案」里随时回看。',
    ],
    tip: '真实、具体的感受最有参考价值，比如口味、分量和会不会再买。',
  },
  '/weight': {
    pose: 'write',
    lead: '按天记下体重与腰围，自动汇总变化曲线、平均值与 BMI 对照。',
    steps: [
      '选日期、填体重（腰围选填），保存后同一天再存会覆盖这一天的旧值。',
      '两条以上记录会画出变化曲线，并显示较上次与区间变化。',
      '勾选同步时会用最新一条体重更新身体档案里的体重与 BMI 对照。',
    ],
    tip: '体重受水分、进食与作息影响会有小波动，看一段时间的方向即可；本页不做身体评价。',
  },
  '/energy-ratio': {
    pose: 'magnifier',
    lead: '选一种食物，按 4 / 9 / 4 kcal/g 折算三大营养素供能占比，再对照全天参考区间。',
    steps: [
      '先选食物，或用常见食物快捷按钮切换；克数只影响按份量折算的结果。',
      '看彩色占比条与三项参考区间，了解这种食物的供能结构。',
      '参考区间描述的是全天膳食的整体结构，单种食物高低只用来了解，不代表能不能吃。',
    ],
    tip: '折算值与成分表能量可能有少量差异，页面会写明差额来源。',
  },
  '/tools?tool=salt': {
    pose: 'write',
    lead: '把营养成分表里的钠或糖填进来，换算成食盐克数与方糖块数，还能按份量折算。',
    steps: [
      '钠与食盐、糖与方糖两栏任选一栏输入，另一栏会同步换算。',
      '填上一份 / 一瓶的克数或毫升数，会算出这一份的钠、盐、糖与供能。',
      '换算只用 1 g 食盐约 393 mg 钠、1 块方糖约 4.5 g 糖的算术关系，只作量级对照。',
    ],
    tip: '标签上的钠是总钠、糖不等于添加糖，换算结果不等于配料里的实际添加量。',
  },
}

const DEFAULT_GUIDE: GroupGuide = {
  pose: 'stand',
  lead: '这一页把对应的功能集中在一起，按提示一步步操作即可。',
  steps: ['先看页面顶部的说明与示例。', '按表单或按钮提示完成操作。', '结果会同步到你的个人记录里。'],
  tip: '遇到拿不准的数值，页面会给出依据，方便对照包装原文。',
}

function findTool(pathname: string, search: string): { group: ToolGroup; item: ToolEntry } | null {
  const groups = [...CONSUMER_TOOL_GROUPS, ...MERCHANT_TOOL_GROUPS]
  const full = `${pathname}${search}`
  for (const group of groups) {
    for (const item of group.items) {
      if (item.to === full) return { group, item }
    }
  }
  for (const group of groups) {
    for (const item of group.items) {
      if (!item.to.includes('?') && item.to === pathname) return { group, item }
    }
  }
  for (const group of groups) {
    for (const item of group.items) {
      if (item.to.split('?')[0] === pathname) return { group, item }
    }
  }
  return null
}

/**
 * 功能台首次进入引导：与用户端 / 商家端首次引导一致的弹层样式。
 * 每个工具路由首次进入时展示一次，不提供关闭全部引导的入口。
 */
export function ToolGuideHost() {
  const location = useLocation()
  const [current, setCurrent] = useState<{ group: ToolGroup; item: ToolEntry } | null>(null)

  useEffect(() => {
    try {
      const found = findTool(location.pathname, location.search)
      if (!found || found.item.to === '/merchant') {
        setCurrent(null)
        return
      }
      if (readKV<boolean>(toolGuideKey(found.item.to), false)) {
        setCurrent(null)
        return
      }
      setCurrent(found)
    } catch {
      setCurrent(null)
    }
  }, [location.pathname, location.search])

  if (!current) return null
  const guide = TOOL_GUIDE_OVERRIDE[current.item.to] ?? GROUP_GUIDE[current.group.id] ?? DEFAULT_GUIDE
  const { group, item } = current

  const close = () => {
    try {
      writeKV(toolGuideKey(item.to), true)
    } catch {
      /* ignore */
    }
    setCurrent(null)
  }

  return (
    <div className="guide-mask" role="dialog" aria-modal="true" aria-label={`${item.title} 使用引导`}>
      <div className="guide-card stack stack--sm">
        <div className="guide-card__top">
          <div className="guide-card__mascot" aria-hidden="true">
            <Mascot pose={guide.pose} size={74} />
          </div>
          <div className="stack stack--sm">
            <span className="tag tag--moss">{group.title}</span>
            <h2 className="guide-card__title">{item.title}</h2>
            <p className="muted">
              {item.hint ? `${item.hint}。` : ''}
              {guide.lead}
            </p>
          </div>
        </div>

        <ol className="guide-steps">
          {guide.steps.map((s, i) => (
            <li key={s}>
              <span className="guide-steps__num" aria-hidden="true">
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>

        <p className="tiny">{guide.tip}</p>

        <div className="guide-card__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => close()}>
            开始使用
          </button>
        </div>
      </div>
    </div>
  )
}
