import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { clipRect, moveRect, regionLabel } from './model'
import type { Rect, Region, RedactionStyle } from './model'
import { drawRedacted } from './render'

type Point = { x: number; y: number }
type Gesture = { pointer: number; start: Point; original: Region; mode: 'draw' | 'move' | 'resize'; corner?: string }

export default function RedactCanvas({ source, regions, selected, drawing, style, onSelect, onChange, onDrawn }: {
  source: HTMLCanvasElement
  regions: Region[]
  selected: string | null
  drawing: boolean
  style: RedactionStyle
  onSelect: (id: string | null) => void
  onChange: (regions: Region[]) => void
  onDrawn: () => void
}) {
  const preview = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const canvas = preview.current
    if (!canvas) return
    try {
      drawRedacted(canvas, source, regions, zoomed ? undefined : 1400)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError('')
    } catch (error) { setError((error as Error).message) }
    return () => { canvas.width = canvas.height = 0 }
  }, [source, regions, zoomed])

  const point = (event: PointerEvent): Point => {
    const bounds = stage.current!.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(source.width, (event.clientX - bounds.left) * source.width / bounds.width)),
      y: Math.max(0, Math.min(source.height, (event.clientY - bounds.top) * source.height / bounds.height)),
    }
  }
  const begin = (event: PointerEvent, region?: Region, corner?: string) => {
    if (event.button !== 0 || gesture.current) return
    if (!region && !drawing) { onSelect(null); return }
    event.preventDefault()
    event.stopPropagation()
    const start = point(event)
    if (!region || (drawing && !corner)) {
      region = { ...start, width: 0, height: 0, enabled: true, kind: 'manual', style, id: crypto.randomUUID() }
      gesture.current = { pointer: event.pointerId, start, original: region, mode: 'draw' }
      onChange([...regions, region])
    } else {
      gesture.current = { pointer: event.pointerId, start, original: region, mode: corner ? 'resize' : 'move', corner }
    }
    onSelect(region.id)
    stage.current!.setPointerCapture(event.pointerId)
  }
  const update = (event: PointerEvent) => {
    const active = gesture.current
    if (!active || event.pointerId !== active.pointer) return
    const current = point(event)
    const { start, original, mode, corner } = active
    let rect: Rect
    if (mode === 'draw') rect = clipRect({ ...start, width: current.x - start.x, height: current.y - start.y }, source.width, source.height)
    else if (mode === 'move') rect = moveRect(original, Math.round(current.x - start.x), Math.round(current.y - start.y), source.width, source.height)
    else {
      const left = corner?.includes('w') ? current.x : original.x
      const right = corner?.includes('e') ? current.x : original.x + original.width
      const top = corner?.includes('n') ? current.y : original.y
      const bottom = corner?.includes('s') ? current.y : original.y + original.height
      rect = clipRect({ x: left, y: top, width: right - left, height: bottom - top }, source.width, source.height)
    }
    onChange(regions.map((region) => region.id === original.id ? { ...region, ...rect } : region))
  }
  const finish = (event: PointerEvent, cancelled = false) => {
    const active = gesture.current
    if (!active || event.pointerId !== active.pointer) return
    gesture.current = null
    if (stage.current?.hasPointerCapture(event.pointerId)) stage.current.releasePointerCapture(event.pointerId)
    const region = regions.find((region) => region.id === active.original.id)
    if (cancelled || !region || region.width < 2 || region.height < 2) {
      onChange(active.mode === 'draw' ? regions.filter((region) => region.id !== active.original.id) : regions.map((region) => region.id === active.original.id ? active.original : region))
      onSelect(active.mode === 'draw' ? null : active.original.id)
    } else if (active.mode === 'draw') onDrawn()
  }

  return <>
    <div className="redact-preview-tools"><span>{drawing ? '在截图上拖动，框住敏感信息' : '拖动框和四角调整；空白处可滚动画布'}</span>
      <button aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>{zoomed ? '适应窗口' : '1:1 查看'}</button></div>
    <div className={`redact-viewport checkerboard ${zoomed ? 'actual-size' : ''}`}>
      <div ref={stage} className={`redact-stage ${drawing ? 'is-drawing' : ''}`} style={{ width: zoomed ? source.width : '100%', aspectRatio: `${source.width}/${source.height}` }}
        role="group" aria-label="截图遮挡画布"
        onPointerDown={(event) => begin(event)} onPointerMove={update} onPointerUp={(event) => finish(event)} onPointerCancel={(event) => finish(event, true)}>
        <canvas ref={preview} role="img" aria-label={`遮挡预览，${source.width} × ${source.height} 像素`} />
        {/* eslint-disable-next-line react-hooks/refs -- These pointer handlers read refs only when an event is dispatched. */}
        {regions.map((region, index) => <div key={region.id} className={`redact-box ${selected === region.id ? 'selected' : ''} ${region.enabled ? '' : 'inactive'}`}
          role="button" tabIndex={0} aria-label={`选择区域 ${index + 1}：${regionLabel(region.kind)}`} aria-pressed={selected === region.id}
          style={{ left: `${region.x / source.width * 100}%`, top: `${region.y / source.height * 100}%`, width: `${region.width / source.width * 100}%`, height: `${region.height / source.height * 100}%` }}
          onPointerDown={(event) => begin(event, region)}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(region.id) }
            const delta = event.shiftKey ? 10 : 1
            const moves: Record<string, [number, number]> = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] }
            if (moves[event.key]) {
              event.preventDefault()
              onChange(regions.map((item) => item.id === region.id ? { ...item, ...moveRect(item, ...moves[event.key], source.width, source.height) } : item))
            }
            if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onChange(regions.filter((item) => item.id !== region.id)); onSelect(null) }
          }}>
          <span className="redact-box-number">{index + 1}</span>
          {selected === region.id && ['nw', 'ne', 'sw', 'se'].map((corner) => <span key={corner} className={`redact-handle ${corner}`} aria-hidden="true" onPointerDown={(event) => begin(event, region, corner)} />)}
        </div>)}
      </div>
    </div>
    {error && <p className="field-error" role="alert">预览失败：{error}</p>}
  </>
}
