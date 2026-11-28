import { errorMessage } from '../../i18n/messages'
import type { Message } from '../../i18n/messages'
import { useI18n } from '../../i18n/context'
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, GripVertical, RotateCcw, RotateCw, Scissors, Trash2 } from 'lucide-react'
import { cropMaximum, photoGeometry } from './model'
import type { Crop, PdfPhoto } from './model'
import { drawPhoto } from './render'

const edges = [['top', '上'], ['right', '右'], ['bottom', '下'], ['left', '左']] as const

export default function PhotoCard({ photo, index, count, disabled, maxEdge, onRotate, onCrop, onReset, onMove, onDelete, onDrop }: {
  photo: PdfPhoto
  index: number
  count: number
  disabled: boolean
  maxEdge?: number
  onRotate: (direction: 1 | -1) => void
  onCrop: (edge: keyof Crop, value: number) => void
  onReset: () => void
  onMove: (to: number) => void
  onDelete: () => void
  onDrop: (id: string) => void
}) {
  const { t, text } = useI18n()
  const preview = useRef<HTMLCanvasElement>(null)
  const [cropping, setCropping] = useState(false)
  const [error, setError] = useState<Message | null>(null)
  const geometry = photoGeometry(photo, maxEdge)
  useEffect(() => {
    const canvas = preview.current
    if (!canvas) return
    try {
      drawPhoto(canvas, photo, Math.min(720, maxEdge ?? 720))
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(null)
    } catch (error) { setError(errorMessage(error)) }
    return () => { canvas.width = canvas.height = 0 }
  }, [photo, maxEdge])

  return (
    <li className="pdf-photo" aria-label={t('第 {page} 页：{name}', { page: index + 1, name: photo.name })} data-photo-id={photo.id}
      onDragOver={(event) => { if (!disabled && event.dataTransfer.types.includes('application/x-filefit-page')) event.preventDefault() }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('application/x-filefit-page')) return
        event.preventDefault()
        event.stopPropagation()
        if (!disabled) onDrop(event.dataTransfer.getData('application/x-filefit-page'))
      }}>
      <div className="pdf-photo-heading">
        <button className="pdf-drag" draggable={!disabled} disabled={disabled} aria-label={t('拖动第 {page} 页排序', { page: index + 1 })} title={t('拖动排序，也可使用上移和下移按钮')}
          onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-filefit-page', photo.id) }}>
          <GripVertical size={16} />
        </button>
        <span className="pdf-page-number">{String(index + 1).padStart(2, '0')}</span>
        <strong title={photo.name}>{photo.name}</strong>
        <button disabled={disabled} aria-label={t('删除第 {page} 页', { page: index + 1 })} onClick={onDelete}><Trash2 size={15} /></button>
      </div>
      <figure className="pdf-photo-preview">
        <canvas ref={preview} role="img" aria-label={t('第 {page} 页预览，{width} × {height} 像素', { page: index + 1, width: geometry.width, height: geometry.height })} />
        <figcaption>{geometry.width} × {geometry.height} px · {geometry.width > geometry.height ? t('横向') : t('纵向')} · {photo.rotation * 90}°</figcaption>
      </figure>
      {error && <p className="field-error" role="alert">{text(error)}</p>}
      <div className="pdf-photo-actions">
        <button disabled={disabled || index === 0} aria-label={t('上移第 {page} 页', { page: index + 1 })} onClick={() => onMove(index - 1)}><ArrowUp size={14} />{t('上移')}</button>
        <button disabled={disabled || index === count - 1} aria-label={t('下移第 {page} 页', { page: index + 1 })} onClick={() => onMove(index + 1)}><ArrowDown size={14} />{t('下移')}</button>
        <button disabled={disabled} aria-label={t('第 {page} 页逆时针旋转 90 度', { page: index + 1 })} onClick={() => onRotate(-1)}><RotateCcw size={15} /></button>
        <button disabled={disabled} aria-label={t('第 {page} 页顺时针旋转 90 度', { page: index + 1 })} onClick={() => onRotate(1)}><RotateCw size={15} /></button>
        <button disabled={disabled} aria-expanded={cropping} aria-controls={`crop-${photo.id}`} onClick={() => setCropping(!cropping)}><Scissors size={14} />{t('裁边')}</button>
      </div>
      {cropping && <fieldset className="pdf-crop" id={`crop-${photo.id}`} disabled={disabled}>
        <legend>{t('裁去边距（px）')}</legend>
        <p>{t('相对于当前朝向。拖动滑块，预览实时更新。')}</p>
        {edges.map(([edge, label]) => <div className="pdf-crop-edge" key={edge}>
          <label htmlFor={`${photo.id}-${edge}`}>{t(label)}</label>
          <input id={`${photo.id}-${edge}`} type="range" min={0} max={cropMaximum(photo, edge)} step={1} value={photo.crop[edge]}
            aria-label={t('第 {page} 页{edge}边裁去像素', { page: index + 1, edge: t(label) })} onChange={(event) => onCrop(edge, Number(event.target.value))} />
          <output htmlFor={`${photo.id}-${edge}`}>{photo.crop[edge]} px</output>
        </div>)}
        <button onClick={onReset}>{t('重置裁边')}</button>
      </fieldset>}
    </li>
  )
}
