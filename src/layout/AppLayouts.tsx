import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { FeatureIcon, Icon, type FeatureIconName } from '../components/Icons'
import { FloatingMascot } from '../components/FloatingMascot'
import { OnboardingGuide } from '../components/OnboardingGuide'
import { ToolGuideHost } from '../components/ToolGuide'
import { Disclaimer, LargeTextToggle } from '../components/ui'
import { COPY } from '../lib/copy'
import { isOnboardingDone } from '../lib/onboarding'
import { storageAvailable } from '../lib/store'

/* ============ 品牌 ============ */

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="食安有据">
      <path d="M11 15C11 13.300 12.300 12 14 12H28L37 21V37C37 38.700 35.700 40 34 40H14C12.300 40 11 38.700 11 37Z" fill="#FFFDF8" stroke="#1F2420" strokeWidth={2} strokeLinejoin="round" />
      <path d="M28 12V18C28 19.700 29.300 21 31 21H37Z" fill="#EBE2D0" stroke="#1F2420" strokeWidth={2} strokeLinejoin="round" />
      <path d="M24 12C23 8 20 5 16 4C16.500 8 19.500 11 24 12Z" fill="#7A9A63" stroke="#1F2420" strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M24 12C25 8 28 5 32 4C31.500 8 28.500 11 24 12Z" fill="#7A9A63" stroke="#1F2420" strokeWidth={1.8} strokeLinejoin="round" />
      <path d="M17 27L22 32L31 22" fill="none" stroke="#4F6B4A" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Brand({ to = '/', sub }: { to?: string; sub?: string }) {
  return (
    <Link to={to} className="brand">
      <span className="brand__mark">
        <BrandMark />
      </span>
      <span className="brand__name">食安有据</span>
      {sub ? <span className="brand__tag">{sub}</span> : null}
    </Link>
  )
}

/* ============ 用户端 ============ */

const USER_TABS: { to: string; label: string; icon: FeatureIconName }[] = [
  { to: '/home', label: '首页', icon: 'home' },
  { to: '/products', label: '档案', icon: 'box' },
  { to: '/tools', label: '工具', icon: 'wrench' },
  { to: '/me', label: '我的', icon: 'user' },
]

