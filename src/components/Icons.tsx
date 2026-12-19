/**
 * 手绘图标库 —— 依据 design/theme/v2/feature-icons.jpg 与 ui-components.jpg 重绘
 * 统一墨色描边、圆头线帽；平涂只用苔绿 / 嫩芽绿 / 赭石 / 深棕 / 奶油纸。
 */
import type { SVGProps } from 'react'

const INK = '#1F2420'
const PAPER = '#FFFDF8'
const MOSS = '#4F6B4A'
const SPROUT = '#7A9A63'
const OCHRE = '#A65A3A'
const BROWN = '#7A5230'

/* ============ 四态圆点（结论条左侧） ============ */

export type Outcome = 'meets' | 'not_meets' | 'insufficient_evidence' | 'needs_check' | 'not_applicable'

export const OUTCOME_LABEL: Record<Outcome, string> = {
  meets: '符合',
  not_meets: '不满足',
  insufficient_evidence: '证据不足',
  needs_check: '需核对其他条件',
  not_applicable: '不适用',
}

export const OUTCOME_CLASS: Record<Outcome, string> = {
  meets: 'meets',
  not_meets: 'not-meets',
  insufficient_evidence: 'insufficient',
  needs_check: 'needs-check',
  not_applicable: 'na',
}

export function StateBadge({ outcome, size = 32, label }: { outcome: Outcome; size?: number; label?: string }) {
  const common = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  let fill = '#7C7468'
  let glyph: React.ReactNode
  let stroke = PAPER

  switch (outcome) {
    case 'meets':
      fill = MOSS
      glyph = <path d="M 8 15 L 13 20 L 21 10" {...common} stroke={PAPER} strokeWidth={3.2} />
      break
    case 'not_meets':
      fill = OCHRE
      glyph = (
        <>
          <path d="M 10 10 L 20 20" {...common} stroke={PAPER} strokeWidth={3.2} />
          <path d="M 20 10 L 10 20" {...common} stroke={PAPER} strokeWidth={3.2} />
        </>
      )
      break
    case 'needs_check':
      fill = '#F3DFD0'
      stroke = OCHRE
      glyph = (
        <>
          <circle cx={13.5} cy={13.5} r={5} {...common} stroke={OCHRE} strokeWidth={2.4} />
          <path d="M 17.5 17.5 L 21.5 21.5" {...common} stroke={OCHRE} strokeWidth={2.8} />
        </>
      )
      break
    case 'not_applicable':
      fill = '#EBE2D0'
      stroke = '#8A8377'
      glyph = <path d="M 9 15 H 21" {...common} stroke={INK} strokeWidth={2.8} />
      break
    default:
      fill = '#7C7468'
      glyph = (
        <>
          <path d="M 11 11.5 Q 11 8 15 8 Q 19 8 19 11.5 Q 19 14 15 15.5 L 15 18" {...common} stroke={PAPER} strokeWidth={2.8} />
          <circle cx={15} cy={21.5} r={1.7} fill={PAPER} />
        </>
      )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 30"
      role="img"
      aria-label={label ?? OUTCOME_LABEL[outcome]}
      style={{ flex: 'none', display: 'block' }}
    >
      <circle cx={15} cy={15} r={14} fill={fill} stroke={stroke === PAPER ? INK : stroke} strokeWidth={1.6} />
      {glyph}
    </svg>
  )
}

/* ============ 功能图标（平涂 + 描边，48 网格） ============ */

