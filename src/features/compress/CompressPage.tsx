import { errorMessage, message } from '../../i18n/messages'
import type { Message } from '../../i18n/messages'
import { useI18n } from '../../i18n/context'
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUpRight, Check, CheckCircle2, ImagePlus, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import ImagePreview from '../../components/ImagePreview'
import { useObjectUrl } from '../../components/useObjectUrl'
import { KB, MB, formatBytes, toBytes, withinLimit } from '../../lib/bytes'
import type { SizeUnit } from '../../lib/bytes'
import { downloadName, needsBackground } from '../../lib/files'
import type { ImageFormat } from '../../lib/files'
import { loadLocalImage } from '../../lib/image'
import type { LocalImage } from '../../lib/image'
import type { CompressionResult } from '../../lib/compression'
import { compressLocalImage } from '../../lib/browser-compression'
import { href } from '../../routes'

const copy = {
  default: { title: '让图片大小，刚刚好。', description: '报名照片、网申材料、日常分享。把图片压到需要的大小，安心提交。' },
  '200kb': { title: '图片压到 200 KB。', description: '为报名和网申准备。预选 200 KB 上限，优先保留原图尺寸。' },
  png: { title: 'PNG 转 JPG，轻松一点。', description: '把 PNG 变成更轻巧的 JPG。透明区域会填入你选择的背景色。' },
} as const

