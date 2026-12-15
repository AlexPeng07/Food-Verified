import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../styles/home.css'
import { FeatureIcon, Icon, OUTCOME_CLASS, OUTCOME_LABEL, StateBadge, type FeatureIconName } from '../components/Icons'
import { Mascot, type MascotPose } from '../components/Mascot'
import { OnboardingGuide } from '../components/OnboardingGuide'
import { EmptyState } from '../components/States'
import { ToolDirectory } from '../components/ToolDirectory'
import { BigCard, Card, Section, SourceBadge } from '../components/ui'
import {
  getDiary,
  getProduct,
  getProfile,
  listDiaryDates,
  listFavorites,
  listGoals,
  listHistory,
  withLiveHistory,
  listLists,
  listNotes,
  saveProfile,
  todayStr,
  type ProfileMember,
} from '../lib/models'
import { readKV, uid, writeKV } from '../lib/store'
import { allProductById, archiveProducts, topics } from '../lib/seed'
import { DATA_COUNTS, TOTAL_DATA_COUNT } from '../lib/dataStats'
import { CONSUMER_TOOL_GROUPS, countTools } from '../lib/toolDirectory'
import { calcProfile, currentMember, fmt, readExtra } from './user/ProfilePage'

const QUICK_FOODS = ['米饭', '鸡蛋', '豆腐', '牛奶', '虾', '燕麦']
const SELF_POSES: MascotPose[] = ['wave', 'magnifier', 'idea', 'write', 'cheer']

function FoodQuickSearch() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  // 使用 navigate 跳转到食物库并带上查询词
  const submit = (e: FormEvent) => {
    e.preventDefault()
    navigate(q.trim() ? `/foods?q=${encodeURIComponent(q.trim())}` : '/foods')
  }
  return (
    <Card className="home-foodsearch stack stack--sm">
      <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h2 className="card__title">食物速查</h2>
          <p className="tiny">
            共收录 {DATA_COUNTS.foodTotal.toLocaleString('zh-CN')} 条食物数据：精选 {DATA_COUNTS.foodReference} · 全量成分表{' '}
            {DATA_COUNTS.composition.toLocaleString('zh-CN')} · GI {DATA_COUNTS.gi} · 嘌呤 {DATA_COUNTS.purine}。
          </p>
        </div>
        <Link className="section__more" to="/foods">
          打开食物库
        </Link>
      </div>
      <form className="search" role="search" onSubmit={submit}>
        <Icon name="search" size={18} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜食物：米饭、番茄、鸡胸肉、酸奶…"
          aria-label="食物速查"
        />
        <button type="submit" className="btn btn--sm btn--soft">
          查一下
        </button>
      </form>
      <div className="chiprow">
        {QUICK_FOODS.map((x) => (
          <Link key={x} className="filter" to={`/foods?q=${encodeURIComponent(x)}`}>
            {x}
          </Link>
        ))}
      </div>
    </Card>
  )
}

function GlobalSearchBar() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search')
  }
  return (
    <Card className="home-foodsearch stack stack--sm">
      <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h2 className="card__title">全站搜索</h2>
          <p className="tiny">
            平台已收录 {TOTAL_DATA_COUNT.toLocaleString('zh-CN')} 条可检索数据：商品档案、全部食物数据、声称、标准、商家公示、商品笔记与功能入口，一次搜完。
          </p>
        </div>
        <Link className="section__more" to="/search">
          打开搜索页
        </Link>
      </div>
      <form className="search" role="search" onSubmit={submit}>
        <Icon name="search" size={18} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜商品、食物、标准、商家、笔记或功能…"
          aria-label="全站搜索"
        />
        <button type="submit" className="btn btn--sm btn--soft">
          搜一下
        </button>
      </form>
    </Card>
  )
}

