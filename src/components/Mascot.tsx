import { useEffect, useId, useRef, useState } from 'react'

/**
 * 小据 —— 档案室里的核对助手（2D 扁平矢量）
 * 角色基准：design/mascot/v2/character-sheet.jpg
 * 四个必须认出的细节：折角吊牌身体、苔绿蝴蝶结 + 嫩芽、棕色小挎包、放大镜。
 * 只用六色；腮红用赭石的低透明度叠在奶油纸上，不引入第七种色相。
 */

export type MascotPose =
  | 'stand'      // 站姿，左手自然下垂
  | 'wave'       // 挥手
  | 'card'       // 举白卡
  | 'write'      // 写字
  | 'tea'        // 喝茶
  | 'magnifier'  // 举放大镜
  | 'thumb'      // 点赞（只用于中性完成反馈）
  | 'question'   // 歪头 + 问号
  | 'alert'      // 举手提醒
  | 'think'      // 托腮看放大镜
  | 'sleep'      // 趴睡
  | 'sit'        // 坐姿（扶吊牌 / 坐档案盒）
  | 'hang'       // 挂牌（公示页顶带）
  | 'milk'       // 抱牛奶盒（保质期页）
  | 'ring'       // 举进度环（目标页）
  | 'search'     // 举高放大镜寻找（搜索页）
  | 'cheer'      // 双手举起欢呼（分享 / 完成态）
  | 'star'       // 抱着星星收藏（收藏页）
  | 'idea'       // 举起灵感便签（提示 / 发现）
  | 'scan'       // 举起扫描框核对标签（拍照 / 搜索）
  | 'point'      // 指向右侧给下一步指引（引导 / 交互反馈）

export type MascotFace = 'smile' | 'happy' | 'alert' | 'question' | 'think' | 'sleep' | 'wow' | 'wink'

export interface MascotProps {
  pose?: MascotPose
  face?: MascotFace
  size?: number
  /** 贴纸白边 */
  sticker?: boolean
  /** 只露上半身（从卡片后探头） */
  peek?: boolean
  className?: string
  title?: string
  /** 关闭眨眼等动效 */
  still?: boolean
}

const INK = '#1F2420'
const BODY = '#FFFDF8'
const FOLD = '#EBE2D0'
const PAPER = '#FFFDF8'
const MOSS = '#4F6B4A'
const SPROUT = '#7A9A63'
const OCHRE = '#A65A3A'
const BROWN = '#7A5230'
const SW = 2

function Limb({ d }: { d: string }) {
  return (
    <g>
      <path d={d} fill="none" stroke={INK} strokeWidth={13} strokeLinecap="round" />
      <path d={d} fill="none" stroke={BODY} strokeWidth={9.2} strokeLinecap="round" />
    </g>
  )
}

function Hand({ cx, cy, r = 7.5 }: { cx: number; cy: number; r?: number }) {
  return <circle cx={cx} cy={cy} r={r} fill={BODY} stroke={INK} strokeWidth={SW} />
}

function Magnifier({ cx, cy, r = 20, angle = 0 }: { cx: number; cy: number; r?: number; angle?: number }) {
  const hx = cx - r * 0.72
  const hy = cy + r * 0.72
  return (
    <g transform={`rotate(${angle} ${cx} ${cy})`}>
      <line x1={hx} y1={hy} x2={hx - 20} y2={hy + 20} stroke={INK} strokeWidth={10} strokeLinecap="round" />
      <line x1={hx} y1={hy} x2={hx - 20} y2={hy + 20} stroke={BROWN} strokeWidth={6} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={r} fill={PAPER} stroke={INK} strokeWidth={4} />
      <circle cx={cx} cy={cy} r={r - 5} fill="rgba(31,36,32,0.06)" />
      <path
        d={`M ${cx - r * 0.5} ${cy - r * 0.1} A ${r * 0.55} ${r * 0.55} 0 0 1 ${cx - r * 0.05} ${cy - r * 0.55}`}
        fill="none"
        stroke={PAPER}
        strokeWidth={3}
        strokeLinecap="round"
      />
    </g>
  )
}

