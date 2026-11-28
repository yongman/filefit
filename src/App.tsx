import { Component, Suspense } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, LockKeyhole } from 'lucide-react'
import { href, routeFor, toolModules } from './routes'

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <div className="notice error" role="alert">工具加载失败，请刷新页面后重试。<button onClick={() => location.reload()}>刷新页面</button></div>
      : this.props.children
  }
}

export default function App() {
  const route = routeFor(location.pathname)
  const Tool = route ? toolModules[route.tool] : null
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href={href()} aria-label="FileFit 首页"><span className="brand-mark">F</span>FileFit<span className="brand-dot">.</span></a>
          <nav aria-label="工具导航">
            <a href={href()} aria-current={route?.tool === 'compress' ? 'page' : undefined}>图片压缩</a>
            <a href={href('images-to-pdf')} aria-current={route?.tool === 'pdf' ? 'page' : undefined}>照片转 PDF</a>
            <a href={href('privacy-redact')} aria-current={route?.tool === 'redact' ? 'page' : undefined}>隐私遮挡</a>
          </nav>
          <span className="header-privacy"><LockKeyhole size={14} /> 只在你的设备上处理</span>
        </div>
      </header>
      <main id="main">
        <ErrorBoundary>
          <Suspense fallback={<p className="loading" role="status">正在加载工具…</p>}>
            {Tool ? <Tool mode={route?.tool === 'compress' ? route.mode : 'default'} /> : (
              <section className="placeholder"><h1>找不到这个页面</h1><a href={href()}>返回图片压缩 <ArrowUpRight size={16} /></a></section>
            )}
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="site-footer">
        <span className="brand-footer">FileFit<span className="brand-dot">.</span> <span>给文件一个合适的大小。</span></span>
        <span><LockKeyhole size={14} /> 无需注册 · 不上传文件 · 免费使用</span>
      </footer>
    </>
  )
}