/** 用户端首页 `/home` —— 商品档案 + 拍照大入口 + 身体信息指引 + 全部身体与实用工具与最近核验 */
export default function UserHomePage() {
  const historyAll = useMemo(() => listHistory().map(withLiveHistory), [])
  const history = useMemo(() => historyAll.slice(0, 4), [historyAll])
  const picked = useMemo(() => topics.slice(0, 6), [])
  const [tick, setTick] = useState(0)
  const member = useMemo(() => currentMember(), [tick])
  const calc = useMemo(() => (member ? calcProfile(member, readExtra(member.id)) : null), [member, tick])
  const hasHealth = Boolean(member && member.heightCm && member.weightKg && calc && calc.bmi !== null)
  const today = todayStr()
  const todayMeals = useMemo(() => getDiary(today).meals.filter((m) => m.items.length), [today, tick])
  const todayItems = useMemo(() => todayMeals.flatMap((m) => m.items), [todayMeals])
  const todayKcal = useMemo(() => todayItems.reduce((sum, it) => sum + it.kcal, 0), [todayItems])
  const diaryDays = useMemo(() => listDiaryDates(), [tick])
  const favorites = useMemo(() => listFavorites(), [tick])
  const lists = useMemo(() => listLists(), [tick])
  const notes = useMemo(() => listNotes(), [tick])
  const goals = useMemo(() => listGoals(), [tick])
  const pendingCount = lists.reduce((sum, l) => sum + l.items.filter((i) => !i.done).length, 0)
  const favNames = favorites
    .map((id) => allProductById.get(id)?.name ?? historyAll.find((h) => h.id === id)?.name ?? getProduct(id)?.name)
    .filter((x): x is string => Boolean(x))
    .slice(0, 2)
  const recordCards: { to: string; icon: FeatureIconName; title: string; value: string; text: string }[] = [
    { to: '/diary', icon: 'notepad', title: '饮食日记', value: `${diaryDays.length} 天`, text: `今天已记 ${todayItems.length} 条 · 约 ${todayKcal} kcal` },
    { to: '/favorites', icon: 'folder', title: '我的收藏', value: `${favorites.length} 件`, text: favNames.length ? `最近收藏：${favNames.join('、')}` : '在结果页点收藏，商品会出现在这里' },
    { to: '/lists', icon: 'list', title: '购物清单', value: `${lists.length} 份`, text: `待买 ${pendingCount} 项${lists[0] ? ` · ${lists[0].name}` : ''}` },
    {
      to: '/community',
      icon: 'pen',
      title: '商品笔记',
      value: `${notes.length} 条`,
      text: notes[0]
        ? `${notes[0].productName} · ${
            notes[0].text ? `${notes[0].text.slice(0, 24)}${notes[0].text.length > 24 ? '…' : ''}` : notes[0].tags.join(' / ')
          }`
        : '写下第一条商品笔记',
    },
    { to: '/goals', icon: 'ring', title: '目标挑战', value: `${goals.length} 个`, text: '7 天小挑战 · 有记录的日子自动点亮' },
    { to: '/history', icon: 'history', title: '核验历史', value: `${historyAll.length} 条`, text: historyAll[0] ? `最近：${historyAll[0].name}` : '完成一次核验后自动记录' },
  ]

  const [editHealth, setEditHealth] = useState(() => {
    const m = currentMember()
    return !(m && m.heightCm && m.weightKg)
  })
  const [height, setHeight] = useState(member?.heightCm ? String(member.heightCm) : '')
  const [weight, setWeight] = useState(member?.weightKg ? String(member.weightKg) : '')
  const [sex, setSex] = useState<'unset' | 'male' | 'female'>(member?.sex ?? 'unset')
  const [age, setAge] = useState(member?.age !== null && member?.age !== undefined ? String(member.age) : '')
  const [healthError, setHealthError] = useState('')
  const [mascotIdx, setMascotIdx] = useState(0)
  const [mascotPoked, setMascotPoked] = useState(false)

  const openHealthForm = () => {
    const m = currentMember()
    setHeight(m?.heightCm ? String(m.heightCm) : '')
    setWeight(m?.weightKg ? String(m.weightKg) : '')
    setSex(m?.sex ?? 'unset')
    setAge(m?.age !== null && m?.age !== undefined ? String(m.age) : '')
    setHealthError('')
    setEditHealth(true)
  }

  const saveHealth = () => {
    const hRaw = height.trim()
    const wRaw = weight.trim()
    if (!hRaw || !wRaw) {
      setHealthError('填上身高和体重两项，就能生成参考。')
      return
    }
    const h = Number(hRaw)
    const w = Number(wRaw)
    if (!Number.isFinite(h) || h < 80 || h > 250) {
      setHealthError('身高请填 80–250 cm 之间的数字。')
      return
    }
    if (!Number.isFinite(w) || w < 15 || w > 300) {
      setHealthError('体重请填 15–300 kg 之间的数字。')
      return
    }
    const ageNum = age.trim() === '' ? null : Number(age)
    if (ageNum !== null && (!Number.isFinite(ageNum) || ageNum < 6 || ageNum > 120)) {
      setHealthError('年龄选填，填的话请在 6–120 岁之间。')
      return
    }
    const profile = getProfile()
    const currentId = readKV<string>('profile:current', '')
    const target = profile.members.find((m) => m.id === currentId) ?? profile.members[0]
    const patch: Pick<ProfileMember, 'heightCm' | 'weightKg' | 'sex' | 'age'> = {
      heightCm: h,
      weightKg: w,
      sex: sex === 'unset' ? null : sex,
      age: ageNum,
    }
    let members: ProfileMember[]
    if (target) {
      members = profile.members.map((m) => (m.id === target.id ? { ...m, ...patch } : m))
    } else {
      const created: ProfileMember = {
        id: uid(),
        label: '我自己',
        ...patch,
        activity: 'light',
        allergens: [],
      }
      members = [created]
      writeKV('profile:current', created.id)
    }
    saveProfile({ ...profile, members })
    setHealthError('')
    setEditHealth(false)
    setTick((t) => t + 1)
  }

  const showcase = archiveProducts.slice(0, 6)

  return (
    <div className="stack stack--lg">
      <OnboardingGuide role="user" />
      <section className="selfhead">
        <span className="tag tag--moss selfhead__tag">消费者端</span>
        <h1 className="selfhead__title">今天想核对什么？</h1>
        <button
          type="button"
          className={`selfhead__mascot${mascotPoked ? ' is-poked' : ''}`}
          onClick={() => {
            setMascotIdx((i) => (i + 1) % SELF_POSES.length)
            setMascotPoked(true)
            window.setTimeout(() => setMascotPoked(false), 640)
          }}
          aria-label="和小据互动，切换动作"
          title="点我换个动作"
        >
          <Mascot pose={SELF_POSES[mascotIdx]} face={mascotPoked ? 'happy' : undefined} size={88} />
        </button>
        <p className="lead selfhead__lead">看商品档案、拍照自动识别、查食物与身体工具，都在这一页。</p>
      </section>

      <GlobalSearchBar />

      {/* 身体信息指引：只有身高体重必填 */}
      {hasHealth && !editHealth ? (
        <Card className="home-health stack stack--sm">
          <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div>
              <span className="tag tag--moss">身体参考</span>
              <h2 className="card__title" style={{ marginTop: 6 }}>
                {member?.label ?? '我自己'}的参考区间
              </h2>
            </div>
            <button type="button" className="link-btn" onClick={openHealthForm}>
              修改身高体重
            </button>
          </div>
          <div className="home-health__stats">
            <div className="home-health__stat">
              <span>BMI</span>
              <b className="num">{calc?.bmi !== null && calc?.bmi !== undefined ? calc.bmi.toFixed(1) : '—'}</b>
            </div>
            <div className="home-health__stat">
              <span>参考区间</span>
              <b>{calc?.band ? calc.band.label : calc?.bmiNote ?? '填上身高体重就能算 BMI'}</b>
            </div>
            <div className="home-health__stat">
              <span>体重区间折算</span>
              <b className="num">{calc?.weightRange ? `${calc.weightRange[0]}–${calc.weightRange[1]} kg` : '—'}</b>
            </div>
          </div>
          <Link to="/analysis" className="home-health__today">
            <span className="home-health__today-main">
              <b className="num">{todayItems.length ? `${todayKcal} kcal` : '等待第一餐'}</b>
              <span className="tiny">
                {todayItems.length
                  ? `今天已记 ${todayItems.length} 条${calc?.energy ? ` · 参考 ${calc.energy} kcal` : ''}`
                  : '记一餐后，小据会按你的参考目标算出差额与搭配'}
              </span>
            </span>
            <span className="home-health__today-cta">
              AI 个性化分析
              <Icon name="arrow-right" size={16} />
            </span>
          </Link>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/profile">
              看完整身体档案
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/diary">
              记一餐
            </Link>
          </div>
        </Card>
      ) : (
        <Card className="home-health home-health--form stack stack--sm">
          <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div>
              <span className="tag tag--moss">身体信息</span>
              <h2 className="card__title" style={{ marginTop: 6 }}>
                先填身高体重，参考马上出来
              </h2>
            </div>
            {hasHealth ? (
              <button type="button" className="link-btn" onClick={() => setEditHealth(false)}>
                取消修改
              </button>
            ) : null}
          </div>
          <p className="muted">只要求身高和体重两项；性别与年龄选填，填了还能看到基础代谢与更多参考。</p>
          <div className="home-health__form">
            <label className="field" htmlFor="home-height">
              <span className="field__label">
                身高（cm） <b className="home-req">必填</b>
              </span>
              <input
                id="home-height"
                className="input num"
                type="number"
                inputMode="decimal"
                min={80}
                max={250}
                placeholder="如 168"
                value={height}
                onChange={(e) => {
                  setHeight(e.target.value)
                  if (healthError) setHealthError('')
                }}
              />
            </label>
            <label className="field" htmlFor="home-weight">
              <span className="field__label">
                体重（kg） <b className="home-req">必填</b>
              </span>
              <input
                id="home-weight"
                className="input num"
                type="number"
                inputMode="decimal"
                min={15}
                max={300}
                placeholder="如 58"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value)
                  if (healthError) setHealthError('')
                }}
              />
            </label>
          </div>
          <details className="home-health__more">
            <summary className="link-btn">选填：性别与年龄</summary>
            <div className="home-health__form" style={{ marginTop: 10 }}>
              <label className="field" htmlFor="home-sex">
                <span className="field__label">性别（选填）</span>
                <select id="home-sex" className="select" value={sex} onChange={(e) => setSex(e.target.value as 'unset' | 'male' | 'female')}>
                  <option value="unset">暂不填</option>
                  <option value="male">男</option>
                  <option value="female">女</option>
                </select>
              </label>
              <label className="field" htmlFor="home-age">
                <span className="field__label">年龄（选填）</span>
                <input
                  id="home-age"
                  className="input num"
                  type="number"
                  inputMode="numeric"
                  min={6}
                  max={120}
                  placeholder="如 24"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                />
              </label>
            </div>
          </details>
          {healthError ? (
            <p className="field__error" role="alert">
              {healthError}
            </p>
          ) : null}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={saveHealth}>
              保存并生成我的参考
              <Icon name="arrow-right" size={16} />
            </button>
            <Link className="btn btn--ghost btn--sm" to="/profile">
              去完整身体档案
            </Link>
          </div>
        </Card>
      )}

      {/* 拍商品与拍商家码：两条同等优先级的入口 */}
      <section className="scan-paths home-scan-paths" aria-label="拍商品或拍商家码">
        <Link to="/scan" className="scan-path scan-path--goods">
          <span className="scan-path__icon" aria-hidden="true">
            <FeatureIcon name="camera" size={26} />
          </span>
          <span className="scan-path__body">
            <span className="scan-path__kicker">拍商品</span>
            <h2>拍商品包装</h2>
            <p>拍一张包装，名称、配料、营养成分表自动识别并填入。</p>
          </span>
          <span className="btn btn--primary scan-path__cta">
            <FeatureIcon name="camera" size={16} />
            去拍商品
          </span>
        </Link>
        <Link to="/scan/barcode?mode=qr" className="scan-path scan-path--merchant">
          <span className="scan-path__icon" aria-hidden="true">
            <FeatureIcon name="qr" size={26} />
          </span>
          <span className="scan-path__body">
            <span className="scan-path__kicker">拍商家码</span>
            <h2>拍商家公示码</h2>
            <p>扫商家公示牌或桌贴二维码，直接看公示与同源结论。</p>
          </span>
          <span className="btn btn--primary scan-path__cta">
            <FeatureIcon name="qr" size={16} />
            去拍商家码
          </span>
        </Link>
      </section>

      <section className="bigcards" aria-label="常用入口">
        <BigCard
          to="/products"
          icon="box"
          title="商品档案"
          text={`${DATA_COUNTS.products} 件商品档案：${DATA_COUNTS.archiveProducts} 组社区上传 + ${DATA_COUNTS.demoProducts} 组示例，含配料、营养表和原始标签图。`}
          action="看档案"
          tone="moss"
        />
        <BigCard
          to="/shops"
          icon="shop"
          title="商家公示"
          text="看良心食品小作坊的全部公开信息、5 件产品的配料营养表与自查结论。"
          action="看公示"
        />
        <BigCard
          to="/ai"
          icon="spark"
          title="小据 AI 工作台"
          text="整页自由对话：查食物、读标签、问标准、聊今天怎么搭配。"
          action="开始对话"
        />
        <BigCard to="/foods" icon="apple" title="食物速查" text="成分表、GI 分级与嘌呤，一次搜索就能查到。" action="去搜索" />
        <BigCard to="/translate" icon="translate" title="文字 / 配料翻译" text="把一句宣传语或配料表，拆成能核对的说法。" action="去翻译" />
        <BigCard to="/scan/barcode" icon="qr" title="商品条码查询" text="输入 8–14 位条码查商品身份；商家公示码入口在上方。" action="查条码" />
      </section>

      <Section title="今天吃了什么" sub={`${today} · 共 ${todayItems.length} 条 · 约 ${todayKcal} kcal`} more="看今日分析" moreTo="/analysis">
        {todayMeals.length ? (
          <div className="grid grid--2">
            {todayMeals.map((m) => (
              <Card key={m.slot} className="card--flat stack stack--sm">
                <div className="row row--between">
                  <strong>{m.slot}</strong>
                  <span className="tiny num">{m.items.reduce((sum, it) => sum + it.kcal, 0)} kcal</span>
                </div>
                <p className="tiny" style={{ margin: 0 }}>
                  {m.items.map((it) => `${it.name} ${it.grams} g`).join('、')}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="stack stack--sm">
            <p className="muted">今天还没有饮食记录。</p>
            <div>
              <Link className="btn btn--primary btn--sm" to="/diary">
                去记一餐
              </Link>
            </div>
          </Card>
        )}
      </Section>

      <Section title="我的记录" sub="饮食、收藏、清单、笔记、挑战与核验一页看全" more="去我的档案" moreTo="/me">
        <div className="grid grid--3">
          {recordCards.map((r) => (
            <Link key={r.title} to={r.to} className="card card--interactive stack stack--sm" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="row row--between" style={{ gap: 8 }}>
                <span className="row" style={{ gap: 8 }}>
                  <FeatureIcon name={r.icon} size={28} />
                  <strong className="card__title">{r.title}</strong>
                </span>
                <b className="num">{r.value}</b>
              </div>
              <p className="tiny" style={{ margin: 0 }}>
                {r.text}
              </p>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="商品档案" sub={`共 ${DATA_COUNTS.products} 件档案（${DATA_COUNTS.archiveProducts} 件社区上传 · ${DATA_COUNTS.demoProducts} 件示例） · 先看 6 件`} more="全部档案" moreTo="/products">
        <div className="home-products">
          {showcase.map((p) => (
            <Link key={p.id} to={`/products/${p.id}`} className="home-product">
              <span className="home-product__img">
                {p.images?.front ? <img src={`/archive/${p.images.front}`} alt={`${p.name} 商品图`} loading="lazy" /> : null}
              </span>
              <span className="home-product__body">
                <span className="home-product__title">
                  {p.name} <SourceBadge kind="provided" />
                </span>
                <span className="home-product__meta">{[p.brand, p.spec, p.category].filter(Boolean).join(' · ')}</span>
                <span className="home-product__ing">
                  配料：{p.ingredientsText.slice(0, 58)}
                  {p.ingredientsText.length > 58 ? '…' : ''}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </Section>

      <FoodQuickSearch />

      <section aria-label="身体与实用工具">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <div>
            <h2 className="section__title">身体与实用工具</h2>
            <p className="section__sub">
              共 {countTools(CONSUMER_TOOL_GROUPS)} 项：小据 AI、身体与饮食、食物与营养、实用小工具、核验与档案（含商家公示）、学习与社区
            </p>
          </div>
          <Link className="section__more" to="/tools">
            工具台
          </Link>
        </div>
        <ToolDirectory groups={CONSUMER_TOOL_GROUPS} />
      </section>

      <Section title="最近核验" sub="你的核验记录" more="全部历史" moreTo="/history">
        {history.length ? (
          <div className="list">
            {history.map((h) => (
              <Link key={h.id} to={`/result/${h.id}`} className="list__item">
                <StateBadge outcome={h.liveStatus} size={30} label={h.ruledCount ? undefined : '配料与营养逐条解读'} />
                <span className="list__main">
                  <span className="list__title">
                    {h.name} <SourceBadge kind={h.source === 'demo' ? 'demo' : h.source === 'merchant' ? 'merchant' : h.source === 'provided' ? 'provided' : h.source === 'off' ? 'off' : 'photo'} />
                  </span>
                  <span className="list__sub">
                    {h.ruledCount ? OUTCOME_LABEL[h.liveStatus] : '配料与营养逐条解读'}
                    {h.ruledCount ? ` · ${h.ruledCount} 条可核对声称` : ' · 按配料表与营养表解读'}
                    {h.unruledCount ? ` · ${h.unruledCount} 条未收录规则` : ''} · {new Date(h.at).toLocaleDateString('zh-CN')}
                  </span>
                </span>
                <span className={`tag tag--${h.liveStatus === 'meets' ? 'moss' : h.liveStatus === 'not_meets' ? 'ochre' : 'stone'} ${OUTCOME_CLASS[h.liveStatus]}`}>
                  查看
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="card"
              title="还没有核验记录"
              text="拍一件包装，或者从上面的商品档案里挑一件看看。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    拍商品 / 拍商家码
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/products">
                    看商品档案
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="推荐专题" sub="每个专题都挂标准条款" more="全部专题" moreTo="/topics">
        <div className="grid grid--3">
          {picked.map((t) => (
            <Link key={t.id} to={`/topics/${t.id}`} className="card card--interactive stack stack--sm" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="tag tag--plain">专题</span>
              <strong className="card__title">{t.title}</strong>
              <p className="card__sub">{t.summary}</p>
              <span className="section__more">读专题</span>
            </Link>
          ))}
        </div>
      </Section>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="magnifier" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            把包装上的话拆成可以核对的条件，再把条款摆给你看；{fmt(calc?.bmi ?? null, 1) === '—' ? '填上身高体重后，还能看到自己的参考区间。' : '身体参考与食物数据都在本页现算。'}
          </div>
        </div>
      </Card>
    </div>
  )
}
