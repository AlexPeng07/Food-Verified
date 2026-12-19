import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Link, useLocation } from 'react-router-dom'
import { FeatureIcon, Icon, type FeatureIconName } from './Icons'
import { Mascot, type MascotPose } from './Mascot'
import { readKV, removeKV, uid, writeKV } from '../lib/store'
import { mascotReact, subscribeMascotReaction, type MascotReaction } from '../lib/mascotBus'
import { getTip, localTip, type TipPayload, type TipRole } from '../lib/tipService'
import {
  canAutoShowBubble,
  canGenerateAiTip,
  chooseBubbleSide,
  createPageTipSession,
  nextLocalVariant,
  recordAiTip,
  replayAiTip,
  type PageTipSession,
} from '../lib/mascotBubble'
import {
  CHAT_HISTORY_LIMIT,
  mergeVoiceTranscript,
  sanitizeChatMessages,
  streamMascot,
  stripChatCitations,
  type ChatHistoryItem,
  type ChatMessage,
  type ChatSource,
} from '../lib/chatService'
import '../styles/float-mascot.css'

const POSES: MascotPose[] = ['wave', 'card', 'write', 'magnifier', 'thumb', 'question', 'alert', 'think', 'sit', 'stand', 'tea', 'milk', 'ring', 'hang', 'sleep', 'search', 'cheer', 'star', 'idea', 'scan', 'point']
const CHAT_LIMIT = CHAT_HISTORY_LIMIT
const ORB_SIZE = 68
const ORB_MARGIN = 8
const ORB_DOCK_MARGIN = 14
const ORB_MAGNET_DIST = 28
const ORB_POS_KEY = 'mascot:pos'
const LIKED_KEY = 'mascot:liked'
const LIKED_LIMIT = 80
/** 主动建议气泡的节奏：停留展示 → 收起换一条 → 再次弹出 */
const BUBBLE_AUTO_OPEN_MS = 320
const BUBBLE_SHOW_MS = 9000
const BUBBLE_GAP_MS = 2600
const BUBBLE_SNOOZE_MS = 15000

/** 固定定位以不含滚动条的布局视口为参照，避免贴右边时被滚动条挤出屏幕 */
function viewportWidth(): number {
  if (typeof document !== 'undefined' && document.documentElement.clientWidth > 0) return document.documentElement.clientWidth
  return typeof window !== 'undefined' ? window.innerWidth : 375
}

function clampOrb(x: number, y: number): { x: number; y: number } {
  const vw = viewportWidth()
  const vh = typeof window !== 'undefined' ? window.innerHeight : 812
  return {
    x: Math.min(Math.max(ORB_MARGIN, Math.round(x)), Math.max(ORB_MARGIN, vw - ORB_SIZE - ORB_MARGIN)),
    y: Math.min(Math.max(ORB_MARGIN, Math.round(y)), Math.max(ORB_MARGIN, vh - ORB_SIZE - ORB_MARGIN)),
  }
}

/** 松手吸附到最近的左右屏幕边缘，让悬浮球始终贴边停靠 */
function snapOrbToEdge(x: number, y: number, vw = viewportWidth()): { x: number; y: number } {
  const clamped = clampOrb(x, y)
  const centerX = clamped.x + ORB_SIZE / 2
  const dockX = centerX < vw / 2 ? ORB_DOCK_MARGIN : vw - ORB_SIZE - ORB_DOCK_MARGIN
  return {
    x: Math.min(Math.max(ORB_MARGIN, dockX), Math.max(ORB_MARGIN, vw - ORB_SIZE - ORB_MARGIN)),
    y: clamped.y,
  }
}

/** 拖动过程中靠近左右边缘时提前磁吸，松手后必定停在边缘 */
function magnetOrb(x: number, y: number): { x: number; y: number } {
  const clamped = clampOrb(x, y)
  const vw = viewportWidth()
  if (clamped.x <= ORB_MAGNET_DIST) return { ...clamped, x: ORB_DOCK_MARGIN }
  if (clamped.x + ORB_SIZE >= vw - ORB_MAGNET_DIST) return { ...clamped, x: vw - ORB_SIZE - ORB_DOCK_MARGIN }
  return clamped
}

function loadOrbPos(): { x: number; y: number } | null {
  const raw = readKV<unknown>(ORB_POS_KEY, null)
  if (!raw || typeof raw !== 'object') return null
  const p = raw as { x?: unknown; y?: unknown }
  if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
  return snapOrbToEdge(p.x, p.y)
}

function hasBodyProfile(): boolean {
  const profile = readKV<{ members?: { heightCm?: number | null; weightKg?: number | null }[] }>('profile', { members: [] })
  const members = Array.isArray(profile.members) ? profile.members : []
  return members.some((m) => m.heightCm !== null && m.heightCm !== undefined && m.weightKg !== null && m.weightKg !== undefined)
}

function contextSummaryFor(role: TipRole): string {
  if (role === 'merchant') {
    const biz = readKV<unknown>('merchant:business', null)
    const products = readKV<unknown[]>('merchant:products', [])
    const list = Array.isArray(products) ? products : []
    return `${biz ? '已选业态' : '未选业态'} · 产品 ${list.length} 件`
  }
  const body = hasBodyProfile()
  const diary = readKV<{ meals?: { items?: unknown[] }[] }>(`diary:${todayKey()}`, { meals: [] })
  const meals = Array.isArray(diary?.meals) ? diary.meals : []
  const items = meals.reduce<number>((sum, m) => sum + (m && Array.isArray(m.items) ? m.items.length : 0), 0)
  if (body && items > 0) return `已结合：身高体重与今日 ${items} 条饮食记录`
  if (body) return '已结合：身高体重（今日暂无饮食记录）'
  if (items > 0) return `已结合：今日 ${items} 条饮食记录（身高体重未填）`
  return '通用模式：未填身体数据也可直接提问，填了之后回答更贴合'
}

function contextLinkFor(role: TipRole): string {
  if (role === 'merchant') return readKV<unknown>('merchant:business', null) ? '/merchant' : '/merchant/onboard'
  const body = hasBodyProfile()
  const diary = readKV<{ meals?: { items?: unknown[] }[] }>(`diary:${todayKey()}`, { meals: [] })
  const meals = Array.isArray(diary?.meals) ? diary.meals : []
  const items = meals.reduce<number>((sum, m) => sum + (m && Array.isArray(m.items) ? m.items.length : 0), 0)
  if (body && items > 0) return '/analysis'
  if (body) return '/diary'
  return '/profile'
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean
  [index: number]: { transcript?: string } | undefined
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives?: number
  onresult: (e: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void
  onerror: (e: { error?: string }) => void
  onend: () => void
  start: () => void
  stop: () => void
  abort?: () => void
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

async function ensureMicPermission(): Promise<string | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((t) => t.stop())
    return null
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') return '麦克风权限未开启：请在浏览器地址栏允许麦克风后重试。'
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '没有检测到可用的麦克风设备。'
    if (name === 'NotReadableError') return '麦克风被其他程序占用，请关闭后重试。'
    return '无法访问麦克风，请检查系统权限设置。'
  }
}

