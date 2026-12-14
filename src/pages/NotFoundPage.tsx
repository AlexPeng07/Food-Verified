import { Link, useLocation } from 'react-router-dom'
import { Mascot } from '../components/Mascot'
import { Card } from '../components/ui'

export default function NotFoundPage() {
  const { pathname } = useLocation()
  return (
    <Card className="state">
      <div style={{ width: 150 }}>
        <Mascot pose="question" size={150} />
      </div>
      <h1 className="state__title">这个地址没有对应的页面</h1>
      <p className="state__text">
        你打开的是 <code>{pathname}</code>。可能是链接过期，或者入口已经隐藏。
      </p>
      <div className="state__actions">
        <Link className="btn btn--primary" to="/">
          回入口页
        </Link>
        <Link className="btn btn--ghost" to="/scan">
          去拍照核验
        </Link>
        <Link className="btn btn--ghost" to="/products">
          看档案库
        </Link>
      </div>
    </Card>
  )
}