export function UserLayout() {
  const { pathname } = useLocation()
  const homeActive = pathname === '/' || pathname === '/home'
  const [offline, setOffline] = useState(!navigator.onLine)
  const [storageOk, setStorageOk] = useState(true)

  useEffect(() => {
    setStorageOk(storageAvailable())
    const on = () => setOffline(false)
    const off = () => setOffline(true)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      {offline ? (
        <div className="notice notice--ochre" role="status">
          <Icon name="alert" size={18} />
          <span>{COPY.offline}</span>
        </div>
      ) : null}
      <header className="topbar">
        <div className="wrap topbar__inner">
          <Brand sub="让消费者查得清、商家说得明" />
          <nav className="topbar__nav" aria-label="主导航">
            {USER_TABS.map((t) =>
              t.to === '/home' ? (
                <Link key={t.to} to={t.to} aria-current={homeActive ? 'page' : undefined}>
                  {t.label}
                </Link>
              ) : (
                <NavLink key={t.to} to={t.to}>
                  {t.label}
                </NavLink>
              ),
            )}
            <NavLink to="/about">关于</NavLink>
          </nav>
          <Link to="/scan" className="btn btn--primary btn--sm topbar__cta" title="拍商品或拍商家码">
            <Icon name="scan" size={18} />
            扫码 / 拍照
          </Link>
        </div>
      </header>

      <main className="page page--tabbed">
        <div className="wrap">
          <Outlet />
        </div>
      </main>

      <footer className="footer">
        <div className="wrap">
          <div className="footer__grid">
            <div>
              <div className="footer__title">方法论</div>
              <div className="footer__links">
                <Link to="/about">我们怎么判</Link>
                <Link to="/standards">标准版本与生效日期</Link>
                <Link to="/claims">声称词典</Link>
                <Link to="/ingredients">成分词典</Link>
              </div>
            </div>
            <div>
              <div className="footer__title">数据</div>
              <div className="footer__links">
                <Link to="/products">商品档案库</Link>
                <Link to="/foods">食物参考库</Link>
                <Link to="/history">核验历史</Link>
                <Link to="/me">导出 / 导入备份</Link>
              </div>
            </div>
            <div>
              <div className="footer__title">两端</div>
              <div className="footer__links">
                <Link to="/merchant">商家自查台</Link>
                <Link to="/scan/barcode?mode=qr">拍商家公示码</Link>
                <Link to="/merchant/onboard">选择业态</Link>
                <Link to="/m?d=demo-1">公示页示例</Link>
              </div>
            </div>
            <div>
              <div className="footer__title">个人数据</div>
              <p>{COPY.localOnly}</p>
              {!storageOk ? <p className="tiny">当前浏览器禁用了站点存储，内容仅本次会话有效。</p> : null}
              <div style={{ marginTop: 8 }}>
                <LargeTextToggle compact />
              </div>
            </div>
          </div>
          <div className="footer__legal">
            <p>{COPY.userDisclaimer}</p>
            <p style={{ marginTop: 6 }}>食安有据 · Food-Verified · 公开标准文本对照参考平台</p>
          </div>
        </div>
      </footer>

      <nav className="tabbar" aria-label="底部导航">
        {USER_TABS.map((t) => {
          const content = (
            <>
              <FeatureIcon name={t.icon} size={26} />
              <span>{t.label}</span>
            </>
          )
          return t.to === '/home' ? (
            <Link key={t.to} to={t.to} className="tabbar__item" aria-current={homeActive ? 'page' : undefined}>
              {content}
            </Link>
          ) : (
            <NavLink key={t.to} to={t.to} className="tabbar__item">
              {content}
            </NavLink>
          )
        })}
      </nav>
      {pathname !== '/' && pathname !== '/kit' ? <OnboardingGuide role="user" /> : null}
      <FloatingMascot role="user" />
      <ToolGuideHost />
    </>
  )
}

/* ============ 商家端 ============ */

const MERCHANT_NAV: { group: string; items: { to: string; label: string; icon: FeatureIconName }[] }[] = [
  {
    group: '工作台',
    items: [
      { to: '/merchant', label: '工作台', icon: 'shop' },
      { to: '/merchant/products', label: '产品列表', icon: 'box' },
      { to: '/merchant/products/new', label: '建档', icon: 'tag' },
    ],
  },
  {
    group: '三项自查',
    items: [
      { to: '/merchant/check/claim', label: '声称自查', icon: 'checklist' },
      { to: '/merchant/check/label', label: '标签完整性', icon: 'tag' },
      { to: '/merchant/check/ingredients', label: '配料与致敏', icon: 'molecule' },
      { to: '/merchant/check/nutrition', label: '营养结构', icon: 'chart' },
      { to: '/merchant/fixes', label: '修正清单', icon: 'list' },
    ],
  },
  {
    group: '公示',
    items: [
      { to: '/merchant/public', label: '公示页与二维码', icon: 'qr' },
      { to: '/merchant/qr-kit', label: '二维码物料', icon: 'calendar' },
    ],
  },
  {
    group: '工具',
    items: [
      { to: '/merchant/label-studio', label: '标签文案工坊', icon: 'pen' },
      { to: '/merchant/nutrition-label', label: '营养标签生成器', icon: 'calculator' },
      { to: '/merchant/history', label: '版本历史', icon: 'clock' },
      { to: '/merchant/library', label: '档案库', icon: 'folder' },
      { to: '/merchant/feedback', label: '消费者反馈', icon: 'chat' },
      { to: '/merchant/trends', label: '自查趋势', icon: 'chart' },
      { to: '/merchant/standard-watch', label: '标准更新', icon: 'calendar' },
      { to: '/merchant/import', label: '批量导入', icon: 'upload' },
      { to: '/merchant/export', label: '数据导出', icon: 'download' },
    ],
  },
]

const MERCHANT_SUBTABS = [
  { to: '/merchant', label: '工作台', end: true },
  { to: '/merchant/products', label: '产品' },
  { to: '/merchant/check/claim', label: '声称' },
  { to: '/merchant/check/label', label: '标签' },
  { to: '/merchant/check/ingredients', label: '配料' },
  { to: '/merchant/fixes', label: '修正' },
  { to: '/merchant/public', label: '公示' },
]

function MerchantNavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      {MERCHANT_NAV.map((g) => (
        <div className="m-side__group" key={g.group}>
          <div className="m-side__label">{g.group}</div>
          {g.items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.to === '/merchant'} className="m-side__item" onClick={onNavigate}>
              <FeatureIcon name={it.icon} size={22} />
              <span>{it.label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </>
  )
}

export function MerchantLayout() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [onboardingDone, setOnboardingDone] = useState(() => isOnboardingDone('merchant'))

  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="m-layout">
      <aside className="m-side" aria-label="商家端导航">
        <Brand to="/merchant" sub="商家自查台" />
        <div style={{ height: 16 }} />
        <MerchantNavList />
        <div style={{ marginTop: 24 }}>
          <Disclaimer kind="merchant" />
        </div>
      </aside>

      <div className="m-main">
        <header className="m-top">
          <button type="button" className="m-top__menu" aria-label="打开菜单" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" size={22} />
          </button>
          <Brand to="/merchant" sub="商家自查台" />
          <Link to="/" className="link-btn" style={{ marginLeft: 'auto' }}>
            消费者端
          </Link>
        </header>

        <nav className="m-subtabs" aria-label="二级导航">
          {MERCHANT_SUBTABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className="filter" style={{ textDecoration: 'none' }}>
              {({ isActive }) => <span style={{ fontWeight: isActive ? 700 : 400, color: isActive ? 'var(--moss)' : undefined }}>{t.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="notice" role="note">
          <Icon name="info" size={18} />
          <span>草稿保存在个人空间，建议定期导出备份。</span>
        </div>

        <main className="m-content">{onboardingDone ? <Outlet /> : null}</main>
      </div>

      {open ? (
        <div className="m-drawer" role="dialog" aria-modal="true" aria-label="导航菜单">
          <div className="m-drawer__scrim" onClick={() => setOpen(false)} />
          <div className="m-drawer__panel">
            <div className="row row--between" style={{ marginBottom: 12 }}>
              <Brand to="/merchant" sub="商家自查台" />
              <button type="button" className="link-btn" onClick={() => setOpen(false)}>
                关闭
              </button>
            </div>
            <MerchantNavList onNavigate={() => setOpen(false)} />
            <div style={{ marginTop: 24 }}>
              <Disclaimer kind="merchant" />
            </div>
          </div>
        </div>
      ) : null}
      {onboardingDone ? null : <OnboardingGuide role="merchant" onDone={() => setOnboardingDone(true)} />}
      <FloatingMascot role="merchant" />
      <ToolGuideHost />
    </div>
  )
}

/* ============ 公示页（独立外壳，不带底部导航） ============ */

export function PublicLayout() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar__inner">
          <Brand sub="商家自查公示" />
          <Link to="/scan" className="btn btn--soft btn--sm topbar__cta">
            核验我这件包装
          </Link>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="wrap stack stack--sm">
          <LargeTextToggle />
          <p className="tiny">{COPY.publicDisclaimer}</p>
          <div className="footer__legal">食安有据 · Food-Verified · 公示页由商家自行生成</div>
        </div>
      </footer>
      <FloatingMascot role="user" />
    </>
  )
}

/* ============ 复核台 ============ */

const ADMIN_TABS = [
  { to: '/admin', label: '队列', end: true },
  { to: '/admin/rules', label: '规则库' },
  { to: '/admin/standards', label: '标准库' },
  { to: '/admin/quality', label: '质量看板' },
  { to: '/admin/import', label: '数据导入' },
]

export function AdminLayout() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar__inner">
          <Brand to="/admin" sub="复核台 · 内部复核工具" />
          <nav className="topbar__nav" aria-label="复核台导航">
            {ADMIN_TABS.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.end}>
                {t.label}
              </NavLink>
            ))}
          </nav>
          <Link to="/" className="link-btn topbar__cta">
            返回前台
          </Link>
        </div>
      </header>
      <div className="notice">
        <Icon name="info" size={18} />
        <span>复核台为内部复核工具，复核决定记录在个人空间；口令用于访问控制。</span>
      </div>
      <main className="page">
        <div className="wrap">
          <Outlet />
        </div>
      </main>
    </>
  )
}
