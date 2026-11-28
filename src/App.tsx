import { Component, Suspense, useEffect } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, LockKeyhole } from 'lucide-react'
import { href, routeFor, toolModules } from './routes'
import { useI18n } from './i18n/context'

function LoadError() {
  const { t } = useI18n()
  return <div className="notice error" role="alert">{t('工具加载失败，请刷新页面后重试。')}<button onClick={() => location.reload()}>{t('刷新页面')}</button></div>
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <LoadError />
      : this.props.children
  }
}

export default function App() {
  const { t, language, setLanguage } = useI18n()
  const route = routeFor(location.pathname)
  const Tool = route ? toolModules[route.tool] : null
  const title = !route ? t('找不到这个页面')
    : route.tool === 'pdf' ? t('照片转 PDF')
    : route.tool === 'redact' ? t('隐私遮挡')
    : route.mode === '200kb' ? t('图片压到 200 KB')
    : route.mode === 'png' ? t('PNG 转 JPG') : t('图片压缩')
  useEffect(() => {
    document.title = `FileFit · ${title}`
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('在浏览器本地压缩图片、生成 PDF、遮挡截图。无需注册，不上传文件。'))
  }, [title, t])
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href={href()} aria-label={t('FileFit 首页')}><span className="brand-mark">F</span>FileFit<span className="brand-dot">.</span></a>
          <nav aria-label={t('工具导航')}>
            <a href={href()} aria-current={route?.tool === 'compress' ? 'page' : undefined}>{t('图片压缩')}</a>
            <a href={href('images-to-pdf')} aria-current={route?.tool === 'pdf' ? 'page' : undefined}>{t('照片转 PDF')}</a>
            <a href={href('privacy-redact')} aria-current={route?.tool === 'redact' ? 'page' : undefined}>{t('隐私遮挡')}</a>
          </nav>
          <span className="header-privacy"><LockKeyhole size={14} />{t('只在你的设备上处理')}</span>
          <div className="language-switch" role="group" aria-label={t('界面语言')}>
            <button lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            <span aria-hidden="true">/</span>
            <button lang="zh-CN" aria-pressed={language === 'zh-CN'} onClick={() => setLanguage('zh-CN')}>中文</button>
          </div>
        </div>
      </header>
      <main id="main">
        <ErrorBoundary>
          <Suspense fallback={<p className="loading" role="status">{t('正在加载工具…')}</p>}>
            {Tool ? <Tool mode={route?.tool === 'compress' ? route.mode : 'default'} /> : (
              <section className="placeholder"><h1>{t('找不到这个页面')}</h1><a href={href()}>{t('返回图片压缩')}<ArrowUpRight size={16} /></a></section>
            )}
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="site-footer">
        <span className="brand-footer">FileFit<span className="brand-dot">.</span> <span>{t('给文件一个合适的大小。')}</span></span>
        <span><LockKeyhole size={14} />{t('无需注册 · 不上传文件 · 免费使用')}</span>
      </footer>
    </>
  )
}
