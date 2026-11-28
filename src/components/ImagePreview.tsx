import { useI18n } from '../i18n/context'
import { useState } from 'react'
import { Maximize2, ZoomIn } from 'lucide-react'
import { useObjectUrl } from './useObjectUrl'

export default function ImagePreview({ blob, title, width, height, detail }: {
  blob: Blob; title: string; width: number; height: number; detail: string
}) {
  const { t } = useI18n()
  const url = useObjectUrl(blob)
  const [zoom, setZoom] = useState<'fit' | 'actual' | 'double'>('fit')
  return (
    <figure className="preview">
      <figcaption><strong>{title}</strong><div className="zoom-controls" aria-label={t('{title}缩放', { title })}>
        <button type="button" title={t('适合窗口')} aria-label={t('{title}适合窗口', { title })} aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}><Maximize2 size={14} /></button>
        <button type="button" aria-label={t('{title}1:1像素查看', { title })} aria-pressed={zoom === 'actual'} onClick={() => setZoom('actual')}>1:1</button>
        <button type="button" aria-label={t('{title}放大两倍', { title })} aria-pressed={zoom === 'double'} onClick={() => setZoom('double')}><ZoomIn size={14} /></button>
      </div></figcaption>
      <div className={`preview-viewport checkerboard ${zoom === 'fit' ? 'fit' : 'zoomed'}`} tabIndex={0} aria-label={t('{title}预览，可滚动查看细节', { title })}>
        {url && <img src={url} alt={t('{title}，{width} × {height} 像素', { title, width, height })} style={zoom === 'fit' ? undefined : { width: width * (zoom === 'double' ? 2 : 1), maxWidth: 'none' }} />}
      </div>
      <div className="preview-detail">{width} × {height} px <span>{detail}</span></div>
    </figure>
  )
}
