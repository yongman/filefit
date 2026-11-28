import { useState } from 'react'
import { Maximize2, ZoomIn } from 'lucide-react'
import { useObjectUrl } from './useObjectUrl'

export default function ImagePreview({ blob, title, width, height, detail }: {
  blob: Blob; title: string; width: number; height: number; detail: string
}) {
  const url = useObjectUrl(blob)
  const [zoom, setZoom] = useState<'fit' | 'actual' | 'double'>('fit')
  return (
    <figure className="preview">
      <figcaption><strong>{title}</strong><div className="zoom-controls" aria-label={`${title}缩放`}>
        <button type="button" title="适合窗口" aria-label={`${title}适合窗口`} aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}><Maximize2 size={14} /></button>
        <button type="button" aria-label={`${title}1:1像素查看`} aria-pressed={zoom === 'actual'} onClick={() => setZoom('actual')}>1:1</button>
        <button type="button" aria-label={`${title}放大两倍`} aria-pressed={zoom === 'double'} onClick={() => setZoom('double')}><ZoomIn size={14} /></button>
      </div></figcaption>
      <div className={`preview-viewport checkerboard ${zoom === 'fit' ? 'fit' : 'zoomed'}`} tabIndex={0} aria-label={`${title}预览，可滚动查看细节`}>
        {url && <img src={url} alt={`${title}，${width} × ${height} 像素`} style={zoom === 'fit' ? undefined : { width: width * (zoom === 'double' ? 2 : 1), maxWidth: 'none' }} />}
      </div>
      <div className="preview-detail">{width} × {height} px <span>{detail}</span></div>
    </figure>
  )
}