export default function CompressPage({ mode = 'default' }: { mode?: keyof typeof copy }) {
  const { t, text } = useI18n()
  const [image, setImage] = useState<LocalImage | null>(null)
  const [format, setFormat] = useState<ImageFormat>('image/jpeg')
  const [value, setValue] = useState('200')
  const [unit, setUnit] = useState<SizeUnit>('KB')
  const [background, setBackground] = useState('#ffffff')
  const [result, setResult] = useState<CompressionResult | null>(null)
  const [busy, setBusy] = useState<'import' | 'compress' | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const currentImage = useRef<LocalImage | null>(null)
  const generation = useRef(0)
  const controller = useRef<AbortController | null>(null)
  let target = 0
  let targetError: Message | null = null
  try { target = toBytes(Number(value), unit) } catch (error) { targetError = errorMessage(error) }
  const success = result?.status === 'success' && withinLimit(result.output.blob, target)
  const output = result?.output

  const downloadUrl = useObjectUrl(success ? output?.blob : undefined)
  useEffect(() => () => {
    generation.current++
    controller.current?.abort()
    if (currentImage.current) currentImage.current.canvas.width = currentImage.current.canvas.height = 0
  }, [])

  const invalidate = () => { setResult(null); setError(null) }
  const importFiles = async (files: FileList | File[]) => {
    if (busy || !files.length) return
    if (files.length !== 1) { setError(message('当前支持单张处理，请一次选择一张 JPG 或 PNG。')); return }
    const id = ++generation.current
    setBusy('import')
    invalidate()
    try {
      const next = await loadLocalImage(files[0])
      if (generation.current !== id) { next.canvas.width = next.canvas.height = 0; return }
      if (currentImage.current) currentImage.current.canvas.width = currentImage.current.canvas.height = 0
      currentImage.current = next
      setImage(next)
    } catch (error) {
      if (generation.current === id) {
        const failure = errorMessage(error)
        const retained = currentImage.current
        setError(retained
          ? message('{error} 当前仍保留「{name}」，可以继续压缩并下载这张图片。', { error: failure, name: retained.name })
          : failure)
      }
    } finally {
      if (generation.current === id) setBusy(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  const run = async (nextFormat = format, nextTarget = target) => {
    if (!image || busy || !nextTarget) return
    setBusy('compress')
    setError(null)
    setResult(null)
    const abort = new AbortController()
    controller.current = abort
    const id = ++generation.current
    try {
      const next = await compressLocalImage(image, nextFormat, nextTarget, background, abort.signal)
      if (id === generation.current) setResult(next)
    } catch (error) {
      if (id === generation.current && !abort.signal.aborted) setError(errorMessage(error))
    } finally {
      if (id === generation.current) setBusy(null)
    }
  }
  const cancel = () => {
    generation.current++
    controller.current?.abort()
    setBusy(null)
    setResult(null)
  }
  const preset = (amount: string, nextUnit: SizeUnit) => { setValue(amount); setUnit(nextUnit); invalidate() }
  const largerTarget = output ? Math.min(100 * MB, Math.ceil(output.blob.size / KB) * KB) : 500 * KB

  return (
    <>
      <section className="intro">
        <div><h1>{t(copy[mode].title)}</h1><p>{t(copy[mode].description)}</p></div>
        <div className="quick-links" aria-label={t('常用场景')}>
          <a href={href('compress-200kb')} aria-current={mode === '200kb' ? 'page' : undefined}>{t('图片压到 200 KB')}<ArrowUpRight size={14} /></a>
          <a href={href('png-to-jpg')} aria-current={mode === 'png' ? 'page' : undefined}>{t('PNG 转 JPG')}<ArrowUpRight size={14} /></a>
        </div>
      </section>
      <div className="workspace">
        <section className="image-panel" aria-labelledby="image-heading">
          <div className="panel-heading"><h2 id="image-heading"><span className="step-number">01</span>{t('选择图片')}</h2>
            {image && <button className="text-button" disabled={!!busy} onClick={() => fileInput.current?.click()}><RefreshCw size={14} />{t('更换图片')}</button>}
            <span className="subtle">JPG / PNG</span>
          </div>
          <input ref={fileInput} id="image-input" className="visually-hidden" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={!!busy} aria-label={t('选择 JPG 或 PNG 图片')}
            onChange={(event) => { if (event.target.files) void importFiles(event.target.files) }} />
          {!image ? (
            <div className={`dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); void importFiles(event.dataTransfer.files) }}>
              <div className="upload-symbol"><ImagePlus size={32} strokeWidth={1.5} /></div>
              <h3>{busy === 'import' ? t('正在读取图片…') : t('把图片拖到这里')}</h3>
              <p>{t('或从手机、电脑中选择一张图片')}</p>
              <button className="primary" disabled={!!busy} onClick={() => fileInput.current?.click()}><ImagePlus size={17} />{t('选择图片')}</button>
              <span className="dropzone-note">{t('支持 JPG、PNG · 单张处理 · 最大 100 MB')}</span>
            </div>
          ) : (
            <div className="loaded-images">
              <div className="file-line"><span title={image.name}>{image.name}</span><span>{formatBytes(image.bytes)}</span></div>
              <div className={`comparison ${output ? 'has-result' : ''}`}>
                <ImagePreview key={`original-${image.name}-${image.bytes}`} blob={image.preview} title={t('原图')} width={image.width} height={image.height} detail={image.format === 'image/jpeg' ? 'JPG' : 'PNG'} />
                {output && <ImagePreview blob={output.blob} title={success ? t('处理结果') : t('原尺寸最佳结果')} width={output.width} height={output.height} detail={formatBytes(output.blob.size)} />}
              </div>
              <p className="preview-hint">{t('点击 1:1 或放大按钮，再滚动预览检查小字。EXIF 方向已自动校正。')}</p>
            </div>
          )}
          <div className="local-note"><ShieldCheck size={18} /><div><strong>{t('你的图片，只留在你的设备。')}</strong><p>{t('预览、压缩、下载都在浏览器本地完成，不上传文件。')}</p></div></div>
        </section>
        <section className="settings-panel" aria-labelledby="settings-heading">
          <div className="panel-heading"><h2 id="settings-heading"><span className="step-number">02</span>{t('设置与导出')}</h2><SlidersHorizontal size={17} className="subtle" /></div>
          <fieldset disabled={!!busy}>
            <legend>{t('目标大小上限')}</legend>
            <div className="presets">
              {([['200', 'KB'], ['500', 'KB'], ['1', 'MB']] as const).map(([amount, nextUnit]) => (
                <button key={amount} aria-pressed={value === amount && unit === nextUnit} onClick={() => preset(amount, nextUnit)}>{amount} {nextUnit}{value === amount && unit === nextUnit && <Check size={13} />}</button>
              ))}
            </div>
            <label className="small-label" htmlFor="target-size">{t('自定义上限')}</label>
            <div className="size-input"><input id="target-size" type="number" min="0.001" step="any" value={value} aria-invalid={!!targetError} aria-describedby="byte-rule target-error"
              onChange={(event) => { setValue(event.target.value); invalidate() }} /><select aria-label={t('大小单位')} value={unit} onChange={(event) => { setUnit(event.target.value as SizeUnit); invalidate() }}><option>KB</option><option>MB</option></select></div>
            <p id="byte-rule" className="field-help">1 KB = 1024 B · 1 MB = 1024 KB</p>
            {targetError && <p id="target-error" className="field-error">{text(targetError)}</p>}
          </fieldset>
          <fieldset disabled={!!busy}>
            <legend>{t('输出格式')}</legend>
            <div className="format-options">
              <button aria-pressed={format === 'image/jpeg'} onClick={() => { setFormat('image/jpeg'); invalidate() }}><strong>JPG</strong><span>{t('照片更轻巧')}</span>{format === 'image/jpeg' && <CheckCircle2 size={17} />}</button>
              <button aria-pressed={format === 'image/png'} onClick={() => { setFormat('image/png'); invalidate() }}><strong>PNG</strong><span>{t('保留透明度')}</span>{format === 'image/png' && <CheckCircle2 size={17} />}</button>
            </div>
            <p className="field-help">{format === 'image/jpeg' ? t('优先保留原像素尺寸，自动寻找符合上限的最高质量。') : t('先无损优化，再按需减少颜色；保留每个像素的透明度。')}</p>
            {(needsBackground(image?.hasAlpha ?? false, format) || (mode === 'png' && format === 'image/jpeg')) && (
              <div className="background-setting">
                <p><strong>{t('透明区域会被背景色填充。')}</strong>{t('JPG 不支持透明度。')}</p>
                <label htmlFor="background">{t('填充背景色')}<span><input id="background" type="color" aria-label={t('填充背景色')} value={background} onChange={(event) => { setBackground(event.target.value); invalidate() }} />{background.toUpperCase()}</span></label>
              </div>
            )}
          </fieldset>
          <div className="size-policy"><Check size={15} /><span>{t('优先保留原尺寸，缩小像素前由你确认。')}</span></div>
          <button className="primary compress-button" disabled={!image || !!busy || !!targetError} onClick={() => void run()}>
            {busy ? <LoaderCircle size={18} className="spinner" /> : <ArrowDown size={18} />}
            {busy === 'import' ? t('正在读取图片') : busy === 'compress' ? t('正在本地压缩…') : t('压缩图片')}
          </button>
          {busy === 'compress' && <button className="text-button cancel" onClick={cancel}>{t('取消处理')}</button>}
          {!image && <p className="button-help">{t('先选择一张图片，就可以开始了')}</p>}
          {error && <div className="notice error" role="alert">{text(error)}</div>}
          {result?.status === 'over-limit' && (
            <div className="notice warning" role="status">
              <strong>{t('原尺寸未达标')}</strong><p>{text(result.reason)}</p>
              <p>{t('实际')} {formatBytes(result.output.blob.size)}<br />{t('上限')} {formatBytes(target)}</p>
              {result.suggestion && <div className="resize-proposal">
                <strong>{t('建议缩小像素尺寸')}</strong><p>{image?.width} × {image?.height} <ArrowRight size={13} /> {result.suggestion.width} × {result.suggestion.height} px</p>
                <p>{t('预计成品：{size}。小字可能变得不清晰，接受后请放大检查。', { size: formatBytes(result.suggestion.blob.size) })}</p>
                <button onClick={() => { if (result.suggestion && withinLimit(result.suggestion.blob, target)) setResult({ status: 'success', output: result.suggestion, resized: true }) }}>{t('接受缩小尺寸')}</button>
              </div>}
              <div className="recovery-actions">
                {format === 'image/png' && <button onClick={() => { setFormat('image/jpeg'); invalidate(); void run('image/jpeg') }}>{t('改用 JPG 再试')}</button>}
                <button disabled={largerTarget <= target} onClick={() => { setValue(String(largerTarget / KB)); setUnit('KB'); invalidate(); void run(format, largerTarget) }}>{t('提高上限至 {size} KB 再试', { size: Math.round(largerTarget / KB) })}</button>
              </div>
            </div>
          )}
          {success && output && <div className="result-summary" role="status">
            <div className="success-line"><CheckCircle2 size={19} /><strong>{t('已达标，可以下载')}</strong></div>
            <p>{formatBytes(output.blob.size)}<span> ≤ {formatBytes(target)}</span></p>
            <p>{format === 'image/jpeg' ? 'JPG' : 'PNG'} · {output.width} × {output.height} px{output.quality ? t(' · 质量 {quality}%', { quality: Math.round(output.quality * 100) }) : ''}</p>
            {result?.status === 'success' && result.resized && <p>{t('已按你的确认缩小尺寸，请在左侧放大检查清晰度。')}</p>}
            <a className="primary download-button" href={downloadUrl || undefined} download={downloadName(image?.name ?? 'image', format)} aria-disabled={!downloadUrl} onClick={(event) => { if (!downloadUrl) event.preventDefault() }}><ArrowDownToLine size={17} />{t('下载图片')}</a>
          </div>}
        </section>
      </div>
      <section className="how-it-works" aria-label={t('使用方法')}>
        <div><span>01</span><div><h3>{t('放入你的图片')}</h3><p>{t('照片、截图或提交材料，一次一张。')}</p></div></div>
        <div><span>02</span><div><h3>{t('设好大小上限')}</h3><p>{t('按实际字节校验，达标才可下载。')}</p></div></div>
        <div><span>03</span><div><h3>{t('检查清楚再下载')}</h3><p>{t('放大看小字，让大小与清晰度都合适。')}</p></div></div>
      </section>
      <p className="privacy-bottom"><LockKeyhole size={14} />{t('无账户、无云端存储。关闭页面后，本次图片不会被保存。')}</p>
    </>
  )
}