export type FeatureIconName =
  | 'apple'      // 食物库
  | 'curve'      // GI
  | 'molecule'   // 嘌呤
  | 'calculator' // 工具台
  | 'human'      // 身体档案
  | 'notepad'    // 饮食日记
  | 'ring'       // 目标挑战
  | 'pot'        // 来做菜
  | 'qbook'      // 知识闯关
  | 'quote'      // 话术拆解
  | 'calendar'   // 保质期储存
  | 'camera'     // 拍照核验
  | 'qr'         // 扫公示码
  | 'translate'  // 标签翻译
  | 'booklet'    // 专题
  | 'shop'       // 商家
  | 'tag'        // 标签 / 建档
  | 'pen'        // 文案工坊
  | 'chart'      // 趋势
  | 'folder'     // 档案库
  | 'chat'       // 反馈
  | 'clock'      // 版本历史
  | 'checklist'  // 三项自查
  | 'download'   // 导出
  | 'upload'     // 导入
  | 'compare'    // 对比
  | 'history'    // 历史
  | 'box'        // 档案
  | 'wrench'     // 工具
  | 'user'       // 我的
  | 'home'       // 首页
  | 'list'       // 清单
  | 'spark'      // 亮点
  | 'cup'        // 现制饮品
  | 'bread'      // 烘焙 / 糕点
  | 'bowl'       // 餐饮
  | 'leaf'       // 生鲜 / 散装
  | 'tray'       // 食堂档口

type FProps = SVGProps<SVGSVGElement> & { name: FeatureIconName; size?: number }