function Satchel() {
  return (
    <g className="mascot-satchel">
      {/* 背带：从右下斜挎到左下的小包（避开脸部） */}
      <path d="M 152 118 L 66 152" stroke={INK} strokeWidth={7} strokeLinecap="round" />
      <path d="M 152 118 L 66 152" stroke={BROWN} strokeWidth={4.2} strokeLinecap="round" />
      <rect x={42} y={138} width={44} height={34} rx={9} fill={BROWN} stroke={INK} strokeWidth={SW} />
      <path
        d="M 43 148 H 85 V 156 Q 85 161 80 161 H 48 Q 43 161 43 156 Z"
        fill="rgba(31,36,32,0.16)"
        stroke={INK}
        strokeWidth={1.4}
      />
      <rect x={60} y={153} width={8} height={9} rx={2} fill={PAPER} stroke={INK} strokeWidth={1.3} />
      {/* 挂在包上的小放大镜：保证任何姿态都能认出第四个细节 */}
      <line x1={88} y1={158} x2={96} y2={166} stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <line x1={88} y1={158} x2={96} y2={166} stroke={BROWN} strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={101} cy={171} r={8} fill={PAPER} stroke={INK} strokeWidth={2.2} />
      <circle cx={101} cy={171} r={5} fill="rgba(31,36,32,0.06)" />
    </g>
  )
}

function Bow() {
  return (
    <g className="mascot-bow">
      {/* 嫩芽 */}
      <path d="M 100 40 C 96 30, 90 20, 79 13 C 81 26, 89 36, 100 40 Z" fill={SPROUT} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M 100 40 C 104 30, 110 20, 121 13 C 119 26, 111 36, 100 40 Z" fill={SPROUT} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {/* 蝴蝶结 */}
      <path
        d="M 98 47 C 88 34, 69 30, 61 39 C 57 47, 68 59, 82 57 C 90 56, 96 53, 98 47 Z"
        fill={MOSS}
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      <path
        d="M 102 47 C 112 34, 131 30, 139 39 C 143 47, 132 59, 118 57 C 110 56, 104 53, 102 47 Z"
        fill={MOSS}
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      <path d="M 84 44 L 92 47" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M 116 44 L 108 47" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
      <rect x={91} y={38} width={18} height={18} rx={7} fill={MOSS} stroke={INK} strokeWidth={SW} />
      <rect x={91} y={38} width={18} height={18} rx={7} fill="rgba(31,36,32,0.12)" />
    </g>
  )
}

