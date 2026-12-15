import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Mascot } from './Mascot'
import { Card } from './ui'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

/**
 * 全局错误边界：单个页面渲染异常时给出可恢复的提示，而不是整页空白。
 * 刷新后回到正常状态；如果只是某个懒加载页面资源暂时失败，重新加载即可恢复。
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 保留到控制台便于排查，不把堆栈直接展示给用户
    console.error('[页面异常]', error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <Card className="state">
        <div style={{ width: 150 }}>
          <Mascot pose="question" size={150} />
        </div>
        <h1 className="state__title">这一页暂时没有加载出来</h1>
        <p className="state__text">可能是页面资源加载中断，或者遇到了一次临时异常。重新加载通常就能恢复。</p>
        <div className="state__actions">
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
            重新加载
          </button>
          <a className="btn btn--soft" href="/">
            回到首页
          </a>
          <a className="btn btn--ghost" href="/products">
            看商品档案
          </a>
        </div>
      </Card>
    )
  }
}