const S = { stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function FeatureIcon({ name, size = 40, ...rest }: FProps) {
  const glyph = (() => {
    switch (name) {
      case 'apple':
        return (
          <>
            <path d="M24 17C19 13 11 15 10 23C9 32 14 40 19 40C21 40 22 39 24 39C26 39 27 40 29 40C34 40 39 32 38 23C37 15 29 13 24 17Z" fill={MOSS} {...S} />
            <path d="M24 17C24 13 25 10 27 8" fill="none" {...S} />
            <path d="M26 12C29 7 35 7 37 9C35 13 30 14 26 12Z" fill={SPROUT} {...S} />
            <path d="M15 24C15 21 17 19 19 18" fill="none" stroke={PAPER} strokeWidth={2} strokeLinecap="round" opacity={0.7} />
          </>
        )
      case 'curve':
        return (
          <>
            <path d="M10 38H38M10 38V10" fill="none" {...S} />
            <path d="M13 34C21 34 30 30 35 13" fill="none" stroke={OCHRE} strokeWidth={3.6} strokeLinecap="round" />
            <path d="M31 14L35 12L37 16" fill="none" stroke={OCHRE} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </>
        )
      case 'molecule':
        return (
          <>
            <path d="M17 26L22 17M27 17L33 24" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
            <circle cx={14} cy={29} r={6.5} fill={MOSS} {...S} />
            <circle cx={24} cy={14} r={6.5} fill={SPROUT} {...S} />
            <circle cx={35} cy={27} r={6.5} fill={MOSS} {...S} />
          </>
        )
      case 'calculator':
        return (
          <>
            <rect x={12} y={7} width={24} height={34} rx={4} fill={PAPER} {...S} />
            <rect x={16} y={11} width={16} height={8} rx={1.5} fill="#EBE2D0" {...S} />
            {[0, 1, 2].map((r) =>
              [0, 1, 2].map((c) => (
                <rect
                  key={`${r}-${c}`}
                  x={16 + c * 6}
                  y={23 + r * 5.5}
                  width={4}
                  height={3.6}
                  rx={1}
                  fill={r === 1 && c === 2 ? OCHRE : PAPER}
                  stroke={INK}
                  strokeWidth={1.4}
                />
              )),
            )}
          </>
        )
      case 'human':
        return (
          <>
            <circle cx={24} cy={12} r={5.5} fill={SPROUT} {...S} />
            <path d="M14 40V25C14 20 18 18 24 18C30 18 34 20 34 25V40H29V29H26V40H22V29H19V40Z" fill={MOSS} {...S} />
          </>
        )
      case 'notepad':
        return (
          <>
            <rect x={11} y={10} width={26} height={31} rx={3} fill={PAPER} {...S} />
            {[15, 21, 27, 33].map((x) => (
              <ellipse key={x} cx={x} cy={10} rx={1.8} ry={3} fill={OCHRE} stroke={INK} strokeWidth={1.4} />
            ))}
            <path d="M16 19H32M16 25H32M16 31H26" fill="none" {...S} />
          </>
        )
      case 'ring':
        return (
          <>
            <circle cx={24} cy={24} r={16} fill={PAPER} {...S} />
            <circle cx={24} cy={24} r={11} fill={MOSS} {...S} />
            <circle cx={24} cy={24} r={5.5} fill={PAPER} {...S} />
            <circle cx={24} cy={24} r={1.8} fill={INK} />
          </>
        )
      case 'pot':
        return (
          <>
            <path d="M10 23H38V32C38 37 34 40 29 40H19C14 40 10 37 10 32Z" fill={OCHRE} {...S} />
            <path d="M8 23H40" fill="none" {...S} />
            <path d="M20 23V18C20 15 22 14 24 14C26 14 28 15 28 18V23" fill="none" {...S} />
            <path d="M10 28H6M38 28H42" fill="none" {...S} />
            <path d="M15 30H33" fill="none" stroke={PAPER} strokeWidth={2} strokeLinecap="round" opacity={0.6} />
          </>
        )
      case 'qbook':
        return (
          <>
            <rect x={14} y={9} width={22} height={30} rx={2} fill="#EBE2D0" {...S} />
            <rect x={10} y={9} width={22} height={30} rx={2} fill={PAPER} {...S} />
            <path d="M17 18C17 14.5 19.500 13 21.500 13C24 13 26 14.500 26 17C26 19.500 23.500 20 21.500 21.500V24" fill="none" stroke={MOSS} strokeWidth={3} strokeLinecap="round" />
            <circle cx={21.5} cy={29} r={2} fill={MOSS} />
          </>
        )
      case 'quote':
        return (
          <>
            <path d="M10 12H38C39 12 40 13 40 14V30C40 31 39 32 38 32H24L16 39V32H10C9 32 8 31 8 30V14C8 13 9 12 10 12Z" fill={PAPER} {...S} />
            <path d="M15 19H33M15 25H27" fill="none" {...S} />
            <circle cx={34} cy={26} r={3} fill={OCHRE} stroke={INK} strokeWidth={1.4} />
          </>
        )
      case 'calendar':
        return (
          <>
            <rect x={9} y={11} width={30} height={28} rx={4} fill={PAPER} {...S} />
            <path d="M9 20H39" fill="none" {...S} />
            <path d="M16 8V14M32 8V14" fill="none" {...S} />
            <rect x={9} y={11} width={30} height={9} rx={4} fill={MOSS} {...S} />
            <circle cx={17} cy={28} r={2} fill={INK} />
            <circle cx={24} cy={28} r={2} fill={INK} />
            <circle cx={31} cy={28} r={3.2} fill={OCHRE} stroke={INK} strokeWidth={1.4} />
            <path d="M15 34H33" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" opacity={0.4} />
          </>
        )
      case 'camera':
        return (
          <>
            <path d="M17 14L19.500 10H28.500L31 14H37C38.700 14 40 15.300 40 17V33C40 34.700 38.700 36 37 36H11C9.300 36 8 34.700 8 33V17C8 15.300 9.300 14 11 14Z" fill={PAPER} {...S} />
            <circle cx={24} cy={25} r={7.5} fill={MOSS} {...S} />
            <circle cx={24} cy={25} r={3} fill={PAPER} stroke={INK} strokeWidth={1.4} />
            <circle cx={34} cy={19} r={1.6} fill={OCHRE} />
          </>
        )
      case 'qr':
        return (
          <>
            <rect x={9} y={9} width={12} height={12} rx={2} fill={PAPER} {...S} />
            <rect x={27} y={9} width={12} height={12} rx={2} fill={PAPER} {...S} />
            <rect x={9} y={27} width={12} height={12} rx={2} fill={PAPER} {...S} />
            <rect x={12.500} y={12.500} width={5} height={5} fill={MOSS} />
            <rect x={30.500} y={12.500} width={5} height={5} fill={MOSS} />
            <rect x={12.500} y={30.500} width={5} height={5} fill={MOSS} />
            <path d="M27 27H31V31H27ZM33 27H39V33H33ZM27 35H33V39H27ZM35 35H39V39H35Z" fill={INK} />
          </>
        )
      case 'translate':
        return (
          <>
            <rect x={7} y={10} width={20} height={20} rx={4} fill={PAPER} {...S} />
            <path d="M12 26L16 15L20 26M13.500 22.500H18.500" fill="none" {...S} />
            <rect x={23} y={20} width={18} height={18} rx={4} fill={MOSS} {...S} />
            <path d="M27 25H36M31.500 25V35M28.500 30H34.500M29 35C30 33 33 33 34 35" fill="none" stroke={PAPER} strokeWidth={1.8} strokeLinecap="round" />
          </>
        )
      case 'booklet':
        return (
          <>
            <path d="M24 13C20 10 14 10 9 12V36C14 34 20 34 24 37C28 34 34 34 39 36V12C34 10 28 10 24 13Z" fill={PAPER} {...S} />
            <path d="M24 13V37" fill="none" {...S} />
            <path d="M13 19H20M13 25H19M28 19H35M28 25H34" fill="none" stroke={MOSS} strokeWidth={2} strokeLinecap="round" />
          </>
        )
      case 'shop':
        return (
          <>
            <path d="M11 20V38H37V20" fill={PAPER} {...S} />
            <path d="M8 20L11 11H37L40 20C40 22.500 38 24 36 24C34 24 32 22.500 32 20C32 22.500 30 24 28 24C26 24 24 22.500 24 20C24 22.500 22 24 20 24C18 24 16 22.500 16 20C16 22.500 14 24 12 24C10 24 8 22.500 8 20Z" fill={MOSS} {...S} />
            <rect x={20} y={28} width={8} height={10} rx={1.5} fill={BROWN} {...S} />
          </>
        )
      case 'tag':
        return (
          <>
            <path d="M9 22L22 9H36C37.700 9 39 10.300 39 12V26L26 39L9 22Z" fill={PAPER} {...S} />
            <circle cx={31} cy={17} r={3} fill={MOSS} {...S} />
            <path d="M16 24L24 32" fill="none" stroke={OCHRE} strokeWidth={2.4} strokeLinecap="round" />
          </>
        )
      case 'pen':
        return (
          <>
            <path d="M30 8L40 18L20 38H10V28L30 8Z" fill={PAPER} {...S} />
            <path d="M27 11L37 21" fill="none" {...S} />
            <path d="M10 38L14 36L12 34L10 38Z" fill={INK} />
            <rect x={28} y={8} width={6} height={6} rx={1} transform="rotate(45 31 11)" fill={MOSS} stroke={INK} strokeWidth={1.6} />
          </>
        )
      case 'chart':
        return (
          <>
            <path d="M9 38H39" fill="none" {...S} />
            <rect x={12} y={26} width={6} height={12} rx={1.5} fill={MOSS} {...S} />
            <rect x={21} y={20} width={6} height={18} rx={1.5} fill={SPROUT} {...S} />
            <rect x={30} y={13} width={6} height={25} rx={1.5} fill={OCHRE} {...S} />
          </>
        )
      case 'folder':
        return (
          <>
            <path d="M8 14C8 12.900 8.900 12 10 12H19L23 16H38C39.100 16 40 16.900 40 18V34C40 35.100 39.100 36 38 36H10C8.900 36 8 35.100 8 34Z" fill={PAPER} {...S} />
            <path d="M8 21H40V34C40 35.100 39.100 36 38 36H10C8.900 36 8 35.100 8 34Z" fill={SPROUT} {...S} />
          </>
        )
      case 'chat':
        return (
          <>
            <path d="M10 11H38C39.100 11 40 11.900 40 13V29C40 30.100 39.100 31 38 31H25L17 38V31H10C8.900 31 8 30.100 8 29V13C8 11.900 8.900 11 10 11Z" fill={PAPER} {...S} />
            <circle cx={17} cy={21} r={2} fill={MOSS} />
            <circle cx={24} cy={21} r={2} fill={OCHRE} />
            <circle cx={31} cy={21} r={2} fill={MOSS} />
          </>
        )
      case 'clock':
        return (
          <>
            <circle cx={24} cy={24} r={15} fill={PAPER} {...S} />
            <path d="M24 14V24L31 28" fill="none" stroke={MOSS} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={24} cy={24} r={2} fill={INK} />
          </>
        )
      case 'checklist':
        return (
          <>
            <rect x={9} y={8} width={30} height={32} rx={4} fill={PAPER} {...S} />
            <path d="M14 17L16.500 19.500L20.500 14.500" fill="none" stroke={MOSS} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
            <path d="M25 17H34" fill="none" {...S} />
            <path d="M14 27L16.500 29.500L20.500 24.500" fill="none" stroke={MOSS} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
            <path d="M25 27H34" fill="none" {...S} />
          </>
        )
      case 'download':
        return (
          <>
            <path d="M10 30V37H38V30" fill={PAPER} {...S} />
            <path d="M24 8V28" fill="none" {...S} />
            <path d="M16 21L24 29L32 21" fill="none" stroke={MOSS} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </>
        )
      case 'upload':
        return (
          <>
            <path d="M10 30V37H38V30" fill={PAPER} {...S} />
            <path d="M24 28V9" fill="none" {...S} />
            <path d="M16 16L24 8L32 16" fill="none" stroke={MOSS} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </>
        )
      case 'compare':
        return (
          <>
            <rect x={7} y={13} width={14} height={24} rx={3} fill={PAPER} {...S} />
            <rect x={27} y={13} width={14} height={24} rx={3} fill={SPROUT} {...S} />
            <path d="M24 9V39" fill="none" stroke={INK} strokeWidth={1.6} strokeDasharray="3 3" />
            <path d="M11 21H17M11 27H15M31 21H37M31 27H35" fill="none" {...S} />
          </>
        )
      case 'history':
        return (
          <>
            <path d="M10 24C10 16.300 16.300 10 24 10C31.700 10 38 16.300 38 24C38 31.700 31.700 38 24 38C19.500 38 15.500 36 13 32.500" fill={PAPER} {...S} />
            <path d="M8 17V24H15" fill="none" {...S} />
            <path d="M24 16V24L29.500 27.500" fill="none" stroke={MOSS} strokeWidth={2.6} strokeLinecap="round" />
          </>
        )
      case 'box':
        return (
          <>
            <path d="M8 16L24 9L40 16V34L24 41L8 34Z" fill={PAPER} {...S} />
            <path d="M8 16L24 23L40 16M24 23V41" fill="none" {...S} />
            <path d="M16 12.500L32 19.500" fill="none" stroke={MOSS} strokeWidth={2.4} strokeLinecap="round" />
          </>
        )
      case 'wrench':
        return (
          <>
            <path d="M31 9C27 9 24 12 24 16C24 17.200 24.300 18.300 24.800 19.300L10 34C8.500 35.500 8.500 38 10 39.500C11.500 41 14 41 15.500 39.500L30.300 24.800C31.300 25.300 32.400 25.600 33.600 25.600C37.600 25.600 40.600 22.600 40.600 18.600L35.600 21.600L31.600 20.600L30.600 16.600L33.600 11.600C32.800 10 32 9 31 9Z" fill={MOSS} {...S} />
          </>
        )
      case 'user':
        return (
          <>
            <circle cx={24} cy={17} r={7.5} fill={SPROUT} {...S} />
            <path d="M10 39C10 31.500 16 27 24 27C32 27 38 31.500 38 39" fill={MOSS} {...S} />
          </>
        )
      case 'home':
        return (
          <>
            <path d="M9 22L24 9L39 22V38C39 39.100 38.100 40 37 40H11C9.900 40 9 39.100 9 38Z" fill={MOSS} {...S} />
            <rect x={19} y={27} width={10} height={13} rx={1.5} fill={PAPER} {...S} />
          </>
        )
      case 'list':
        return (
          <>
            <rect x={9} y={9} width={30} height={30} rx={4} fill={PAPER} {...S} />
            <path d="M15 18H33M15 24H33M15 30H27" fill="none" {...S} />
            <circle cx={33} cy={30} r={2.4} fill={OCHRE} />
          </>
        )
      case 'cup':
        return (
          <>
            <path d="M15 17H33L30.500 39C30.300 40.100 29.400 41 28.300 41H19.700C18.600 41 17.700 40.100 17.500 39Z" fill={PAPER} {...S} />
            <path d="M13 17H35" fill="none" {...S} />
            <path d="M16 11H32V17H16Z" fill={OCHRE} {...S} />
            <path d="M27 11L30 5" fill="none" stroke={MOSS} strokeWidth={2.4} strokeLinecap="round" />
            <path d="M20.500 25C20.500 28 22.500 30 24 30C25.500 30 27.500 28 27.500 25" fill="none" stroke={MOSS} strokeWidth={2.2} strokeLinecap="round" />
          </>
        )
      case 'bread':
        return (
          <>
            <path d="M9 29C9 19 15 13 24 13C33 13 39 19 39 29V35C39 37 37.500 38 36 38H12C10.500 38 9 37 9 35Z" fill={OCHRE} {...S} />
            <path d="M16 20L19 25M24 18L27 23M32 20L35 25" fill="none" stroke={PAPER} strokeWidth={2.4} strokeLinecap="round" />
            <path d="M13 38V41H35V38" fill="none" {...S} />
          </>
        )
      case 'bowl':
        return (
          <>
            <path d="M9 24H39C39 32 32.500 39 24 39C15.500 39 9 32 9 24Z" fill={PAPER} {...S} />
            <path d="M15 39H33" fill="none" {...S} />
            <path d="M14 20C17 17 20 18 22 20C24 16 28 15 31 18C32.500 19 33.500 20 34 20" fill="none" stroke={SPROUT} strokeWidth={2.4} strokeLinecap="round" />
            <path d="M30 8L36 22M35 7L39 21" fill="none" stroke={OCHRE} strokeWidth={2.2} strokeLinecap="round" />
          </>
        )
      case 'leaf':
        return (
          <>
            <path d="M12 36C10 24 17 12 36 10C38 27 29 37 16 37C14.500 37 13 36.500 12 36Z" fill={SPROUT} {...S} />
            <path d="M14 35C20 28 26 22 33 15" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
            <path d="M21 28L19 22M27 22L25 16M20 29L27 30" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          </>
        )
      case 'tray':
        return (
          <>
            <rect x={7} y={14} width={34} height={24} rx={5} fill={PAPER} {...S} />
            <rect x={11} y={18} width={12} height={16} rx={2.5} fill={SPROUT} stroke={INK} strokeWidth={1.8} />
            <rect x={26} y={18} width={11} height={6.500} rx={2} fill={OCHRE} stroke={INK} strokeWidth={1.8} />
            <rect x={26} y={27.500} width={11} height={6.500} rx={2} fill={MOSS} stroke={INK} strokeWidth={1.8} />
          </>
        )
      case 'spark':
      default:
        return (
          <>
            <path d="M24 8L27.500 19.500L39 23L27.500 26.500L24 38L20.500 26.500L9 23L20.500 19.500Z" fill={SPROUT} {...S} />
            <circle cx={36} cy={12} r={2.5} fill={OCHRE} stroke={INK} strokeWidth={1.4} />
          </>
        )
    }
  })()

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-hidden="true" style={{ flex: 'none', display: 'block' }} {...rest}>
      {glyph}
    </svg>
  )
}

