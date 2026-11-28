import { errorMessage, message } from '../../i18n/messages'
import type { Message } from '../../i18n/messages'
import { useI18n } from '../../i18n/context'
import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, CheckCircle2, FilePlus2, ImagePlus, LoaderCircle, LockKeyhole, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useObjectUrl } from '../../components/useObjectUrl'
import { formatBytes, toBytes } from '../../lib/bytes'
import type { SizeUnit } from '../../lib/bytes'
import { loadLocalImage } from '../../lib/image'
import PhotoCard from './PhotoCard'
import { EMPTY_CROP, MAX_PAGES, MAX_TOTAL_PIXELS, moveItem, rotatePhoto, setCrop } from './model'
import type { PdfPhoto } from './model'
import { assemblePdf, checkPdfSize } from './pdf'
import type { PdfResult } from './pdf'
import { encodePhoto } from './render'
import './pdf.css'

export default function PdfPage() {
  const { t, text } = useI18n()
  const [photos, setPhotos] = useState<PdfPhoto[]>([])
  const [quality, setQuality] = useState(85)
  const [allowResize, setAllowResize] = useState(false)
  const [maxEdge, setMaxEdge] = useState(1600)
  const [limitEnabled, setLimitEnabled] = useState(false)
  const [value, setValue] = useState('5')
  const [unit, setUnit] = useState<SizeUnit>('MB')
  const [result, setResult] = useState<PdfResult | null>(null)
  const [busy, setBusy] = useState<'import' | 'generate' | null>(null)
  const [progress, setProgress] = useState<Message | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [importErrors, setImportErrors] = useState<Message[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const pagesHeading = useRef<HTMLHeadingElement>(null)
  const canvases = useRef(new Map<string, HTMLCanvasElement>())
  const operation = useRef<AbortController | null>(null)
  let target: number | undefined
  let targetError: Message | null = null
  if (limitEnabled) {
    try { target = toBytes(Number(value), unit) } catch (error) { targetError = errorMessage(error) }
  }
  const sizeCheck = result && !targetError ? checkPdfSize(result.blob, target) : null
  const canDownload = !!sizeCheck && sizeCheck.status !== 'over-limit'
  const downloadUrl = useObjectUrl(canDownload ? result?.blob : undefined)

  useEffect(() => {
    const ownedCanvases = canvases.current
    return () => {
      operation.current?.abort()
      for (const canvas of ownedCanvases.values()) canvas.width = canvas.height = 0
      ownedCanvases.clear()
    }
  }, [])

  const invalidate = () => { setResult(null); setError(null) }
  const updatePhotos = (next: PdfPhoto[]) => { setPhotos(next); invalidate() }
  const release = (photo: PdfPhoto) => {
    photo.canvas.width = photo.canvas.height = 0
    canvases.current.delete(photo.id)
  }
  const importFiles = async (files: FileList | File[]) => {
    if (operation.current || !files.length) return
    const abort = new AbortController()
    operation.current = abort
    setBusy('import')
    invalidate()
    setImportErrors([])
    const next = [...photos]
    const failures: Message[] = []
    let pixels = next.reduce((sum, photo) => sum + photo.width * photo.height, 0)
    try {
      for (const [index, file] of Array.from(files).entries()) {
        abort.signal.throwIfAborted()
        setProgress(message('正在读取 {done} / {total} 张', { done: index + 1, total: files.length }))
        if (next.length >= MAX_PAGES) {
          failures.push(message('最多整理 {max} 页，其余 {remaining} 个文件未导入。请先删除部分页面。', { max: MAX_PAGES, remaining: files.length - index }))
          break
        }
        try {
          const image = await loadLocalImage(file)
          if (abort.signal.aborted) { image.canvas.width = image.canvas.height = 0; return }
          if (pixels + image.width * image.height > MAX_TOTAL_PIXELS) {
            image.canvas.width = image.canvas.height = 0
            failures.push(message('{name}：本次照片合计超过 6400 万像素。请先缩小照片或减少页数。', { name: file.name }))
            continue
          }
          const photo: PdfPhoto = { id: crypto.randomUUID(), name: image.name, canvas: image.canvas, width: image.width, height: image.height, rotation: 0, crop: { ...EMPTY_CROP } }
          canvases.current.set(photo.id, photo.canvas)
          pixels += photo.width * photo.height
          next.push(photo)
          setPhotos([...next])
        } catch (error) {
          if (abort.signal.aborted) return
          failures.push(message('{name}：{error}', { name: file.name, error: errorMessage(error) }))
        }
      }
      if (!abort.signal.aborted) setImportErrors(failures)
    } finally {
      if (!abort.signal.aborted) {
        operation.current = null
        setBusy(null)
        setProgress(null)
        if (fileInput.current) fileInput.current.value = ''
      }
    }
  }

  const generate = async (nextPhotos = photos, nextQuality = quality, resize = allowResize, edge = maxEdge) => {
    if (operation.current || !nextPhotos.length || targetError) return
    const abort = new AbortController()
    operation.current = abort
    setBusy('generate')
    setProgress(message('正在生成 {done} / {total} 页', { done: 0, total: nextPhotos.length }))
    invalidate()
    try {
      const next = await assemblePdf(nextPhotos.length, (index) => encodePhoto(nextPhotos[index], nextQuality / 100, resize ? edge : undefined), {
        signal: abort.signal,
        onProgress: (done) => { if (!abort.signal.aborted) setProgress(message('正在生成 {done} / {total} 页', { done, total: nextPhotos.length })) },
      })
      if (!abort.signal.aborted) setResult(next)
    } catch (error) {
      if (!abort.signal.aborted) setError(message('PDF 生成失败：{error} 可尝试降低质量、允许缩小尺寸或减少页数。', { error: errorMessage(error) }))
    } finally {
      if (!abort.signal.aborted) {
        operation.current = null
        setBusy(null)
        setProgress(null)
      }
    }
  }
  const cancel = () => {
    operation.current?.abort()
    operation.current = null
    setBusy(null)
    setProgress(null)
  }
  const edit = (index: number, next: PdfPhoto) => updatePhotos(photos.map((photo, i) => i === index ? next : photo))
  const reorder = (from: number, to: number) => updatePhotos(moveItem(photos, from, to))
  const preset = (amount: string, nextUnit: SizeUnit) => { setValue(amount); setUnit(nextUnit); invalidate() }

  return (
    <>
      <section className="intro">
        <div><h1>{t('把照片，整理成一份 PDF。')}</h1><p>{t('报名材料、报销票据、课堂笔记。排好顺序，裁去多余，安心提交。')}</p></div>
      </section>
      <div className="workspace pdf-workspace">
        <section className="image-panel" aria-labelledby="pages-heading" aria-busy={busy === 'import'}
          onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); if (!busy) setDragging(true) } }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
          onDrop={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(false); void importFiles(event.dataTransfer.files) } }}>
          <div className="panel-heading"><h2 id="pages-heading" ref={pagesHeading} tabIndex={-1}><span className="step-number">01</span>{t('整理照片')}<span className="pdf-count">{t('{count} 页', { count: photos.length })}</span></h2>
            {!!photos.length && <button className="text-button" disabled={!!busy} onClick={() => { photos.forEach(release); updatePhotos([]); setImportErrors([]) }}>{t('清空列表')}</button>}
          </div>
          <input ref={fileInput} className="visually-hidden" type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={!!busy}
            aria-label={t('选择多张 JPG 或 PNG 照片')} onChange={(event) => { if (event.target.files) void importFiles(event.target.files) }} />
          {!photos.length ? (
            <div className={`dropzone ${dragging ? 'dragging' : ''}`}>
              <div className="upload-symbol"><FilePlus2 size={32} strokeWidth={1.5} /></div>
              <h3>{t('把多张照片拖到这里')}</h3><p>{t('横图、竖图都可以，每张照片成为一页')}</p>
              <button className="primary" disabled={!!busy} onClick={() => fileInput.current?.click()}><ImagePlus size={17} />{t('选择多张照片')}</button>
              <span className="dropzone-note">{t('JPG / PNG · 最多 50 页 · 合计 6400 万像素')}</span>
            </div>
          ) : <>
            <p className="pdf-sort-help">{t('拖动页码旁的手柄排序，或使用上移 / 下移。EXIF 方向已自动校正。')}</p>
            <ol className={`pdf-photo-list ${dragging ? 'dragging' : ''}`}>
              {photos.map((photo, index) => <PhotoCard key={photo.id} photo={photo} index={index} count={photos.length} disabled={!!busy}
                maxEdge={allowResize ? maxEdge : undefined}
                onRotate={(direction) => edit(index, rotatePhoto(photo, direction))}
                onCrop={(edge, value) => edit(index, setCrop(photo, edge, value))}
                onReset={() => edit(index, { ...photo, crop: { ...EMPTY_CROP } })}
                onMove={(to) => reorder(index, to)}
                onDelete={() => { release(photo); updatePhotos(photos.filter((item) => item.id !== photo.id)) }}
                onDrop={(id) => { const from = photos.findIndex((item) => item.id === id); if (from !== -1) reorder(from, index) }} />)}
            </ol>
            <button className={`pdf-add ${dragging ? 'dragging' : ''}`} disabled={!!busy || photos.length >= MAX_PAGES} onClick={() => fileInput.current?.click()}><ImagePlus size={16} />{t('继续添加照片，也可拖入文件')}</button>
          </>}
          {busy === 'import' && <p className="pdf-progress" role="status"><LoaderCircle size={15} className="spinner" />{text(progress)}</p>}
          {!!importErrors.length && <div className="notice error" role="alert"><strong>{t('部分文件未导入，其余照片可继续整理。')}</strong><ul>{importErrors.map((message, index) => <li key={index}>{text(message)}</li>)}</ul></div>}
          <div className="local-note"><ShieldCheck size={18} /><div><strong>{t('你的照片，只留在你的设备。')}</strong><p>{t('整理和生成 PDF 均在本地完成，不上传照片或文件名。')}</p></div></div>
        </section>
        <section className="settings-panel" aria-labelledby="pdf-settings">
          <div className="panel-heading"><h2 id="pdf-settings"><span className="step-number">02</span>{t('设置与导出')}</h2><SlidersHorizontal size={17} className="subtle" /></div>
          <fieldset disabled={!!busy}>
            <legend>{t('图片质量')}</legend>
            <label className="pdf-quality" htmlFor="pdf-quality"><input id="pdf-quality" type="range" aria-label={t('图片质量')} min={25} max={100} step={5} value={quality}
              onChange={(event) => { setQuality(Number(event.target.value)); invalidate() }} /><output htmlFor="pdf-quality">{quality}%</output></label>
            <p className="field-help">{t('较高质量适合小字材料，较低质量可减小文件。透明区域填充白色。')}</p>
          </fieldset>
          <fieldset disabled={!!busy}>
            <legend>{t('像素尺寸')}</legend>
            <label className="pdf-checkbox"><input type="checkbox" checked={allowResize} onChange={(event) => { setAllowResize(event.target.checked); invalidate() }} />{t('允许缩小像素尺寸')}</label>
            {allowResize ? <>
              <label className="small-label pdf-edge-label" htmlFor="pdf-max-edge">{t('每页长边最多')}</label>
              <select id="pdf-max-edge" className="pdf-select" value={maxEdge} onChange={(event) => { setMaxEdge(Number(event.target.value)); invalidate() }}>
                {[800, 1200, 1600, 2400].map((edge) => <option key={edge} value={edge}>{edge} px</option>)}
              </select>
              <p className="field-help">{t('已按你的选择缩小；每页下方显示导出像素尺寸。请检查小字清晰度。')}</p>
            </> : <p className="field-help">{t('保留裁边后的原像素尺寸，未经允许不会缩小。')}</p>}
          </fieldset>
          <fieldset disabled={!!busy}>
            <legend>{t('总大小上限')}</legend>
            <label className="pdf-checkbox"><input type="checkbox" checked={limitEnabled} onChange={(event) => { setLimitEnabled(event.target.checked); invalidate() }} />{t('启用总大小上限')}</label>
            {limitEnabled && <div className="pdf-limit">
              <div className="presets">{([['500', 'KB'], ['1', 'MB'], ['5', 'MB']] as const).map(([amount, nextUnit]) => <button key={amount}
                aria-pressed={value === amount && unit === nextUnit} onClick={() => preset(amount, nextUnit)}>{amount} {nextUnit}{value === amount && unit === nextUnit && <Check size={13} />}</button>)}</div>
              <label className="small-label" htmlFor="pdf-target">{t('自定义总大小上限')}</label>
              <div className="size-input"><input id="pdf-target" type="number" min="0.001" step="any" value={value} aria-invalid={!!targetError} aria-describedby="pdf-byte-rule pdf-target-error"
                onChange={(event) => { setValue(event.target.value); invalidate() }} /><select aria-label={t('PDF 大小单位')} value={unit} onChange={(event) => { setUnit(event.target.value as SizeUnit); invalidate() }}><option>KB</option><option>MB</option></select></div>
              {targetError && <p id="pdf-target-error" className="field-error" role="alert">{text(targetError)}</p>}
            </div>}
            <p id="pdf-byte-rule" className="field-help">{t('1 KB = 1024 B · 1 MB = 1024 KB。以最终 PDF 的实际字节数校验，上限最多 100 MB。')}</p>
          </fieldset>
          <div className="size-policy"><Check size={15} /><span>{t('一图一页 · 按预览顺序和朝向导出 · 共 {count} 页', { count: photos.length })}</span></div>
          <button className="primary compress-button" disabled={!photos.length || !!busy || !!targetError} onClick={() => void generate()}>
            {busy ? <LoaderCircle size={18} className="spinner" /> : <FilePlus2 size={18} />}{busy === 'generate' ? text(progress) : busy === 'import' ? t('正在读取照片…') : t('生成 PDF')}
          </button>
          {busy === 'generate' && <><p className="visually-hidden" role="status">{text(progress)}</p><button className="text-button cancel" onClick={cancel}>{t('取消生成')}</button></>}
          {!photos.length && <p className="button-help">{t('先选择照片，再整理和生成')}</p>}
          {error && <div className="notice error" role="alert">{text(error)}</div>}
          {result && sizeCheck && <div className={sizeCheck.status === 'over-limit' ? 'notice warning' : 'result-summary'} role="status">
            <div className={canDownload ? 'success-line' : undefined}>{canDownload && <CheckCircle2 size={19} />}<strong>{sizeCheck.status === 'over-limit' ? t('成品超出大小上限') : text(sizeCheck.message)}</strong></div>
            <p>{t('共 {count} 页 · 实际成品 {size}', { count: result.pageCount, size: formatBytes(result.blob.size) })}</p>
            {target !== undefined && <p>{t('上限')} {formatBytes(target)}</p>}
            {sizeCheck.status === 'over-limit' ? <>
              <p>{text(sizeCheck.message)}</p>
              <div className="recovery-actions">
                <button disabled={quality <= 25 || !!busy} onClick={() => { const next = Math.max(25, quality - 20); setQuality(next); void generate(photos, next) }}>{t('降低质量并重新生成')}</button>
                <button disabled={(allowResize && maxEdge <= 800) || !!busy} onClick={() => {
                  const next = allowResize ? Math.max(800, maxEdge - 400) : 1600
                  setAllowResize(true); setMaxEdge(next); void generate(photos, quality, true, next)
                }}>{t('允许缩小至长边 {edge} px 并重新生成', { edge: allowResize ? Math.max(800, maxEdge - 400) : 1600 })}</button>
                <button onClick={() => { pagesHeading.current?.focus(); pagesHeading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{t('前往页面列表，删除不需要的页')}</button>
              </div>
            </> : <a className="primary download-button" href={downloadUrl || undefined} download="photos-filefit.pdf" aria-disabled={!downloadUrl}
              onClick={(event) => { if (!downloadUrl || !result || checkPdfSize(result.blob, target).status === 'over-limit') event.preventDefault() }}><ArrowDownToLine size={17} />{t('下载 PDF')}</a>}
          </div>}
        </section>
      </div>
      <section className="how-it-works" aria-label={t('使用方法')}>
        <div><span>01</span><div><h3>{t('一次放入多张照片')}</h3><p>{t('手机和电脑均可选择，自动校正照片方向。')}</p></div></div>
        <div><span>02</span><div><h3>{t('整理好每一页')}</h3><p>{t('调整顺序、旋转、裁边，预览就是导出朝向。')}</p></div></div>
        <div><span>03</span><div><h3>{t('检查成品再下载')}</h3><p>{t('显示实际大小，启用上限后达标才可下载。')}</p></div></div>
      </section>
      <p className="privacy-bottom"><LockKeyhole size={14} />{t('无账户、无云端存储。关闭页面后，本次照片不会被保存。')}</p>
    </>
  )
}
