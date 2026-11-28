import { ArrowLeft, Construction } from 'lucide-react'
import { href } from '../routes'

export default function ComingSoon({ title, description }: { title: string; description: string }) {
  return <section className="placeholder">
    <Construction size={36} strokeWidth={1.5} />
    <h1>{title}</h1>
    <p>{description}</p>
    <p className="muted">这个工具正在准备中，暂时还不能导入或处理文件。</p>
    <a className="primary button-link" href={href()}><ArrowLeft size={16} /> 先使用图片压缩</a>
  </section>
}