/* ============ 线性小图标（24 网格，1.8 描边） ============ */

export type IconName =
  | 'search'
  | 'arrow-right'
  | 'arrow-left'
  | 'chevron-down'
  | 'chevron-right'
  | 'check'
  | 'close'
  | 'plus'
  | 'minus'
  | 'filter'
  | 'info'
  | 'alert'
  | 'share'
  | 'print'
  | 'upload'
  | 'download'
  | 'copy'
  | 'edit'
  | 'trash'
  | 'star'
  | 'link'
  | 'image'
  | 'refresh'
  | 'book'
  | 'menu'
  | 'scan'
  | 'eye'
  | 'more'
  | 'heart'
  | 'compare'
  | 'history'
  | 'chat'
  | 'mic'
  | 'send'
  | 'stop'
  | 'volume'

type IProps = SVGProps<SVGSVGElement> & { name: IconName; size?: number }

export function Icon({ name, size = 20, ...rest }: IProps) {
  const p = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  const glyph = (() => {
    switch (name) {
      case 'search':
        return (
          <>
            <circle cx={11} cy={11} r={6.5} {...p} />
            <path d="M16 16L20.500 20.500" {...p} />
          </>
        )
      case 'arrow-right':
        return (
          <>
            <path d="M4 12H19" {...p} />
            <path d="M13 6L19 12L13 18" {...p} />
          </>
        )
      case 'arrow-left':
        return (
          <>
            <path d="M20 12H5" {...p} />
            <path d="M11 6L5 12L11 18" {...p} />
          </>
        )
      case 'chevron-down':
        return <path d="M6 9L12 15L18 9" {...p} />
      case 'chevron-right':
        return <path d="M9 6L15 12L9 18" {...p} />
      case 'check':
        return <path d="M5 12.500L10 17.500L19 7" {...p} />
      case 'close':
        return (
          <>
            <path d="M6 6L18 18" {...p} />
            <path d="M18 6L6 18" {...p} />
          </>
        )
      case 'plus':
        return (
          <>
            <path d="M12 5V19" {...p} />
            <path d="M5 12H19" {...p} />
          </>
        )
      case 'minus':
        return <path d="M5 12H19" {...p} />
      case 'filter':
        return <path d="M4 6H20L14 13V19L10 17V13L4 6Z" {...p} />
      case 'info':
        return (
          <>
            <circle cx={12} cy={12} r={8.5} {...p} />
            <path d="M12 11V16" {...p} />
            <circle cx={12} cy={8} r={0.9} fill="currentColor" />
          </>
        )
      case 'alert':
        return (
          <>
            <path d="M12 4L21 19H3L12 4Z" {...p} />
            <path d="M12 10V14" {...p} />
            <circle cx={12} cy={16.800} r={0.9} fill="currentColor" />
          </>
        )
      case 'share':
        return (
          <>
            <path d="M12 15V4" {...p} />
            <path d="M8 8L12 4L16 8" {...p} />
            <path d="M5 13V19H19V13" {...p} />
          </>
        )
      case 'print':
        return (
          <>
            <path d="M7 9V4H17V9" {...p} />
            <rect x={4} y={9} width={16} height={8} rx={2} {...p} />
            <path d="M7 14H17V20H7Z" {...p} />
          </>
        )
      case 'upload':
        return (
          <>
            <path d="M12 16V5" {...p} />
            <path d="M8 9L12 5L16 9" {...p} />
            <path d="M5 15V19H19V15" {...p} />
          </>
        )
      case 'download':
        return (
          <>
            <path d="M12 4V15" {...p} />
            <path d="M8 11L12 15L16 11" {...p} />
            <path d="M5 15V19H19V15" {...p} />
          </>
        )
      case 'copy':
        return (
          <>
            <rect x={8} y={8} width={11} height={12} rx={2} {...p} />
            <path d="M16 8V6C16 5 15 4 14 4H6C5 4 4 5 4 6V15C4 16 5 17 6 17H8" {...p} />
          </>
        )
      case 'edit':
        return (
          <>
            <path d="M4 20H8L18 10L14 6L4 16V20Z" {...p} />
            <path d="M12 8L16 12" {...p} />
          </>
        )
      case 'trash':
        return (
          <>
            <path d="M4 7H20" {...p} />
            <path d="M9 7V4H15V7" {...p} />
            <path d="M6 7L7 20H17L18 7" {...p} />
          </>
        )
      case 'star':
        return <path d="M12 4L14.600 9.600L20.500 10.300L16.200 14.400L17.400 20.300L12 17.300L6.600 20.300L7.800 14.400L3.500 10.300L9.400 9.600Z" {...p} />
      case 'link':
        return (
          <>
            <path d="M10 14C11.500 15.500 14 15.500 15.500 14L19 10.500C20.500 9 20.500 6.500 19 5C17.500 3.500 15 3.500 13.500 5L12 6.500" {...p} />
            <path d="M14 10C12.500 8.500 10 8.500 8.500 10L5 13.500C3.500 15 3.500 17.500 5 19C6.500 20.500 9 20.500 10.500 19L12 17.500" {...p} />
          </>
        )
      case 'image':
        return (
          <>
            <rect x={4} y={5} width={16} height={14} rx={2} {...p} />
            <circle cx={9} cy={10} r={1.500} {...p} />
            <path d="M4 16L9 12L13 15L16 13L20 16" {...p} />
          </>
        )
      case 'refresh':
        return (
          <>
            <path d="M19 12C19 16 16 19 12 19C8 19 5 16 5 12C5 8 8 5 12 5C14.500 5 16.700 6.300 18 8.300" {...p} />
            <path d="M18.500 4V8.500H14" {...p} />
          </>
        )
      case 'book':
        return (
          <>
            <path d="M12 6C10 4.500 7 4.500 4 5.500V18.500C7 17.500 10 17.500 12 19C14 17.500 17 17.500 20 18.500V5.500C17 4.500 14 4.500 12 6Z" {...p} />
            <path d="M12 6V19" {...p} />
          </>
        )
      case 'menu':
        return (
          <>
            <path d="M4 7H20" {...p} />
            <path d="M4 12H20" {...p} />
            <path d="M4 17H20" {...p} />
          </>
        )
      case 'scan':
        return (
          <>
            <path d="M4 8V5H7M17 5H20V8M20 16V19H17M7 19H4V16" {...p} />
            <path d="M4 12H20" {...p} />
          </>
        )
      case 'eye':
        return (
          <>
            <path d="M3 12C5 8 8.500 6 12 6C15.500 6 19 8 21 12C19 16 15.500 18 12 18C8.500 18 5 16 3 12Z" {...p} />
            <circle cx={12} cy={12} r={2.800} {...p} />
          </>
        )
      case 'heart':
        return <path d="M12 19C6 15 4 12 4 9C4 6.500 6 5 8 5C9.800 5 11.200 6 12 7.500C12.800 6 14.200 5 16 5C18 5 20 6.500 20 9C20 12 18 15 12 19Z" {...p} />
      case 'compare':
        return (
          <>
            <rect x={4} y={5} width={7} height={14} rx={1.5} {...p} />
            <rect x={13} y={5} width={7} height={14} rx={1.5} {...p} />
            <path d="M12 3V21" {...p} strokeDasharray="2 2" />
          </>
        )
      case 'history':
        return (
          <>
            <path d="M4 12C4 7.6 7.6 4 12 4C16.4 4 20 7.6 20 12C20 16.4 16.4 20 12 20C9.4 20 7.1 18.8 5.6 16.9" {...p} />
            <path d="M3 9V13H7" {...p} />
            <path d="M12 8V12L15 14" {...p} />
          </>
        )
      case 'chat':
        return (
          <>
            <path d="M4 6C4 5 4.9 4 5.9 4H18.1C19.1 4 20 5 20 6V15C20 16 19.1 17 18.1 17H9L5 20V17H5.9C4.9 17 4 16 4 15Z" {...p} />
            <path d="M8 9H16M8 12.5H13" {...p} />
          </>
        )
      case 'mic':
        return (
          <>
            <rect x={9} y={3.5} width={6} height={10} rx={3} {...p} />
            <path d="M5.5 11.5C5.5 15.1 8.4 18 12 18C15.6 18 18.5 15.1 18.5 11.5" {...p} />
            <path d="M12 18V21" {...p} />
          </>
        )
      case 'send':
        return (
          <>
            <path d="M4 11.5L20 4L14.5 20L11.5 13.5L4 11.5Z" {...p} />
            <path d="M11.5 13.5L20 4" {...p} />
          </>
        )
      case 'stop':
        return <rect x={6} y={6} width={12} height={12} rx={2.5} fill="currentColor" stroke="none" />
      case 'volume':
        return (
          <>
            <path d="M4 9.5H8L13 5.5V18.5L8 14.5H4V9.5Z" {...p} />
            <path d="M16 9C17.3 10.2 17.3 13.8 16 15" {...p} />
            <path d="M18.5 6.5C21 9 21 15 18.5 17.5" {...p} />
          </>
        )
      case 'more':
      default:
        return (
          <>
            <circle cx={6} cy={12} r={1.300} fill="currentColor" />
            <circle cx={12} cy={12} r={1.300} fill="currentColor" />
            <circle cx={18} cy={12} r={1.300} fill="currentColor" />
          </>
        )
    }
  })()

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-hidden="true" style={{ flex: 'none', display: 'block' }} {...rest}>
      {glyph}
    </svg>
  )
}