function voiceErrorMessage(code?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '麦克风权限未开启：请在浏览器地址栏允许麦克风后重试。'
    case 'no-speech':
      return '没有听清，请靠近麦克风再试一次。'
    case 'audio-capture':
      return '没有检测到可用的麦克风设备。'
    case 'network':
      return '浏览器语音服务暂时连不上，可改用系统输入法的语音输入，或稍后重试。'
    case 'language-not-supported':
      return '当前浏览器不支持中文语音识别。'
    default:
      return '语音输入中断了，请再试一次。'
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 尝试降级复制 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

/** 轻量进出场挂载：关闭时保留 DOM 播放退场动画，结束后再卸载 */
function useAnimatedPresence(visible: boolean, ms = 200): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(visible)
  useEffect(() => {
    if (visible) {
      setMounted(true)
      return
    }
    if (!mounted) return
    const timer = window.setTimeout(() => setMounted(false), ms)
    return () => window.clearTimeout(timer)
  }, [visible, mounted, ms])
  return { mounted: visible || mounted, closing: mounted && !visible }
}

function todayKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 轻量读取本机状态（直接读 localStorage，避免把种子与规则引擎打进首屏包） */
function factsFor(role: TipRole): string {
  if (role === 'merchant') {
    const biz = readKV<unknown>('merchant:business', null)
    const products = readKV<{ public?: unknown }[]>('merchant:products', [])
    return [biz ? '已选业态' : '未选业态', `产品 ${products.length} 件`, `已公示 ${products.filter((p) => p.public).length} 件`].join('；')
  }
  const profile = readKV<{ members?: { heightCm?: number | null; weightKg?: number | null }[] }>('profile', { members: [] })
  const members = Array.isArray(profile.members) ? profile.members : []
  const hasHealth = members.some((m) => m.heightCm !== null && m.heightCm !== undefined && m.weightKg !== null && m.weightKg !== undefined)
  const history = readKV<unknown[]>('history', [])
  const diary = readKV<{ meals?: { items?: { kcal?: number }[] }[] }>(`diary:${todayKey()}`, { meals: [] })
  const meals = Array.isArray(diary?.meals) ? diary.meals : []
  const items = meals.flatMap((m) => (m && Array.isArray(m.items) ? m.items : []))
  const kcal = Math.round(items.reduce((sum, it) => sum + (typeof it?.kcal === 'number' && Number.isFinite(it.kcal) ? it.kcal : 0), 0))
  const diaryFact = items.length ? `今日已记 ${items.length} 条、约 ${kcal} kcal` : '今日无饮食记录'
  return [
    hasHealth ? '已填身高体重' : '未填身高体重',
    history.length ? `核验记录 ${history.length} 条` : '无核验记录',
    diaryFact,
  ].join('；')
}

/** 根据当前页面生成适合发送给服务端的路径（保留食物库 tab 查询） */
function tipPathOf(pathname: string, search: string): string {
  if (pathname === '/foods') {
    if (search.includes('tab=gi')) return '/foods?tab=gi'
    if (search.includes('tab=purine')) return '/foods?tab=purine'
  }
  return pathname
}

function loadMessages(role: TipRole): ChatMessage[] {
  return sanitizeChatMessages(readKV<unknown>(`mascot:chat:${role}`, []), CHAT_LIMIT)
}

function startersFor(role: TipRole, path: string, bodyReady: boolean): string[] {
  if (role === 'merchant') {
    if (path.startsWith('/merchant/check/claim') || path.startsWith('/merchant/label-studio')) {
      return ['0 蔗糖需要满足什么条件？', '替代表述怎么选？', '配料表致敏怎么核对？', '“不添加”在新标里有什么限制？', '声称与营养表不一致怎么改？']
    }
    if (path.startsWith('/merchant/public') || path.startsWith('/merchant/qr-kit')) {
      return ['公示码怎么生成？', '二维码里的结论怎么判？', '声称自查要看什么？', '改版后旧二维码还能用吗？', '公示页会展示哪些内容？']
    }
    if (path.startsWith('/merchant/check/nutrition') || path.startsWith('/merchant/nutrition-label')) {
      return ['NRV% 怎么计算？', '能量 kJ 和 kcal 怎么换算？', '营养标签强制标示项有哪些？', '糖和反式脂肪要标 NRV% 吗？', '每份和每 100g 怎么换算？']
    }
    return ['0 蔗糖能说成无糖吗？', '标签强制标示项有哪些？', '三项自查先看哪一项？', '消费者反馈在哪里查看？', '公示码改版后怎么重新生成？']
  }
  // 未填身体数据时也能直接使用：常用问题以食物数据、标签条款与通用搭配为主
  if (!bodyReady) {
    if (path === '/profile') return ['身高体重怎么填？', '基础代谢怎么算？', '下一餐怎么搭配？', 'BMI 参考区间怎么看？', '每天蛋白质参考是多少？']
    if (path === '/foods') return ['番茄的嘌呤和 GI 是多少？', '米饭的 GI 是多少？', '土豆和米饭哪个碳水高？', '苹果的热量是多少？', '鸡蛋的蛋白质含量高吗？']
    if (path.startsWith('/products') || path.startsWith('/scan') || path === '/history') {
      return ['无糖需要满足什么条件？', '0 蔗糖和无糖的区别？', '拍照核验怎么用？', '配料表前三位怎么看？', '钠含量看哪一行？']
    }
    if (path === '/claims' || path === '/standards' || path === '/myths') {
      return ['0 蔗糖能说成无糖吗？', '无糖和低糖有什么区别？', '非油炸怎么判定？', '低钠的阈值是多少？', '“高蛋白”要看哪个数？']
    }
    if (path.startsWith('/tools')) return ['能量 kJ 和 kcal 怎么换算？', '过敏原速查怎么用？', 'NRV% 怎么计算？', '保质期到期日怎么算？', '每份怎么折算每 100g？']
    return ['今天下一餐怎么搭配？', '番茄的嘌呤和 GI 是多少？', '0 蔗糖能说成无糖吗？', '配料表里的食品添加剂怎么读？', '无糖饮料为什么还是甜的？']
  }
  if (path === '/analysis' || path === '/diary' || path === '/intake' || path === '/home') {
    return ['今天下一餐怎么搭配？', '帮我看看今天的缺口', '番茄的嘌呤和 GI 是多少？', '今天的蛋白质够了吗？', '钠吃多了怎么调整？']
  }
  if (path === '/foods') return ['番茄的嘌呤和 GI 是多少？', '米饭的 GI 是多少？', '土豆和米饭哪个碳水高？', '苹果的热量是多少？', '鸡蛋的蛋白质含量高吗？']
  if (path.startsWith('/products') || path.startsWith('/scan') || path === '/history') {
    return ['无糖需要满足什么条件？', '0 蔗糖和无糖的区别？', '同品类怎么对比？', '配料表前三位怎么看？', '能不能把配料读给我听？']
  }
  if (path === '/claims' || path === '/standards' || path === '/myths') {
    return ['0 蔗糖能说成无糖吗？', '无糖和低糖有什么区别？', '非油炸怎么判定？', '低钠的阈值是多少？', '反式脂肪 0 就是完全没有吗？']
  }
  if (path === '/profile') return ['我的参考区间是多少？', '每日能量参考怎么算？', '下一餐怎么搭配？', '每天蛋白质参考是多少？', '膳食纤维要吃多少？']
  if (path.startsWith('/tools')) return ['能量 kJ 和 kcal 怎么换算？', '过敏原速查怎么用？', 'NRV% 怎么计算？', '保质期到期日怎么算？', '每份怎么折算每 100g？']
  return ['番茄的嘌呤和 GI 是多少？', '0 蔗糖能说成无糖吗？', '今天下一餐怎么搭配？', '配料表里的食品添加剂怎么读？', '无糖饮料为什么还是甜的？']
}

