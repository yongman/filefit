import { errorMessage, message } from '../../i18n/messages'
import type { Message } from '../../i18n/messages'
import { useI18n } from '../../i18n/context'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ImagePlus, LoaderCircle, ScanText, ShieldCheck, SquarePlus, Trash2 } from 'lucide-react'
import { useObjectUrl } from '../../components/useObjectUrl'
import { formatBytes } from '../../lib/bytes'
import { loadLocalImage } from '../../lib/image'
import type { LocalImage } from '../../lib/image'
import type { ImageFormat } from '../../lib/files'
import RedactCanvas from './RedactCanvas'
import { clipRect, regionLabel } from './model'
import type { Region, RedactionStyle } from './model'
import { exportRedacted } from './render'
import './redact.css'

export default function RedactPage() {
  const { t, text } = useI18n()
  const [image, setImage] = useState<LocalImage | null>(null)
  const [regions, setRegions] = useState<Region[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [drawing, setDrawing] = useState(true)
  const [style, setStyle] = useState<RedactionStyle>('solid')
  const [format, setFormat] = useState<ImageFormat>('image/png')
  const [result, setResult] = useState<Blob | null>(null)
  const [busy, setBusy] = useState<'import' | 'export' | null>(null)
  const [recognizing, setRecognizing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [ocrMessage, setOcrMessage] = useState<Message | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const ownedImage = useRef<LocalImage | null>(null)
  const importer = useRef<AbortController | null>(null)
  const ocr = useRef<AbortController | null>(null)
  const revision = useRef(0)
  const downloadUrl = useObjectUrl(result ?? undefined)
  const active = regions.find((region) => region.id === selected)
  const enabledCount = regions.filter((region) => region.enabled).length

  const cancelOcr = useCallback(() => {
    ocr.current?.abort()
    ocr.current = null
    setRecognizing(false)
  }, [])
  const invalidate = () => { revision.current++; setResult(null); setError(null) }
  const changeRegions = (next: Region[]) => { setRegions(next); invalidate() }
  const importFile = useCallback(async (file?: File) => {
    if (!file) return
    importer.current?.abort()
    const operation = new AbortController()
    importer.current = operation
    cancelOcr()
    revision.current++
    setBusy('import'); setError(null); setResult(null); setOcrMessage(null)
    try {
      const next = await loadLocalImage(file)
      if (operation.signal.aborted) { next.canvas.width = next.canvas.height = 0; return }
      if (ownedImage.current) ownedImage.current.canvas.width = ownedImage.current.canvas.height = 0
      ownedImage.current = next
      setImage(next); setRegions([]); setSelected(null); setDrawing(true)
    } catch (error) {
      if (!operation.signal.aborted) setError(ownedImage.current
        ? message('{error} 当前仍保留「{name}」及其遮挡区域。', { error: errorMessage(error), name: ownedImage.current.name })
        : errorMessage(error))
    } finally {
      if (!operation.signal.aborted) {
        importer.current = null
        setBusy(null)
        if (fileInput.current) fileInput.current.value = ''
      }
    }
  }, [cancelOcr])

  useEffect(() => {
    const ownedRevision = revision
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (!files.length) return
      event.preventDefault()
      void importFile(files[0])
    }
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('paste', paste)
      importer.current?.abort()
      ocr.current?.abort()
      ownedRevision.current++
      if (ownedImage.current) ownedImage.current.canvas.width = ownedImage.current.canvas.height = 0
    }
  }, [importFile])

  const recognize = async () => {
    if (!image || ocr.current) return
    const operation = new AbortController()
    ocr.current = operation
    setRecognizing(true); setProgress(0); setOcrMessage(null)
    try {
      const { recognizeLocal } = await import('./ocr')
      operation.signal.throwIfAborted()
      const candidates = await recognizeLocal(image.canvas, operation.signal, (value) => { if (!operation.signal.aborted) setProgress(value) })
      if (operation.signal.aborted) return
      const additions: Region[] = candidates.map((candidate) => ({ ...candidate, id: crypto.randomUUID(), enabled: true, style: 'solid' }))
      // Preserve edits made while OCR was running; repeated scans do not
      // duplicate already present geometry.
      setRegions((current) => [...current, ...additions.filter((candidate) => !current.some((region) =>
        region.kind === candidate.kind && Math.abs(region.x - candidate.x) < 5 && Math.abs(region.y - candidate.y) < 5 &&
        Math.abs(region.width - candidate.width) < 5 && Math.abs(region.height - candidate.height) < 5))])
      invalidate()
      setOcrMessage(candidates.length
        ? message('识别完成，发现 {count} 处疑似手机号或邮箱。请逐一核对、微调或取消。', { count: candidates.length })
        : message('未发现疑似手机号或邮箱，这不代表没有敏感信息。请继续手动核对。'))
    } catch {
      if (!operation.signal.aborted) setOcrMessage(message('本地识别暂不可用（离线、模型加载失败或超时）。请继续手动遮挡。'))
    } finally {
      if (!operation.signal.aborted) { ocr.current = null; setRecognizing(false) }
    }
  }
  const addRegion = () => {
    if (!image) return
    const region: Region = {
      ...clipRect({ x: image.width * .25, y: image.height * .4, width: image.width * .5, height: Math.max(8, image.height * .15) }, image.width, image.height),
      id: crypto.randomUUID(), enabled: true, kind: 'manual', style,
    }
    changeRegions([...regions, region]); setSelected(region.id); setDrawing(false)
  }
  const editActive = (edit: Partial<Region>) => {
    if (!active || !image) return
    const next = { ...active, ...edit }
    changeRegions(regions.map((region) => region.id === active.id ? { ...next, ...clipRect(next, image.width, image.height) } : region))
  }
  const generate = async () => {
    if (!image || busy) return
    const version = revision.current
    setBusy('export'); setError(null); setResult(null)
    try {
      const output = await exportRedacted(image.canvas, regions, format)
      if (version === revision.current) setResult(output)
    } catch (error) {
      if (version === revision.current) setError(message('导出失败：{error}', { error: errorMessage(error) }))
    } finally { if (!importer.current) setBusy(null) }
  }

  return <>
    <section className="intro"><div><h1>{t('分享截图，先遮住隐私。')}</h1><p>{t('手机号、邮箱、订单号。在自己的设备上，遮好再分享。')}</p></div></section>
    <div className="notice warning redact-warning" role="note"><strong>{t('自动识别可能存在漏项，导出前请人工核对。')}</strong><p>{t('订单号目前支持手动遮挡。建议用纯色块遮住完整信息；马赛克仍可能保留轮廓，请检查可读性。')}</p></div>
    <div className="workspace redact-workspace">
      <section className={`image-panel ${dragging ? 'redact-dragging' : ''}`} aria-labelledby="redact-heading"
        onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true) } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(false); void importFile(event.dataTransfer.files[0]) } }}>
        <div className="panel-heading"><h2 id="redact-heading"><span className="step-number">01</span>{t('导入与遮挡')}</h2>
          {image && <button className="text-button" onClick={() => fileInput.current?.click()}>{t('更换截图')}</button>}</div>
        <input ref={fileInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" aria-label={t('选择 JPG 或 PNG 截图')}
          onChange={(event) => void importFile(event.target.files?.[0])} />
        {!image ? <div className={`dropzone ${dragging ? 'dragging' : ''}`}>
          <div className="upload-symbol"><ShieldCheck size={32} strokeWidth={1.5} /></div>
          <h3>{t('把截图拖到这里')}</h3><p>{t('也可直接按 Ctrl+V / Cmd+V 粘贴截图')}</p>
          <button className="primary" disabled={busy === 'import'} onClick={() => fileInput.current?.click()}><ImagePlus size={17} />{t('选择截图')}</button>
          <span className="dropzone-note">{t('JPG / PNG · 单张处理 · 不上传文件')}</span>
        </div> : <>
          <div className="file-line"><span title={image.name}>{image.name}</span><span>{image.width} × {image.height} px</span></div>
          <div className="redact-toolbar">
            <button aria-pressed={drawing} onClick={() => { setDrawing(!drawing); setSelected(null) }}><SquarePlus size={15} />{t('框选新区域')}</button>
            <button onClick={addRegion}>{t('添加遮挡框')}</button>
            <button disabled={!regions.length} onClick={() => { changeRegions([]); setSelected(null); setDrawing(true) }}><Trash2 size={14} />{t('清空遮挡')}</button>
          </div>
          <RedactCanvas source={image.canvas} regions={regions} selected={selected} drawing={drawing} style={style}
            onSelect={setSelected} onChange={changeRegions} onDrawn={() => setDrawing(false)} />
          <p className="field-help">{t('框选、拖动或调整四角；也可在右侧输入坐标。选中框后按方向键微调（Shift 加速），Delete 删除。')}</p>
        </>}
        {busy === 'import' && <p className="redact-status" role="status"><LoaderCircle className="spinner" size={16} />{t('正在读取截图…')}</p>}
        {error && <p className="notice error" role="alert">{text(error)}</p>}
        <div className="local-note"><ShieldCheck size={18} /><div><strong>{t('截图和识别文本，只留在你的设备。')}</strong><p>{t('导出将遮挡写入图片像素，并移除源图元数据。关闭页面后不保存本次内容。')}</p></div></div>
      </section>
      <section className="settings-panel" aria-labelledby="redact-settings">
        <div className="panel-heading"><h2 id="redact-settings"><span className="step-number">02</span>{t('核对与导出')}</h2></div>
        <fieldset><legend>{active ? t('当前区域的遮挡样式') : t('新区域的遮挡样式')}</legend>
          <div className="format-options">{([['solid', '纯色块', '推荐 · 完全覆盖'], ['pixelate', '马赛克', '像素化 · 需核对轮廓']] as const).map(([value, label, help]) =>
            <button key={value} aria-pressed={(active?.style ?? style) === value} onClick={() => { setStyle(value); if (active) editActive({ style: value }) }}><strong>{t(label)}</strong><span>{t(help)}</span></button>)}</div>
        </fieldset>
        <div className="redact-ocr">
          <button disabled={!image || busy === 'import' || recognizing} onClick={() => void recognize()}><ScanText size={16} />{recognizing ? t('本地识别中 {progress}%', { progress }) : t('本地识别手机号 / 邮箱')}</button>
          {recognizing && <><p className="field-help" role="status">{t('正在本机加载模型或识别，可继续手动编辑与导出。')}</p><button className="text-button" onClick={() => { cancelOcr(); setOcrMessage(message('已取消识别，可继续手动遮挡。')) }}>{t('取消识别')}</button></>}
          <p className="field-help">{t('可选。首次按需加载本站的中英文模型；离线或加载失败时可继续手动遮挡。')}</p>
          {ocrMessage && <p className="notice" role="status">{text(ocrMessage)}</p>}
        </div>
        <div className="redact-regions-heading"><strong>{t('遮挡区域 · {enabled} / {total} 已启用', { enabled: enabledCount, total: regions.length })}</strong></div>
        {!regions.length && <p className="field-help">{t('在截图上框选，或点击「添加遮挡框」。无需等待识别。')}</p>}
        <ol className="redact-region-list">{regions.map((region, index) => <li key={region.id} className={selected === region.id ? 'selected' : ''}>
          <input type="checkbox" checked={region.enabled} aria-label={t('启用区域 {index}', { index: index + 1 })} onChange={(event) => changeRegions(regions.map((item) => item.id === region.id ? { ...item, enabled: event.target.checked } : item))} />
          <button aria-pressed={selected === region.id} onClick={() => { setSelected(region.id); setDrawing(false) }}>{index + 1}. {t(regionLabel(region.kind))}</button>
          <button aria-label={t('删除区域 {index}', { index: index + 1 })} onClick={() => { changeRegions(regions.filter((item) => item.id !== region.id)); if (selected === region.id) setSelected(null) }}><Trash2 size={14} /></button>
        </li>)}</ol>
        {active && image && <fieldset className="redact-coordinates"><legend>{t('选中区域坐标（px）')}</legend>
          {([['x', '左侧', image.width - 1], ['y', '顶部', image.height - 1], ['width', '宽度', image.width - active.x], ['height', '高度', image.height - active.y]] as const).map(([key, label, max]) =>
            <label key={key}>{t(label)}<input type="number" min={key === 'width' || key === 'height' ? 1 : 0} max={max} step={1} value={active[key]}
              onChange={(event) => {
                if (!event.target.value) return
                const value = Number(event.target.value)
                if (Number.isFinite(value)) editActive({ [key]: Math.max(key === 'width' || key === 'height' ? 1 : 0, Math.min(max, value)) })
              }} /></label>)}
        </fieldset>}
        <fieldset className="redact-output"><legend>{t('导出格式')}</legend><div className="format-options">
          <button aria-pressed={format === 'image/png'} onClick={() => { setFormat('image/png'); invalidate() }}><strong>PNG</strong><span>{t('无损 · 保留透明度')}</span></button>
          <button aria-pressed={format === 'image/jpeg'} onClick={() => { setFormat('image/jpeg'); invalidate() }}><strong>JPG</strong><span>{t('透明区域填充白色')}</span></button>
        </div></fieldset>
        <p className="field-help">{t('将 {count} 处启用区域写入新图片像素。不包含可移除遮挡的图层或源图元数据。', { count: enabledCount })}</p>
        <button className="primary compress-button" disabled={!image || !!busy} onClick={() => void generate()}>
          {busy === 'export' ? <LoaderCircle size={17} className="spinner" /> : <ShieldCheck size={17} />}{busy === 'export' ? t('正在生成…') : t('生成已遮挡图片')}
        </button>
        {result && <div className="result-summary" role="status"><strong className="success-line">{t('已生成新图片 · {size}', { size: formatBytes(result.size) })}</strong><p>{t('请检查下方成品，再下载分享。当前启用 {count} 处遮挡。', { count: enabledCount })}</p>
          {downloadUrl && <img className="redact-result" src={downloadUrl} alt={t('导出成品预览，遮挡已写入像素')} />}
          <a className="primary download-button" href={downloadUrl || undefined} aria-disabled={!downloadUrl} download={`redacted-filefit.${format === 'image/png' ? 'png' : 'jpg'}`}
            onClick={(event) => { if (!downloadUrl) event.preventDefault() }}><ArrowDownToLine size={17} />{t('下载已遮挡图片')}</a></div>}
      </section>
    </div>
    <section className="how-it-works" aria-label={t('使用方法')}>
      <div><span>01</span><div><h3>{t('粘贴或导入一张截图')}</h3><p>{t('JPG / PNG，只在当前设备上处理。')}</p></div></div>
      <div><span>02</span><div><h3>{t('框住所有敏感信息')}</h3><p>{t('可选本地识别辅助标注，逐个核对和调整。')}</p></div></div>
      <div><span>03</span><div><h3>{t('检查成品，再下载')}</h3><p>{t('遮挡直接写入像素，生成全新图片。')}</p></div></div>
    </section>
  </>
}