function Face({ face, blink }: { face: MascotFace; blink: boolean }) {
  const eyeL = 80
  const eyeR = 120
  const eyeY = 98

  const openEye = (cx: number) => (
    <g>
      <ellipse cx={cx} cy={eyeY} rx={9.5} ry={12} fill={INK} />
      <circle cx={cx - 3.2} cy={eyeY - 4.5} r={3.6} fill={PAPER} />
      <circle cx={cx + 3.4} cy={eyeY + 4.6} r={1.8} fill={PAPER} />
    </g>
  )

  const happyEye = (cx: number) => (
    <path
      d={`M ${cx - 9} ${eyeY + 2} Q ${cx} ${eyeY - 10} ${cx + 9} ${eyeY + 2}`}
      fill="none"
      stroke={INK}
      strokeWidth={3}
      strokeLinecap="round"
    />
  )

  const sleepEye = (cx: number) => (
    <path
      d={`M ${cx - 9} ${eyeY} Q ${cx} ${eyeY + 8} ${cx + 9} ${eyeY}`}
      fill="none"
      stroke={INK}
      strokeWidth={3}
      strokeLinecap="round"
    />
  )

  const sideEye = (cx: number, dir: number) => (
    <g>
      <ellipse cx={cx} cy={eyeY} rx={9.5} ry={12} fill={INK} />
      <circle cx={cx + dir * 3} cy={eyeY - 3} r={3.6} fill={PAPER} />
      <circle cx={cx + dir * 5} cy={eyeY + 4} r={1.8} fill={PAPER} />
    </g>
  )

  let eyes: React.ReactNode
  let mouth: React.ReactNode
  let brows: React.ReactNode = null

  switch (face) {
    case 'happy':
      eyes = (
        <>
          {happyEye(eyeL)}
          {happyEye(eyeR)}
        </>
      )
      mouth = <path d="M 91 117 Q 100 130 109 117 Z" fill={OCHRE} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      break
    case 'sleep':
      eyes = (
        <>
          {sleepEye(eyeL)}
          {sleepEye(eyeR)}
        </>
      )
      mouth = <path d="M 96 121 Q 100 124 104 121" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      break
    case 'alert':
      eyes = (
        <>
          {openEye(eyeL)}
          {openEye(eyeR)}
        </>
      )
      brows = (
        <>
          <path d={`M ${eyeL - 10} ${eyeY - 19} L ${eyeL + 8} ${eyeY - 15}`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
          <path d={`M ${eyeR + 10} ${eyeY - 19} L ${eyeR - 8} ${eyeY - 15}`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
        </>
      )
      mouth = <path d="M 94 123 Q 100 119 106 123" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      break
    case 'question':
      eyes = (
        <>
          {openEye(eyeL)}
          {openEye(eyeR)}
        </>
      )
      mouth = <ellipse cx={100} cy={122} rx={4} ry={5} fill={INK} />
      break
    case 'think':
      eyes = (
        <>
          {sideEye(eyeL, 1)}
          {sideEye(eyeR, 1)}
        </>
      )
      mouth = <path d="M 94 122 Q 100 125 106 121" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      break
    case 'wow':
      eyes = (
        <>
          {openEye(eyeL)}
          {openEye(eyeR)}
        </>
      )
      mouth = <ellipse cx={100} cy={122} rx={5} ry={6} fill={OCHRE} stroke={INK} strokeWidth={SW} />
      break
    case 'wink':
      eyes = (
        <>
          {openEye(eyeL)}
          {happyEye(eyeR)}
        </>
      )
      mouth = <path d="M 90 116 Q 100 130 110 116 Z" fill={OCHRE} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      break
    default:
      eyes = (
        <>
          {openEye(eyeL)}
          {openEye(eyeR)}
        </>
      )
      mouth = <path d="M 92 118 Q 100 126 108 118" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
  }

  return (
    <g>
      {brows}
      <g className={blink ? 'mascot-eyes' : undefined}>{eyes}</g>
      <ellipse cx={62} cy={116} rx={9.5} ry={5.6} fill={OCHRE} opacity={0.3} />
      <ellipse cx={138} cy={116} rx={9.5} ry={5.6} fill={OCHRE} opacity={0.3} />
      {mouth}
    </g>
  )
}

function Body() {
  return (
    <g>
      <path
        d="M 54 50 H 128 L 158 80 V 148 Q 158 170 136 170 H 64 Q 42 170 42 148 V 62 Q 42 50 54 50 Z"
        fill={BODY}
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      {/* 折角 */}
      <path d="M 128 50 V 68 Q 128 80 140 80 H 158 Z" fill={FOLD} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {/* 吊牌孔 */}
      <circle cx={100} cy={68} r={6.4} fill={FOLD} stroke={INK} strokeWidth={1.6} />
      <circle cx={100} cy={68} r={2.6} fill={PAPER} stroke={INK} strokeWidth={1.2} />
    </g>
  )
}

function Legs({ sit }: { sit?: boolean }) {
  if (sit) {
    return (
      <g>
        <Limb d="M 80 168 L 66 184" />
        <Limb d="M 120 168 L 134 184" />
      </g>
    )
  }
  return (
    <g>
      <Limb d="M 82 166 L 82 190" />
      <Limb d="M 118 166 L 118 190" />
    </g>
  )
}

function QuestionMark({ x = 150, y = 40 }: { x?: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        d="M 0 10 Q 0 0 9 0 Q 18 0 18 9 Q 18 16 9 18 L 9 24"
        fill="none"
        stroke={INK}
        strokeWidth={5.5}
        strokeLinecap="round"
      />
      <circle cx={9} cy={33} r={3.2} fill={INK} />
    </g>
  )
}

/**
 * 各姿态绘制包围盒 → 画布中心的视觉校正量（viewBox 200×220，目标中心 100,110）。
 * 让角色本体在不同姿态、不同容器尺寸中都保持视觉居中，不因抬手/道具偏移。
 */
const POSE_CENTER: Record<MascotPose, { dx: number; dy: number }> = {
  stand: { dx: 0, dy: 5.8 },
  card: { dx: 0, dy: 5.5 },
  milk: { dx: 0, dy: 5.5 },
  ring: { dx: 0, dy: 5.5 },
  wave: { dx: -10.7, dy: 5.8 },
  alert: { dx: -11.7, dy: 5.8 },
  magnifier: { dx: -9.2, dy: 5.8 },
  thumb: { dx: -6.7, dy: 5.8 },
  question: { dx: -2.8, dy: 5.9 },
  think: { dx: 2.8, dy: 5.8 },
  write: { dx: 9.3, dy: 1.6 },
  sleep: { dx: 0, dy: -1 },
  hang: { dx: 0.5, dy: 8.3 },
  sit: { dx: 0, dy: 8.8 },
  tea: { dx: -1.2, dy: 5.8 },
  search: { dx: -2, dy: 5.8 },
  cheer: { dx: 0, dy: 5.8 },
  star: { dx: 0, dy: 5.8 },
  idea: { dx: -5.5, dy: 5.8 },
  scan: { dx: 0, dy: 5.5 },
  point: { dx: -10.7, dy: 5.8 },
}

export function Mascot({
  pose = 'stand',
  face,
  size = 120,
  sticker = true,
  peek = false,
  className,
  title = '小据插画',
  still = false,
}: MascotProps) {
  const uid = useId().replace(/:/g, '')
  const phase = uid.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 5
  const resolvedFace: MascotFace =
    face ??
    (pose === 'alert'
      ? 'alert'
      : pose === 'question'
        ? 'question'
        : pose === 'think'
          ? 'think'
          : pose === 'sleep'
            ? 'sleep'
            : pose === 'thumb' || pose === 'card' || pose === 'cheer' || pose === 'star' || pose === 'idea'
              ? 'happy'
              : pose === 'point'
                ? 'wink'
                : 'smile')

  const blink = !still && resolvedFace !== 'sleep' && resolvedFace !== 'happy'
  const tilt = pose === 'question' ? -6 : 0
  const bodyShift = peek ? 30 : 0

  let arms: React.ReactNode
  let props: React.ReactNode = null
  let extras: React.ReactNode = null

  switch (pose) {
    case 'wave':
      arms = (
        <>
          <Limb d="M 44 122 L 28 138" />
          <g className="mascot-wave-hand">
            <Limb d="M 156 120 L 180 96" />
            <Hand cx={181} cy={94} />
          </g>
        </>
      )
      extras = (
        <g stroke={INK} strokeWidth={2} strokeLinecap="round" opacity={0.55}>
          <path d="M 190 84 L 196 80" />
          <path d="M 192 96 L 199 96" />
        </g>
      )
      break
    case 'card':
      arms = (
        <>
          <Limb d="M 44 128 L 58 148" />
          <Limb d="M 156 128 L 142 148" />
        </>
      )
      props = (
        <g>
          <rect x={56} y={124} width={88} height={54} rx={7} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <path d="M 68 140 H 132" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.25} />
          <path d="M 68 152 H 120" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.25} />
          <path d="M 68 164 H 104" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.25} />
          <Hand cx={56} cy={150} />
          <Hand cx={144} cy={150} />
        </g>
      )
      break
    case 'write':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 130 140" />
        </>
      )
      props = (
        <g>
          <rect x={22} y={150} width={76} height={50} rx={6} transform="rotate(-7 60 175)" fill={PAPER} stroke={INK} strokeWidth={SW} />
          <path d="M 36 166 L 78 161" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.3} />
          <path d="M 38 178 L 70 174" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.3} />
          <path d="M 138 120 L 106 152" stroke={INK} strokeWidth={8} strokeLinecap="round" />
          <path d="M 138 120 L 106 152" stroke={BROWN} strokeWidth={4.6} strokeLinecap="round" />
          <path d="M 106 152 L 101 158" stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <Hand cx={131} cy={140} />
        </g>
      )
      break
    case 'tea':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 146 136" />
        </>
      )
      props = (
        <g>
          <path d="M 130 120 H 166 V 138 Q 166 150 154 150 H 142 Q 130 150 130 138 Z" fill={PAPER} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M 166 126 Q 178 126 178 134 Q 178 142 166 142" fill="none" stroke={INK} strokeWidth={SW} />
          <path d="M 136 130 H 160" stroke={OCHRE} strokeWidth={2} strokeLinecap="round" opacity={0.5} />
          <path d="M 142 110 Q 138 104 142 98" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" opacity={0.45} />
          <path d="M 154 110 Q 150 104 154 98" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" opacity={0.45} />
          <Hand cx={146} cy={140} />
        </g>
      )
      break
    case 'magnifier':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 152 134" />
        </>
      )
      props = (
        <g>
          <Magnifier cx={172} cy={104} r={21} angle={-8} />
          <Hand cx={152} cy={134} />
        </g>
      )
      break
    case 'thumb':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 120 L 178 112" />
        </>
      )
      props = (
        <g>
          <Hand cx={180} cy={110} r={9} />
          <rect x={176} y={92} width={9} height={16} rx={4.5} fill={BODY} stroke={INK} strokeWidth={SW} />
        </g>
      )
      break
    case 'question':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 172 138" />
        </>
      )
      extras = <QuestionMark x={158} y={26} />
      break
    case 'alert':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <g className="mascot-alert-hand">
            <Limb d="M 156 118 L 182 100" />
            <Hand cx={183} cy={98} r={8.5} />
          </g>
        </>
      )
      extras = (
        <g stroke={OCHRE} strokeWidth={2.2} strokeLinecap="round" opacity={0.7}>
          <path d="M 190 84 L 197 79" />
          <path d="M 194 97 L 202 96" />
          <path d="M 190 110 L 197 113" />
        </g>
      )
      break
    case 'think':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 126 L 132 146" />
        </>
      )
      props = (
        <g>
          <Magnifier cx={150} cy={118} r={19} angle={-18} />
          <Hand cx={128} cy={148} />
        </g>
      )
      break
    case 'sleep':
      arms = (
        <>
          <Limb d="M 44 128 L 28 144" />
          <Limb d="M 156 128 L 172 144" />
        </>
      )
      props = (
        <g>
          <rect x={26} y={168} width={148} height={14} rx={4} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <rect x={32} y={182} width={136} height={14} rx={4} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <rect x={24} y={196} width={152} height={14} rx={4} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <path d="M 44 175 H 96" stroke={INK} strokeWidth={1.3} opacity={0.25} />
          <path d="M 52 189 H 112" stroke={INK} strokeWidth={1.3} opacity={0.25} />
        </g>
      )
      extras = (
        <g fill={INK} opacity={0.6} fontWeight={700} style={{ fontFamily: 'var(--font-mono)' }}>
          <text x={158} y={50} fontSize={16}>z</text>
          <text x={170} y={36} fontSize={12}>z</text>
        </g>
      )
      break
    case 'milk':
      arms = (
        <>
          <Limb d="M 44 126 L 66 150" />
          <Limb d="M 156 126 L 136 150" />
        </>
      )
      props = (
        <g>
          {/* 牛奶盒：正面 + 折顶 + 侧面 */}
          <path d="M 78 136 H 126 V 196 H 78 Z" fill={PAPER} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M 126 136 L 146 120 V 180 L 126 196 Z" fill={FOLD} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M 78 136 L 98 120 H 146 L 126 136 Z" fill={FOLD} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M 86 158 H 118" stroke={MOSS} strokeWidth={4} strokeLinecap="round" />
          <path d="M 86 168 H 108" stroke={MOSS} strokeWidth={3} strokeLinecap="round" opacity={0.7} />
          {/* 盒身上的小嫩芽，和蝴蝶结呼应 */}
          <path d="M 102 186 C 99 181 94 178 89 177 C 90 183 95 186 102 186 Z" fill={SPROUT} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          <path d="M 102 186 C 105 181 110 178 115 177 C 114 183 109 186 102 186 Z" fill={SPROUT} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          <Hand cx={68} cy={152} />
          <Hand cx={134} cy={152} />
        </g>
      )
      break
    case 'ring':
      arms = (
        <>
          <Limb d="M 44 124 L 58 138" />
          <Limb d="M 156 118 L 140 132" />
        </>
      )
      props = (
        <g>
          <circle cx={132} cy={112} r={24} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <circle cx={132} cy={112} r={16} fill="none" stroke={MOSS} strokeWidth={6} strokeLinecap="round" strokeDasharray="76 24" />
          <circle cx={132} cy={112} r={8} fill={FOLD} stroke={INK} strokeWidth={1.6} />
          <Hand cx={124} cy={134} />
        </g>
      )
      break
    case 'sit':
      arms = (
        <>
          <Limb d="M 44 124 L 32 142" />
          <Limb d="M 156 124 L 168 142" />
        </>
      )
      break
    case 'hang':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 172 138" />
        </>
      )
      extras = <path d="M 100 68 L 100 8" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
      break
    case 'search':
      arms = (
        <>
          <Limb d="M 44 122 L 28 138" />
          <Limb d="M 156 122 L 168 102" />
        </>
      )
      props = (
        <g>
          <Magnifier cx={168} cy={82} r={22} angle={10} />
          <Hand cx={168} cy={102} />
        </g>
      )
      extras = (
        <g stroke={INK} strokeWidth={2} strokeLinecap="round" opacity={0.5}>
          <path d="M 188 56 L 194 50" />
          <path d="M 140 56 L 135 50" />
          <path d="M 148 72 L 141 72" />
        </g>
      )
      break
    case 'cheer':
      arms = (
        <>
          <g className="mascot-cheer-hand mascot-cheer-hand--l">
            <Limb d="M 44 120 L 24 96" />
            <Hand cx={22} cy={94} />
          </g>
          <g className="mascot-cheer-hand mascot-cheer-hand--r">
            <Limb d="M 156 120 L 176 96" />
            <Hand cx={178} cy={94} />
          </g>
        </>
      )
      extras = (
        <g stroke={OCHRE} strokeWidth={2.2} strokeLinecap="round" opacity={0.75}>
          <path d="M 14 78 L 8 72" />
          <path d="M 186 78 L 192 72" />
          <path d="M 100 26 L 100 18" />
        </g>
      )
      break
    case 'idea':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <g className="mascot-idea-hand">
            <Limb d="M 156 120 L 176 90" />
            <Hand cx={177} cy={88} />
          </g>
        </>
      )
      props = (
        <g className="mascot-idea-card">
          <g transform="rotate(8 170 55)">
            <rect x={151} y={38} width={38} height={32} rx={8} fill={PAPER} stroke={INK} strokeWidth={SW} />
            <path d="M 159 52 L 166 43 L 172 51 L 181 42" fill="none" stroke={MOSS} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      )
      extras = (
        <g stroke={OCHRE} strokeWidth={2.2} strokeLinecap="round" opacity={0.75}>
          <path d="M 192 30 L 198 24" />
          <path d="M 180 24 L 181 17" />
          <path d="M 192 46 L 199 45" />
          <path d="M 52 98 L 46 92" />
        </g>
      )
      break
    case 'scan':
      arms = (
        <>
          <Limb d="M 44 126 L 62 148" />
          <Limb d="M 156 126 L 138 148" />
        </>
      )
      props = (
        <g>
          <rect x={54} y={122} width={92} height={58} rx={8} fill={PAPER} stroke={INK} strokeWidth={SW} />
          <g className="mascot-scan-frame">
            <path
              d="M 63 136 V 130 H 71 M 137 136 V 130 H 129 M 63 168 V 174 H 71 M 137 168 V 174 H 129"
              fill="none"
              stroke={MOSS}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M 80 145 H 120 M 80 155 H 112 M 80 165 H 98" stroke={INK} strokeWidth={2} opacity={0.26} strokeLinecap="round" />
            <circle cx={100} cy={151} r={18} fill="none" stroke={OCHRE} strokeWidth={2.2} strokeDasharray="4 4" opacity={0.75} />
          </g>
          <Hand cx={62} cy={150} />
          <Hand cx={138} cy={150} />
        </g>
      )
      break
    case 'point':
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <g className="mascot-point-hand">
            <Limb d="M 156 122 L 184 126" />
            <Hand cx={186} cy={126} />
            <path d="M 190 126 L 199 126" stroke={INK} strokeWidth={4} strokeLinecap="round" />
          </g>
        </>
      )
      extras = (
        <g stroke={MOSS} strokeWidth={2.4} strokeLinecap="round" opacity={0.6}>
          <path d="M 188 108 L 195 104" />
          <path d="M 194 119 L 202 119" />
          <path d="M 188 141 L 195 145" />
        </g>
      )
      break
    case 'star':
      arms = (
        <>
          <Limb d="M 44 126 L 68 146" />
          <Limb d="M 156 126 L 132 146" />
        </>
      )
      props = (
        <g>
          <path
            d="M 100 126 L 106 141 L 122 143 L 110 154 L 113 170 L 100 162 L 87 170 L 90 154 L 78 143 L 94 141 Z"
            fill={FOLD}
            stroke={INK}
            strokeWidth={SW}
            strokeLinejoin="round"
          />
          <path
            d="M 100 140 L 103 147 L 111 148 L 105 153 L 107 161 L 100 157 L 93 161 L 95 153 L 89 148 L 97 147 Z"
            fill={OCHRE}
            opacity={0.78}
          />
          <Hand cx={70} cy={148} />
          <Hand cx={130} cy={148} />
        </g>
      )
      extras = (
        <g stroke={MOSS} strokeWidth={2} strokeLinecap="round" opacity={0.65}>
          <path d="M 74 122 L 69 117" />
          <path d="M 126 122 L 131 117" />
          <path d="M 100 108 L 100 101" />
        </g>
      )
      break
    default:
      arms = (
        <>
          <Limb d="M 44 122 L 30 138" />
          <Limb d="M 156 122 L 170 138" />
        </>
      )
  }

  const viewBox = peek ? '0 0 200 172' : '0 0 200 220'
  const center = POSE_CENTER[pose]

  return (
    <svg
      className={`mascot mascot--${pose} mascot--phase-${phase}${still ? ' mascot--still' : ''}${className ? ` ${className}` : ''}`}
      data-pose={pose}
      data-face={resolvedFace}
      viewBox={viewBox}
      width={size}
      height={peek ? Math.round((size * 172) / 200) : Math.round((size * 220) / 200)}
      role="img"
      aria-label={title}
      style={{ display: 'block', flex: 'none', maxWidth: '100%', height: 'auto', overflow: 'visible' }}
    >
      {sticker ? (
        <defs>
          <filter id={`sticker-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="4.2" result="dilated" />
            <feFlood floodColor={PAPER} result="cream" />
            <feComposite in="cream" in2="dilated" operator="in" result="outline" />
            <feMerge>
              <feMergeNode in="outline" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      ) : null}
      <g transform={`translate(${center.dx} ${peek ? 0 : center.dy})`}>
        <g className="mascot-actor">
          <g filter={sticker ? `url(#sticker-${uid})` : undefined}>
            <g transform={`translate(0 ${bodyShift}) rotate(${tilt} 100 120)`}>
              <Legs sit={pose === 'sit'} />
              <g className="mascot-arms">{arms}</g>
              <Body />
              <Satchel />
              <Face face={resolvedFace} blink={blink} />
              <Bow />
              {props ? <g className={`mascot-prop mascot-prop--${pose}`}>{props}</g> : null}
              {extras ? <g className={`mascot-extras mascot-extras--${pose}`}>{extras}</g> : null}
            </g>
          </g>
        </g>
      </g>
    </svg>
  )
}

/** 小据 + 一句话气泡：最常用的小据时刻 */
export function MascotNote({
  pose = 'stand',
  face,
  text,
  size = 96,
  align = 'left',
  sticker = true,
}: {
  pose?: MascotPose
  face?: MascotFace
  text: string
  size?: number
  align?: 'left' | 'right'
  sticker?: boolean
}) {
  const [poked, setPoked] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const poke = () => {
    setPoked(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setPoked(false), 760)
  }

  return (
    <div className={`mascot-slot${align === 'right' ? ' mascot-slot--right' : ''}`}>
      <button
        type="button"
        className={`mascot-poke${poked ? ' is-poked' : ''}`}
        style={{ width: size }}
        onClick={poke}
        aria-label="戳一戳小据"
        title="戳一戳小据"
      >
        <Mascot pose={pose} face={poked ? 'happy' : face} size={size} sticker={sticker} />
        {poked ? (
          <span className="mascot-poke__spark" aria-hidden="true">
            ✦
          </span>
        ) : null}
      </button>
      <div
        className={`bubble${align === 'right' ? ' bubble--right' : ''}${poked ? ' bubble--poked' : ''}`}
        style={{ marginBottom: Math.round(size * 0.055) }}
      >
        {text}
      </div>
    </div>
  )
}