const stripCitations = stripChatCitations

/**
 * 小据 AI 助手（右下角圆形悬浮球）：
 * - 圆形悬浮球始终可见，自动弹出当前页面的小据建议（本地即时 + /api/tip 实时建议）；
 * - 点击悬浮球展开对话面板：主动建议条、多轮自由对话、数据问答（食物成分/GI/嘌呤/知识库）、
 *   结合本机汇总数据的饮食建议、来源条目与追问建议；
 * - 对话历史保存在本机（最多 20 条），支持新对话、Esc/点击遮罩关闭；未配置或失败时回落本机回答。
 */
export function FloatingMascot({ role }: { role: TipRole }) {
  const { pathname, search } = useLocation()
  const tipPath = useMemo(() => tipPathOf(pathname, search), [pathname, search])
  const [tip, setTip] = useState<TipPayload | null>(null)
  const [reaction, setReaction] = useState<MascotReaction | null>(null)
  const reactionTimerRef = useRef<number | null>(null)
  const [bubbleOpen, setBubbleOpen] = useState(false)
  const [bubbleHovered, setBubbleHovered] = useState(false)
  const [tipLoading, setTipLoading] = useState(false)
  const [tipSeq, setTipSeq] = useState(1)
  const [likedKeys, setLikedKeys] = useState<string[]>(() => {
    const raw = readKV<unknown>(LIKED_KEY, [])
    if (!Array.isArray(raw)) return []
    return raw.filter((v): v is string => typeof v === 'string').slice(-LIKED_LIMIT)
  })
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  const [gapUntil, setGapUntil] = useState(0)
  const [snoozeUntil, setSnoozeUntil] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const panelPresence = useAnimatedPresence(panelOpen, 220)
  const menuPresence = useAnimatedPresence(menuOpen, 180)
  const bubblePresence = useAnimatedPresence(bubbleOpen && !panelOpen && !menuOpen, 180)
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages(role))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => loadOrbPos())
  const [dragging, setDragging] = useState(false)
  const [snapping, setSnapping] = useState(false)
  const snapTimerRef = useRef<number | null>(null)
  const [vp, setVp] = useState(() => ({
    w: viewportWidth(),
    h: typeof window !== 'undefined' ? window.innerHeight : 812,
  }))
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceOk, setVoiceOk] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [tipCollapsed, setTipCollapsed] = useState(false)
  const [openSource, setOpenSource] = useState<string | null>(null)
  const [showJump, setShowJump] = useState(false)
  const seqRef = useRef(0)
  const panelOpenRef = useRef(false)
  const busyRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const stickRef = useRef(true)
  const forceScrollRef = useRef(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const voiceBaseRef = useRef('')
  const voiceStartingRef = useRef(false)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const movedRef = useRef(false)
  const dragEndAtRef = useRef(0)
  const sessionRef = useRef<PageTipSession | null>(null)
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

  /** 本地建议轮换：不消耗 token、不限条数，按本地建议池一直循环 */
  const advanceLocalTip = () => {
    const session = sessionRef.current
    if (!session) return null
    const variant = nextLocalVariant(session)
    const next = localTip(role, tipPath, factsFor(role), variant)
    setTip(next)
    setTipSeq((n) => n + 1)
    return next
  }

  useEffect(() => {
    panelOpenRef.current = panelOpen
  }, [panelOpen])

  useEffect(() => {
    setVoiceOk(getSpeechRecognitionCtor() !== null)
  }, [])

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    if (panelOpen) return
    recRef.current?.stop()
    recRef.current = null
    setListening(false)
    setVoiceError('')
    if (canSpeak) window.speechSynthesis.cancel()
    setSpeakingId(null)
  }, [panelOpen, canSpeak])

  useEffect(() => {
    return () => {
      recRef.current?.stop()
      abortRef.current?.abort()
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current)
    }
  }, [])

  useEffect(() => {
    return subscribeMascotReaction((item) => {
      setReaction(item)
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
      reactionTimerRef.current = window.setTimeout(() => {
        setReaction(null)
        reactionTimerRef.current = null
      }, 2800)
    })
  }, [])

  useEffect(() => {
    const syncViewport = () => {
      const nextVp = { w: viewportWidth(), h: window.innerHeight }
      setVp((prev) => (prev.w === nextVp.w && prev.h === nextVp.h ? prev : nextVp))
      setPos((prev) => {
        if (!prev) return prev
        const next = snapOrbToEdge(prev.x, prev.y, nextVp.w)
        if (next.x !== prev.x || next.y !== prev.y) writeKV(ORB_POS_KEY, next)
        return next
      })
    }
    window.addEventListener('resize', syncViewport)
    // 滚动条出现/消失不会触发 resize，用 ResizeObserver 同步布局视口宽度，避免气泡或悬浮球溢出
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncViewport)
      ro.observe(document.documentElement)
    }
    syncViewport()
    return () => {
      window.removeEventListener('resize', syncViewport)
      ro?.disconnect()
    }
  }, [])

  useEffect(() => {
    const seq = ++seqRef.current
    const facts = factsFor(role)
    const local = localTip(role, tipPath, facts, 0)
    const session = createPageTipSession(`${role}|${tipPath}`)
    sessionRef.current = session
    setTip(local)
    setTipSeq((n) => n + 1)
    setDismissed(false)
    setMenuOpen(false)
    setTipLoading(true)
    setBubbleOpen(false)
    setBubbleHovered(false)
    setGapUntil(0)
    setSnoozeUntil(0)
    getTip({ role, path: tipPath, facts }).then((res) => {
      if (seq !== seqRef.current || sessionRef.current !== session) return
      // 首屏实时 AI 建议会消耗 token，计入本页 AI 建议额度
      if (res.source === 'ai') {
        recordAiTip(session, res)
        // 本地轮换还没开始时，用页面实时建议替换首屏展示
        if (session.localVariant === 0) {
          setTip(res)
          setTipSeq((n) => n + 1)
        }
      }
      setTipLoading(false)
    })
    return () => {
      seqRef.current += 1
    }
  }, [role, tipPath])

  // 主动弹出：只要不是明显手机竖屏且放得下，就自动展开；横竖屏切换、窗口缩放或切回标签页也会立即响应
  useEffect(() => {
    if (panelOpen || menuOpen || dragging || !pageVisible) return
    if (!canAutoShowBubble(vp)) {
      setBubbleOpen(false)
      setGapUntil(0)
      return
    }
    if (reaction || bubbleOpen) return
    if (snoozeUntil > 0 || gapUntil > 0) {
      const wait = Math.max(snoozeUntil - Date.now(), gapUntil - Date.now(), 0)
      const timer = window.setTimeout(() => {
        if (panelOpenRef.current) return
        advanceLocalTip()
        setSnoozeUntil(0)
        setGapUntil(0)
        setTipLoading(false)
        setBubbleOpen(true)
        setDismissed(false)
      }, wait)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      if (panelOpenRef.current) return
      if (!canAutoShowBubble({ w: viewportWidth(), h: window.innerHeight })) return
      setBubbleOpen(true)
      setDismissed(false)
    }, BUBBLE_AUTO_OPEN_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, panelOpen, menuOpen, dragging, reaction, bubbleOpen, snoozeUntil, gapUntil, tipPath, pageVisible])

  // 自动轮换：展示一段时间后收起，间隔片刻换下一条并再次弹出；悬停、聚焦或页面不可见时暂停
  useEffect(() => {
    if (!bubbleOpen || panelOpen || menuOpen || dragging || !pageVisible) return
    if (!canAutoShowBubble(vp)) return
    if (reaction || bubbleHovered) return
    const timer = window.setTimeout(() => {
      setBubbleOpen(false)
      setGapUntil(Date.now() + BUBBLE_GAP_MS)
    }, BUBBLE_SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [bubbleOpen, panelOpen, menuOpen, dragging, reaction, bubbleHovered, vp, tipPath, tipSeq, pageVisible])

  const chatKey = `mascot:chat:${role}`
  useEffect(() => {
    // 流式输出过程中不频繁写 localStorage，结束后一次性保存
    if (messages.some((m) => m.streaming)) return
    if (messages.length) writeKV(chatKey, messages.slice(-CHAT_LIMIT))
    else removeKV(chatKey)
  }, [messages, chatKey])

  useEffect(() => {
    if (!panelOpen && !menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPanelOpen(false)
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panelOpen, menuOpen])

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = listRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
    stickRef.current = true
    setShowJump(false)
  }

  const onMessagesScroll = () => {
    const el = listRef.current
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 72
    stickRef.current = nearBottom
    setShowJump(!nearBottom)
  }

  // 仅在用户停在底部附近时跟随新内容；向上翻阅历史时不被流式输出强行拉回
  useEffect(() => {
    if (!panelOpen) return
    if (forceScrollRef.current) {
      forceScrollRef.current = false
      scrollToBottom()
      return
    }
    if (stickRef.current) scrollToBottom()
  }, [panelOpen, messages, busy])

  // 桌面端打开面板后聚焦输入框；移动端不自动弹键盘
  useEffect(() => {
    if (!panelOpen || vp.w < 768) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 180)
    return () => window.clearTimeout(timer)
  }, [panelOpen, vp.w])

  // 多行输入框随内容自适应高度
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(96, Math.max(24, el.scrollHeight))}px`
  }, [input, panelOpen])

  const refreshTip = async () => {
    const session = sessionRef.current
    if (!session) return
    const reveal = () => {
      if (!panelOpenRef.current) {
        setBubbleOpen(true)
        setDismissed(false)
        setSnoozeUntil(0)
        setGapUntil(0)
      }
    }
    // 本页 AI 建议额度还没用完：先立即轮换本地建议，再请求 AI 实时建议（消耗 token）
    if (canGenerateAiTip(session)) {
      const localNext = advanceLocalTip()
      setTipLoading(true)
      const seq = ++seqRef.current
      const facts = factsFor(role)
      const res = await getTip({ role, path: tipPath, facts, refresh: true })
      if (seq !== seqRef.current || sessionRef.current !== session) return
      if (res.source === 'ai') {
        recordAiTip(session, res)
        if (res.text !== localNext?.text) {
          setTip(res)
          setTipSeq((n) => n + 1)
        }
      }
      // 限流、未配置或服务端回落时保留刚轮换出的本地建议，保证每次点击都有新内容
      setTipLoading(false)
      reveal()
      return
    }
    // 本页 AI 建议已满九条：不再消耗 token，循环展示此前生成的 AI 建议
    const fallback = localTip(role, tipPath, factsFor(role), session.localVariant)
    const replay = replayAiTip(session, fallback)
    setTip(replay)
    setTipSeq((n) => n + 1)
    setTipLoading(false)
    reveal()
  }

  const likeKey = tip ? `${role}|${tipPath}|${tip.text}` : ''
  const isLiked = likeKey !== '' && likedKeys.includes(likeKey)
  const toggleLiked = () => {
    if (!tip) return
    const key = `${role}|${tipPath}|${tip.text}`
    const already = likedKeys.includes(key)
    const next = already ? likedKeys.filter((k) => k !== key) : [...likedKeys, key].slice(-LIKED_LIMIT)
    setLikedKeys(next)
    writeKV(LIKED_KEY, next)
    if (already) {
      mascotReact({ pose: 'think', face: 'think', message: '已取消标记，小据继续换些合适的建议。', tone: 'note' })
    } else {
      mascotReact({ pose: 'thumb', face: 'happy', message: '收到，这条建议有用，我记下啦！', tone: 'success' })
    }
  }

  const openPanel = () => {
    setMenuOpen(false)
    setPanelOpen(true)
    setBubbleOpen(false)
    setDismissed(true)
    stickRef.current = true
    forceScrollRef.current = true
    setShowJump(false)
  }

  const closePanel = () => {
    setPanelOpen(false)
    setDismissed(true)
  }

  const onOrbPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    }
    movedRef.current = false
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const onOrbPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!movedRef.current && Math.hypot(dx, dy) < 6) return
    if (!movedRef.current) {
      movedRef.current = true
      setDragging(true)
      setBubbleOpen(false)
      setMenuOpen(false)
    }
    setPos(magnetOrb(d.originX + dx, d.originY + dy))
  }

  const onOrbPointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    if (movedRef.current) {
      const next = snapOrbToEdge(d.originX + (e.clientX - d.startX), d.originY + (e.clientY - d.startY))
      setPos(next)
      writeKV(ORB_POS_KEY, next)
      setDragging(false)
      setSnapping(true)
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current)
      snapTimerRef.current = window.setTimeout(() => {
        setSnapping(false)
        snapTimerRef.current = null
      }, 320)
      dragEndAtRef.current = Date.now()
    }
  }

  const onOrbPointerCancel = () => {
    dragRef.current = null
    movedRef.current = false
    setDragging(false)
  }

  const onOrbClick = () => {
    // 拖动结束后的 click 不触发菜单
    if (Date.now() - dragEndAtRef.current < 350) return
    setMenuOpen((prev) => {
      const next = !prev
      if (next) setBubbleOpen(false)
      return next
    })
  }

  const clearChat = () => {
    recRef.current?.stop()
    recRef.current = null
    setListening(false)
    setVoiceError('')
    if (canSpeak) window.speechSynthesis.cancel()
    setSpeakingId(null)
    setMessages([])
    setInput('')
    setOpenSource(null)
    setCopiedId(null)
    setShowJump(false)
    stickRef.current = true
    removeKV(chatKey)
    if (vp.w >= 768) window.setTimeout(() => inputRef.current?.focus(), 50)
  }

  const runSend = async (text: string, base: ChatMessage[]) => {
    const userMsg: ChatMessage = { id: uid(), role: 'user', text, at: Date.now() }
    const assistantId = uid()
    const placeholder: ChatMessage = { id: assistantId, role: 'assistant', text: '', at: Date.now(), source: 'ai', streaming: true }
    const history: ChatHistoryItem[] = base
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.text }))
      .filter((m) => m.content.trim())
    busyRef.current = true
    setMessages([...base, userMsg, placeholder].slice(-CHAT_LIMIT))
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      let context: unknown = null
      try {
        const mod = await import('../lib/mascotContext')
        context = mod.buildMascotContext()
      } catch {
        context = null
      }
      const res = await streamMascot(text, { history, context, page: tipPath, role, signal: ctrl.signal }, (full) => {
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, streaming: true, text: full } : m)))
      })
      if (res.ok) {
        const d = res.data
        setMessages((prev) =>
          prev
            .map((m) => {
              if (m.id !== assistantId) return m
              const done: ChatMessage = {
                id: assistantId,
                role: 'assistant',
                text: d.reply,
                at: Date.now(),
                source: d.source,
                used: d.used,
                sources: d.sources,
                suggestions: d.suggestions,
                actions: d.actions,
                streaming: false,
              }
              return done
            })
            .slice(-CHAT_LIMIT),
        )
      } else if (res.reason === 'aborted') {
        setMessages((prev) =>
          prev
            .map((m) => {
              if (m.id !== assistantId) return m
              const partial = stripCitations(m.text)
              const stopped: ChatMessage = {
                ...m,
                text: partial ? `${partial}\n\n（已停止生成）` : '已停止生成。',
                source: 'local',
                streaming: false,
              }
              return stopped
            })
            .slice(-CHAT_LIMIT),
        )
      } else {
        const failText =
          res.reason === 'timeout'
            ? '这次回复慢了一点，可以再问一次，或先从下面入口继续。'
            : '网络开小差了，可以再问一次，或先点下面的入口。'
        setMessages((prev) =>
          prev
            .map((m) => {
              if (m.id !== assistantId) return m
              const partial = stripCitations(m.text)
              const fallbackMsg: ChatMessage = {
                id: assistantId,
                role: 'assistant',
                text: partial ? `${partial}\n\n${failText}` : failText,
                at: Date.now(),
                source: 'local',
                suggestions: ['番茄的嘌呤和 GI 是多少？', '无糖需要满足什么条件？', '配料表前三位怎么看？', '低钠的阈值是多少？', '今天下一餐怎么搭配？'],
                actions:
                  role === 'merchant'
                    ? [
                        { label: '去工作台', to: '/merchant' },
                        { label: '看声称词典', to: '/claims' },
                      ]
                    : [
                        { label: '去食物库', to: '/foods' },
                        { label: '看今日分析', to: '/analysis' },
                      ],
                streaming: false,
              }
              return fallbackMsg
            })
            .slice(-CHAT_LIMIT),
        )
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null
      busyRef.current = false
      setBusy(false)
    }
  }

  const send = async (raw: string) => {
    const text = raw.trim().slice(0, 500)
    if (!text || busyRef.current) return
    setInput('')
    setOpenSource(null)
    stickRef.current = true
    forceScrollRef.current = true
    setShowJump(false)
    await runSend(text, messages)
  }

  const regenerate = async (index: number) => {
    if (busyRef.current) return
    let prev = -1
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') {
        prev = i
        break
      }
    }
    if (prev < 0) return
    const text = messages[prev].text.slice(0, 500)
    const base = messages.slice(0, prev)
    stickRef.current = true
    forceScrollRef.current = true
    setShowJump(false)
    setMessages(base)
    await runSend(text, base)
  }

  const stopGeneration = () => {
    abortRef.current?.abort()
  }

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    // 中文输入法选词时的回车不发送
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    if (!busyRef.current) void send(input)
  }

  const copyReply = async (m: ChatMessage) => {
    const ok = await copyToClipboard(stripCitations(m.text))
    if (!ok) return
    setCopiedId(m.id)
    window.setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1600)
  }

  const speak = (m: ChatMessage) => {
    if (!canSpeak) return
    if (speakingId === m.id) {
      window.speechSynthesis.cancel()
      setSpeakingId(null)
      return
    }
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(stripCitations(m.text))
    u.lang = 'zh-CN'
    u.onend = () => setSpeakingId((cur) => (cur === m.id ? null : cur))
    u.onerror = () => setSpeakingId((cur) => (cur === m.id ? null : cur))
    setSpeakingId(m.id)
    window.speechSynthesis.speak(u)
  }

  const toggleVoice = async () => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setVoiceError('当前浏览器不支持语音识别，请改用系统输入法的语音输入。')
      return
    }
    if (listening) {
      recRef.current?.stop()
      recRef.current = null
      setListening(false)
      return
    }
    if (!window.isSecureContext) {
      setVoiceError('语音输入需要通过 HTTPS 访问本站。')
      return
    }
    if (voiceStartingRef.current) return
    voiceStartingRef.current = true
    setVoiceError('')
    try {
      // 先显式申请麦克风权限，避免部分浏览器在 SpeechRecognition 内静默失败
      const denied = await ensureMicPermission()
      if (denied) {
        setVoiceError(denied)
        return
      }
      voiceBaseRef.current = (inputRef.current?.value ?? input).trim()
      try {
        const rec = new Ctor()
        rec.lang = 'zh-CN'
        rec.interimResults = true
        rec.continuous = true
        rec.maxAlternatives = 1
        rec.onresult = (e) => {
          let finalText = ''
          let interimText = ''
          for (let i = 0; i < e.results.length; i += 1) {
            const r = e.results[i]
            const transcript = r?.[0]?.transcript
            if (typeof transcript !== 'string' || !transcript) continue
            if (r.isFinal) finalText += transcript
            else interimText += transcript
          }
          setInput(mergeVoiceTranscript(voiceBaseRef.current, `${finalText}${interimText}`))
        }
        rec.onerror = (e) => {
          setListening(false)
          recRef.current = null
          setVoiceError(voiceErrorMessage(e?.error))
        }
        rec.onend = () => {
          setListening(false)
          recRef.current = null
        }
        recRef.current = rec
        rec.start()
        setListening(true)
      } catch {
        setListening(false)
        recRef.current = null
        setVoiceError('语音输入启动失败，请检查麦克风权限后重试。')
      }
    } finally {
      voiceStartingRef.current = false
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  if (!tip) return null
  const pose: MascotPose = POSES.includes(tip.pose as MascotPose) ? (tip.pose as MascotPose) : 'wave'
  const displayPose: MascotPose = reaction?.pose ?? pose
  const starters = startersFor(role, tipPath, hasBodyProfile())
  const ctxText = contextSummaryFor(role)
  const ctxTo = contextLinkFor(role)
  const orbPos = pos
  const bubbleBelow = orbPos !== null && chooseBubbleSide(orbPos.y, ORB_SIZE, vp.h) === 'below'
  const desktop = vp.w >= 768
  const compactBubble = desktop ? vp.h <= 600 : vp.h <= 520
  const bubbleW = desktop
    ? compactBubble
      ? Math.min(288, Math.max(180, vp.w - 26))
      : Math.min(320, Math.max(180, vp.w - 40))
    : compactBubble
      ? Math.min(288, Math.max(160, vp.w - 26))
      : Math.min(236, Math.max(160, vp.w - 28))
  const dockedSide = orbPos ? (orbPos.x <= ORB_DOCK_MARGIN + 2 ? 'left' : 'right') : 'right'
  const bubbleLeftVp = orbPos
    ? Math.min(Math.max(8, orbPos.x + ORB_SIZE / 2 - bubbleW / 2), Math.max(8, vp.w - bubbleW - 8))
    : 0
  const bubbleStyle: CSSProperties | undefined = orbPos
    ? { left: `${Math.round(bubbleLeftVp - orbPos.x)}px`, right: 'auto' }
    : undefined
  const tailStyle: CSSProperties | undefined = orbPos
    ? { left: `${Math.round(orbPos.x + ORB_SIZE / 2 - bubbleLeftVp - 8)}px`, right: 'auto' }
    : undefined
  const menuBelow = orbPos !== null && orbPos.y < 320
  const menuW = Math.min(240, Math.max(180, vp.w - 28))
  const menuLeftVp = orbPos
    ? Math.min(Math.max(8, orbPos.x + ORB_SIZE / 2 - menuW / 2), Math.max(8, vp.w - menuW - 8))
    : 0
  const menuStyle: CSSProperties | undefined = orbPos
    ? { left: `${Math.round(menuLeftVp - orbPos.x)}px`, right: 'auto' }
    : undefined
  const menuLinks: { to: string; icon: FeatureIconName; title: string; hint: string }[] =
    role === 'merchant'
      ? [
          { to: '/merchant', icon: 'shop', title: '工作台', hint: '产品与三项自查' },
          { to: '/merchant/check/claim', icon: 'checklist', title: '声称自查', hint: '四态结论与替代表述' },
          { to: '/merchant/label-studio', icon: 'pen', title: '文案工坊', hint: '改写留痕与替代表述' },
          { to: '/merchant/public', icon: 'qr', title: '公示页', hint: '生成公示与二维码' },
          { to: '/merchant/feedback', icon: 'chat', title: '消费者反馈', hint: '提问、纠错与评价' },
        ]
      : [
          { to: '/scan', icon: 'camera', title: '拍商品', hint: '上传包装自动识别' },
          { to: '/scan/barcode?mode=qr', icon: 'qr', title: '拍商家码', hint: '看商家公示与同源结论' },
          { to: '/foods', icon: 'apple', title: '食物库', hint: '成分、GI 与嘌呤' },
          { to: '/analysis', icon: 'chart', title: '今日分析', hint: '对照今天的记录' },
          { to: '/diary', icon: 'notepad', title: '饮食日记', hint: '今天吃了什么' },
          { to: '/lists', icon: 'list', title: '购物清单', hint: '要买的东西先记下' },
        ]

  return (
    <>
      {!panelOpen && menuPresence.mounted ? (
        <div className={`mascot-menu-scrim${menuPresence.closing ? ' is-closing' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
      ) : null}
      {panelPresence.mounted ? (
        <div
          className={`mascot-scrim${panelPresence.closing ? ' is-closing' : ''}`}
          onClick={panelPresence.closing ? undefined : closePanel}
          aria-hidden="true"
        />
      ) : null}
      {panelPresence.mounted ? (
        <section
          className={`mascot-panel mascot-panel--${role}${panelPresence.closing ? ' is-closing' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="小据 AI 助手"
          aria-hidden={panelPresence.closing ? true : undefined}
        >
          <header className="mascot-panel__head">
            <div className="mascot-panel__brand">
              <span className="mascot-panel__avatar" aria-hidden="true">
                <Mascot pose={reaction?.pose ?? (busy ? 'think' : 'wave')} face={reaction?.face} size={36} />
              </span>
              <div className="mascot-panel__title">
                <strong>小据 AI 助手</strong>
                <span>{role === 'merchant' ? '标签自查 · 声称条款 · 公示物料' : '食物数据 · 标签条款 · 今日记录'}</span>
              </div>
            </div>
            <div className="mascot-panel__tools">
              {messages.length ? (
                <button type="button" className="mascot-panel__new" onClick={clearChat} disabled={busy} title="开始新对话">
                  <Icon name="plus" size={14} />
                  新对话
                </button>
              ) : null}
              <button type="button" className="mascot-panel__close" onClick={closePanel} aria-label="收起小据助手">
                <Icon name="close" size={17} />
              </button>
            </div>
          </header>

          <div className={`mascot-panel__tip${tipCollapsed ? ' is-collapsed' : ''}`}>
            <div className="mascot-panel__tiphead">
              <span className="mascot-panel__tiplabel">小据建议</span>
              <div className="mascot-panel__tiptools">
                <button type="button" className="mascot-mini" onClick={() => void refreshTip()} disabled={tipLoading}>
                  <Icon name="refresh" size={12} />
                  {tipLoading ? '换一条…' : '换一条'}
                </button>
                <button
                  type="button"
                  className={`mascot-mini mascot-panel__tipfold${tipCollapsed ? '' : ' is-open'}`}
                  onClick={() => setTipCollapsed((v) => !v)}
                  aria-expanded={!tipCollapsed}
                  aria-label={tipCollapsed ? '展开小据建议' : '收起小据建议'}
                  title={tipCollapsed ? '展开建议' : '收起建议'}
                >
                  <Icon name="chevron-down" size={13} />
                </button>
              </div>
            </div>
            {!tipCollapsed ? (
              <>
                <p className="mascot-panel__tiptext">{tip.text}</p>
                <div className="mascot-panel__tipactions">
                  <Link className="mascot-panel__tipcta" to={tip.to} onClick={closePanel}>
                    {tip.cta}
                    <Icon name="arrow-right" size={13} />
                  </Link>
                </div>
              </>
            ) : null}
          </div>

          <Link className="mascot-panel__ctx" to={ctxTo} onClick={closePanel} title={ctxText}>
            <span className="mascot-panel__ctx-dot" aria-hidden="true" />
            <span className="mascot-panel__ctx-text">{ctxText}</span>
            <Icon name="chevron-right" size={13} />
          </Link>

          <div className="mascot-panel__chat">
            <div
              className="mascot-panel__messages"
              ref={listRef}
              aria-live={busy ? 'off' : 'polite'}
              aria-busy={busy}
              onScroll={onMessagesScroll}
            >
              {messages.length === 0 ? (
                <div className="mascot-welcome">
                  <div className="mascot-welcome__head">
                    <span className="mascot-welcome__avatar" aria-hidden="true">
                      <Mascot pose="wave" size={46} />
                    </span>
                    <div>
                      <strong>我是小据，想查点什么？</strong>
                      <p>可以查食物成分、GI 与嘌呤，读懂标签声称和标准条款，也能结合今天的记录聊聊搭配。</p>
                    </div>
                  </div>
                  <div className="mascot-welcome__caps">
                    <span className="mascot-cap">
                      <FeatureIcon name="apple" size={15} />
                      食物数据
                    </span>
                    <span className="mascot-cap">
                      <FeatureIcon name="tag" size={15} />
                      标签条款
                    </span>
                    <span className="mascot-cap">
                      <FeatureIcon name="chart" size={15} />
                      今日记录
                    </span>
                  </div>
                  <div className="mascot-welcome__starters">
                    <span className="mascot-welcome__label">试试这样问</span>
                    <div className="mascot-welcome__grid">
                      {starters.slice(0, 4).map((s) => (
                        <button key={s} type="button" className="mascot-prompt" disabled={busy} onClick={() => void send(s)}>
                          <span>{s}</span>
                          <Icon name="arrow-right" size={14} />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
              {messages.map((m, index) => {
                if (m.role === 'user') {
                  return (
                    <div key={m.id} className="mascot-msg mascot-msg--user">
                      <p>{m.text}</p>
                    </div>
                  )
                }
                const usedSources = (m.used ?? [])
                  .map((n) => m.sources?.[n - 1])
                  .filter((s): s is ChatSource => Boolean(s))
                const activeSource = usedSources.find((s, i) => openSource === `${m.id}-${s.id}-${i}`) ?? null
                const hasPrevUser = messages.slice(0, index).some((x) => x.role === 'user')
                const isStreaming = Boolean(m.streaming)
                return (
                  <div key={m.id} className="mascot-msg mascot-msg--assistant">
                    <span className="mascot-msg__avatar" aria-hidden="true">
                      <Mascot pose={isStreaming ? 'write' : 'think'} size={28} />
                    </span>
                    <div className="mascot-msg__body">
                      <span className="mascot-msg__who">
                        {isStreaming ? '小据 · 正在输出' : m.source === 'local' ? '小据 · 知识库回答' : '小据'}
                      </span>
                      <p className={!m.text && isStreaming ? 'mascot-typing' : ''}>
                        {m.text ? stripCitations(m.text) : isStreaming ? '正在整理资料…' : ''}
                        {isStreaming && m.text ? <span className="mascot-caret" aria-hidden="true" /> : null}
                      </p>
                      {!isStreaming && usedSources.length ? (
                        <div className="mascot-msg__sources">
                          {usedSources.map((s, i) => {
                            const key = `${m.id}-${s.id}-${i}`
                            const active = openSource === key
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`mascot-src${active ? ' is-active' : ''}`}
                                aria-expanded={active}
                                title={s.snippet || s.title}
                                onClick={() => setOpenSource(active ? null : key)}
                              >
                                <span>{s.title}</span>
                                <Icon name="chevron-down" size={12} />
                              </button>
                            )
                          })}
                          {activeSource ? (
                            <div className="mascot-source-panel">
                              <p>{activeSource.snippet || '这条来源暂无摘要。'}</p>
                              <div className="mascot-source-panel__foot">
                                <span>{activeSource.ref || activeSource.kind}</span>
                                {activeSource.to ? (
                                  <Link to={activeSource.to} onClick={closePanel}>
                                    打开来源
                                    <Icon name="arrow-right" size={12} />
                                  </Link>
                                ) : null}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      {!isStreaming && m.actions?.length ? (
                        <div className="mascot-msg__actions">
                          {m.actions.map((a) => (
                            <Link key={a.to} className="btn btn--soft btn--sm" to={a.to} onClick={closePanel}>
                              {a.label}
                              <Icon name="arrow-right" size={14} />
                            </Link>
                          ))}
                        </div>
                      ) : null}
                      {!isStreaming && m.suggestions?.length ? (
                        <div className="mascot-msg__suggest">
                          {m.suggestions.map((s) => (
                            <button key={s} type="button" className="mascot-chip" disabled={busy} onClick={() => void send(s)}>
                              {s}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {!isStreaming ? (
                        <div className="mascot-msg__tools">
                          <button type="button" className="mascot-mini" onClick={() => void copyReply(m)}>
                            <Icon name={copiedId === m.id ? 'check' : 'copy'} size={13} />
                            {copiedId === m.id ? '已复制' : '复制'}
                          </button>
                          {canSpeak ? (
                            <button type="button" className="mascot-mini" onClick={() => speak(m)}>
                              <Icon name="volume" size={13} />
                              {speakingId === m.id ? '停止朗读' : '朗读'}
                            </button>
                          ) : null}
                          {hasPrevUser ? (
                            <button type="button" className="mascot-mini" disabled={busy} onClick={() => void regenerate(index)}>
                              <Icon name="refresh" size={13} />
                              重答
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                )
              })}
              {busy && !messages.some((m) => m.streaming) ? (
                <div className="mascot-msg mascot-msg--assistant">
                  <span className="mascot-msg__avatar" aria-hidden="true">
                    <Mascot pose="write" size={28} />
                  </span>
                  <div className="mascot-msg__body">
                    <span className="mascot-msg__who">小据</span>
                    <p className="mascot-typing">正在整理资料…</p>
                  </div>
                </div>
              ) : null}
            </div>
            {showJump ? (
              <button type="button" className="mascot-jump" onClick={() => scrollToBottom()}>
                <Icon name="chevron-down" size={13} />
                回到底部
              </button>
            ) : null}
          </div>

          <form className="mascot-composer" onSubmit={onSubmit}>
            {listening || voiceError ? (
              <p className={`mascot-voice-status${voiceError ? ' is-error' : ''}`} role="status" aria-live="polite">
                {voiceError || '正在听你说话，说完再点一次麦克风结束'}
              </p>
            ) : null}
            <div className="mascot-composer__box">
              <label className="sr-only" htmlFor="mascot-chat-input">
                问小据
              </label>
              <textarea
                ref={inputRef}
                id="mascot-chat-input"
                className="mascot-composer__input"
                rows={1}
                value={input}
                maxLength={500}
                placeholder={listening ? '正在听你说话…' : '问小据：食物、标签或今日搭配…'}
                onChange={(e) => {
                  setInput(e.target.value)
                  if (voiceError) setVoiceError('')
                }}
                onKeyDown={onInputKeyDown}
              />
              {input.length > 380 ? <span className="mascot-composer__count">{input.length}/500</span> : null}
              {voiceOk ? (
                <button
                  type="button"
                  className={`mascot-composer__icon${listening ? ' is-on' : ''}`}
                  onClick={() => void toggleVoice()}
                  aria-label={listening ? '停止语音输入' : '语音输入'}
                  aria-pressed={listening}
                  title="语音输入由浏览器提供，需要允许麦克风权限"
                >
                  <Icon name="mic" size={17} />
                </button>
              ) : null}
              {busy ? (
                <button type="button" className="mascot-composer__send is-stop" onClick={stopGeneration} aria-label="停止生成" title="停止生成">
                  <Icon name="stop" size={15} />
                </button>
              ) : (
                <button type="submit" className="mascot-composer__send" disabled={!input.trim()} aria-label="发送问题" title="发送">
                  <Icon name="send" size={16} />
                </button>
              )}
            </div>
          </form>
        </section>
      ) : null}

      <div
        className={`float-mascot float-mascot--${role} float-mascot--dock-${dockedSide}${panelOpen ? ' is-panel-open' : ''}${bubbleBelow ? ' float-mascot--bubble-below' : ''}${snapping ? ' is-snapping' : ''}`}
        style={orbPos ? { left: orbPos.x, top: orbPos.y, right: 'auto', bottom: 'auto' } : undefined}
      >
        {!panelOpen && menuPresence.mounted ? (
          <div
            className={`float-mascot__menu${menuBelow ? ' is-below' : ''}${menuPresence.closing ? ' is-closing' : ''}`}
            style={menuStyle}
            role="menu"
            aria-label="小据快捷菜单"
          >
            <div className="mascot-menu__head">
              <span className="mascot-menu__title">小据助手</span>
              <span className="mascot-menu__hint">可拖动悬浮球</span>
            </div>
            <button
              type="button"
              role="menuitem"
              className="mascot-menu__item mascot-menu__item--primary"
              style={{ '--menu-i': 0 } as CSSProperties}
              onClick={openPanel}
            >
              <span className="mascot-menu__icon" aria-hidden="true">
                <FeatureIcon name="chat" size={18} />
              </span>
              <span className="mascot-menu__text">
                <strong>AI 对话</strong>
                <em>问食物、标签与今日搭配</em>
              </span>
              <Icon name="chevron-right" size={15} />
            </button>
            <button
              type="button"
              role="menuitem"
              className="mascot-menu__item"
              style={{ '--menu-i': 1 } as CSSProperties}
              onClick={() => {
                setMenuOpen(false)
                window.setTimeout(() => void refreshTip(), 170)
              }}
            >
              <span className="mascot-menu__icon" aria-hidden="true">
                <FeatureIcon name="spark" size={18} />
              </span>
              <span className="mascot-menu__text">
                <strong>换一条建议</strong>
                <em>按当前页面重新生成主动建议</em>
              </span>
              <Icon name="chevron-right" size={15} />
            </button>
            {menuLinks.map((it, i) => (
              <Link
                key={it.to}
                role="menuitem"
                className="mascot-menu__item"
                style={{ '--menu-i': i + 2 } as CSSProperties}
                to={it.to}
                onClick={() => setMenuOpen(false)}
              >
                <span className="mascot-menu__icon" aria-hidden="true">
                  <FeatureIcon name={it.icon} size={18} />
                </span>
                <span className="mascot-menu__text">
                  <strong>{it.title}</strong>
                  <em>{it.hint}</em>
                </span>
                <Icon name="chevron-right" size={15} />
              </Link>
            ))}
          </div>
        ) : null}
        {!panelOpen && !menuOpen && reaction ? (
          <div
            className={`float-mascot__reaction float-mascot__reaction--${reaction.tone}`}
            style={bubbleStyle}
            role="status"
            aria-live="polite"
          >
            <span className="float-mascot__reaction-avatar" aria-hidden="true">
              <Mascot pose={reaction.pose} face={reaction.face} size={34} />
            </span>
            <span className="float-mascot__reaction-text">{reaction.message}</span>
            <span className="float-mascot__tail" style={tailStyle} aria-hidden="true" />
          </div>
        ) : null}
        {!panelOpen && !menuOpen && !reaction && bubblePresence.mounted ? (
          <div
            className={`float-mascot__bubble${tipLoading ? ' is-loading' : ''}${bubblePresence.closing ? ' is-closing' : ''}${bubbleHovered ? ' is-hovered' : ''}`}
            style={bubbleStyle}
            role="status"
            aria-live="polite"
            onMouseEnter={() => setBubbleHovered(true)}
            onMouseLeave={() => setBubbleHovered(false)}
            onFocusCapture={() => setBubbleHovered(true)}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setBubbleHovered(false)
            }}
          >
            <div className="float-mascot__head">
              <div className="float-mascot__brand">
                <span className="float-mascot__avatar" aria-hidden="true">
                  <Mascot pose={displayPose} size={30} />
                </span>
                <div className="float-mascot__brandtext">
                  <strong className="float-mascot__title">
                    小据建议
                    <span className="float-mascot__live" aria-hidden="true" />
                  </strong>
                </div>
              </div>
              <div className="float-mascot__tools">
                <button
                  type="button"
                  className={`link-btn float-mascot__like${isLiked ? ' is-liked' : ''}`}
                  onClick={toggleLiked}
                  aria-label={isLiked ? '已标记有用，点击取消' : '这条建议有用'}
                  aria-pressed={isLiked}
                  title={isLiked ? '已标记有用' : '这条建议有用'}
                >
                  <Icon name="heart" size={14} />
                </button>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => void refreshTip()}
                  disabled={tipLoading}
                  aria-label="换一条建议"
                  title="换一条建议"
                >
                  {tipLoading ? '换一条…' : '换一条'}
                </button>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setBubbleOpen(false)
                    setDismissed(true)
                    setGapUntil(0)
                    setSnoozeUntil(Date.now() + BUBBLE_SNOOZE_MS)
                  }}
                  aria-label="收起建议，稍后自动回来"
                  title="收起，稍后自动回来"
                >
                  收起
                </button>
              </div>
            </div>
            <div className="float-mascot__body" key={tipSeq}>
              <p className="float-mascot__text">{tip.text}</p>
              <div className="float-mascot__actions">
                <Link className="btn btn--primary btn--sm float-mascot__cta" to={tip.to} onClick={() => setBubbleOpen(false)}>
                  {tip.cta}
                  <Icon name="arrow-right" size={16} />
                </Link>
                <button type="button" className="btn btn--ghost btn--sm float-mascot__ask" onClick={openPanel}>
                  问小据
                </button>
              </div>
            </div>
            <span className="float-mascot__tail" style={tailStyle} aria-hidden="true" />
          </div>
        ) : null}
        {!panelOpen && !panelPresence.mounted ? (
          <button
            type="button"
            className={`float-mascot__orb${dragging ? ' is-dragging' : ''}${menuOpen ? ' is-menu-open' : ''}${reaction ? ` is-reacting float-mascot__orb--${reaction.tone}` : ''}`}
            onPointerDown={onOrbPointerDown}
            onPointerMove={onOrbPointerMove}
            onPointerUp={onOrbPointerEnd}
            onPointerCancel={onOrbPointerCancel}
            onClick={onOrbClick}
            aria-label={menuOpen ? '收起小据菜单（可拖动）' : '打开小据菜单（可拖动）'}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="问小据 · 点击展开菜单，按住可拖动，松手自动吸边"
          >
            <span className="float-mascot__orb-art" aria-hidden="true">
              <Mascot pose={displayPose} face={reaction?.face} size={58} />
            </span>
            {!bubbleOpen && !menuOpen ? (
              <span className={`float-mascot__orb-dot${dismissed ? ' is-snoozed' : ''}`} aria-hidden="true" />
            ) : null}
          </button>
        ) : null}
      </div>
    </>
  )
}
