import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { exifSegment } from '../fixtures'

const errors = new WeakMap<Page, string[]>()
// The packaged Chinese model includes obsolete optional parameters. Tesseract
// reports these harmless compatibility warnings on stderr during initialization.
const modelWarning = /^Warning: Parameter not found: (language_model_ngram_on|segsearch_max_char_wh_ratio|language_model_ngram_space_delimited_language|language_model_use_sigmoidal_certainty|language_model_ngram_nonmatch_score|classify_integer_matcher_multiplier|assume_fixed_pitch_char_segment|allow_blob_division)$/
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('filefit.language.v1', 'zh-CN'))
  errors.set(page, [])
  page.on('pageerror', (error) => errors.get(page)!.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('Failed to load resource') && !modelWarning.test(message.text())) errors.get(page)!.push(message.text())
  })
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
})

async function screenshotFixture(page: Page, format = 'image/png') {
  return Buffer.from(await page.evaluate(async (format) => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 1100, height: 360 })
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.font = '36px Arial'
    context.fillStyle = '#111'
    context.fillText('13800138000', 40, 90)
    context.fillText('person@example.com', 40, 170)
    context.fillText('Order: AB202611280009', 40, 260)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), format, 0.96))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, format))
}
async function importScreenshot(page: Page, buffer: Buffer, name = 'private-screenshot.png', mimeType = 'image/png') {
  await page.getByLabel('选择 JPG 或 PNG 截图').setInputFiles({ name, mimeType, buffer })
  await expect(page.getByRole('button', { name: '生成已遮挡图片', exact: true })).toBeEnabled()
}
async function setRect(page: Page, rect = { x: 25, y: 45, width: 400, height: 55 }) {
  for (const [label, value] of [['左侧', rect.x], ['顶部', rect.y], ['宽度', rect.width], ['高度', rect.height]] as const) {
    await page.getByRole('spinbutton', { name: label, exact: true }).fill(String(value))
  }
}
async function exportImage(page: Page, testInfo: TestInfo) {
  await page.getByRole('button', { name: '生成已遮挡图片', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: '下载已遮挡图片' }).click()
  const file = await download
  const path = testInfo.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  return { bytes: await readFile(path), path, name: file.suggestedFilename() }
}
async function decode(page: Page, bytes: Buffer, x = 50, y = 70) {
  return page.evaluate(async ({ bytes, x, y }) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: bitmap.width, height: bitmap.height })
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const result = { width: bitmap.width, height: bitmap.height, pixel: Array.from(context.getImageData(x, y, 1, 1).data), outside: Array.from(context.getImageData(5, 5, 1, 1).data) }
    bitmap.close()
    return result
  }, { bytes: Array.from(bytes), x, y })
}
function textChunk() {
  const payload = Buffer.from('Description\0source-private-metadata')
  const chunk = Buffer.alloc(12 + payload.length)
  chunk.writeUInt32BE(payload.length)
  chunk.write('tEXt', 4)
  chunk.set(payload, 8)
  let crc = 0xffffffff
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4)
  return chunk
}

test('manual draw, move, resize, coordinates, toggles and deletion work before loading any OCR assets', async ({ page }, testInfo) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const response = await page.goto('/filefit/privacy-redact')
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/FileFit/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('分享截图，先遮住隐私。')
  await expect(page.getByText('自动识别可能存在漏项，导出前请人工核对。', { exact: true })).toBeVisible()
  await importScreenshot(page, await screenshotFixture(page))
  const stage = page.getByRole('group', { name: '截图遮挡画布' })
  const bounds = (await stage.boundingBox())!
  await page.mouse.move(bounds.x + bounds.width * .1, bounds.y + bounds.height * .1)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * .5, bounds.y + bounds.height * .3, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByLabel('启用区域 1', { exact: true })).toBeChecked()
  const x = Number(await page.getByRole('spinbutton', { name: '左侧', exact: true }).inputValue())
  const box = (await page.locator('.redact-box').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 15, box.y + box.height / 2 + 5, { steps: 5 })
  await page.mouse.up()
  expect(Number(await page.getByRole('spinbutton', { name: '左侧', exact: true }).inputValue())).toBeGreaterThan(x)
  const width = Number(await page.getByRole('spinbutton', { name: '宽度', exact: true }).inputValue())
  const handle = (await page.locator('.redact-handle.se').boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + handle.width / 2 + 15, handle.y + handle.height / 2 + 10, { steps: 5 })
  await page.mouse.up()
  expect(Number(await page.getByRole('spinbutton', { name: '宽度', exact: true }).inputValue())).toBeGreaterThan(width)
  await setRect(page)
  const region = page.getByRole('button', { name: '选择区域 1：手动遮挡', exact: true })
  await region.focus()
  await region.press('ArrowRight')
  await expect(page.getByRole('spinbutton', { name: '左侧', exact: true })).toHaveValue('26')
  await region.press('Shift+ArrowLeft')
  await expect(page.getByRole('spinbutton', { name: '左侧', exact: true })).toHaveValue('16')
  await page.mouse.click(bounds.x + bounds.width * .95, bounds.y + bounds.height * .95)
  await expect(page.locator('.redact-box')).toHaveCount(1)
  await expect(page.locator('.redact-box.selected')).toHaveCount(0)
  await page.locator('.redact-region-list').getByRole('button', { name: '1. 手动遮挡', exact: true }).click()
  await setRect(page)
  let exported = await exportImage(page, testInfo)
  expect((await decode(page, exported.bytes)).pixel).toEqual([32, 41, 57, 255])
  await page.getByLabel('启用区域 1', { exact: true }).uncheck()
  await expect(page.getByRole('link', { name: '下载已遮挡图片' })).toHaveCount(0)
  await expect(page.getByText('遮挡区域 · 0 / 1 已启用')).toBeVisible()
  await page.getByLabel('启用区域 1', { exact: true }).check()
  await page.getByRole('button', { name: '马赛克 像素化 · 需核对轮廓' }).click()
  exported = await exportImage(page, testInfo)
  expect((await decode(page, exported.bytes)).pixel).not.toEqual([32, 41, 57, 255])
  await page.getByRole('button', { name: '纯色块 推荐 · 完全覆盖' }).click()
  await exportImage(page, testInfo)
  await testInfo.attach('redact-desktop', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  await page.getByRole('button', { name: '删除区域 1', exact: true }).click()
  await expect(page.locator('.redact-box')).toHaveCount(0)
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await page.getByRole('button', { name: '清空遮挡', exact: true }).click()
  await expect(page.locator('.redact-box')).toHaveCount(0)
  expect(requests.filter((url) => /\/ocr\/|ocr\.worker|\/assets\/ocr-/.test(url))).toEqual([])
})

for (const corner of ['nw', 'ne', 'sw', 'se']) {
  for (const axis of ['horizontal', 'vertical']) {
    test(`${corner} off-center ${axis} resize preserves perpendicular coverage and exported edge pixels`, async ({ page }, testInfo) => {
      await page.goto('/filefit/privacy-redact/')
      await expect(page).toHaveTitle(/FileFit/)
      const input = Buffer.from(await page.evaluate(async () => {
        const canvas = document.createElement('canvas')
        Object.assign(canvas, { width: 1000, height: 600 })
        const context = canvas.getContext('2d')!
        context.fillStyle = '#d00090'
        context.fillRect(0, 0, canvas.width, canvas.height)
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
        return Array.from(new Uint8Array(await blob.arrayBuffer()))
      }))
      const original = { x: 100, y: 100, width: 200, height: 100 }
      await importScreenshot(page, input)
      await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
      await setRect(page, original)
      const before = await exportImage(page, testInfo)
      expect((await decode(page, input, 150, 197)).pixel).toEqual([208, 0, 144, 255])
      expect((await decode(page, before.bytes, 150, 197)).pixel).toEqual([32, 41, 57, 255])

      // Click inside the handle, toward the rectangle's interior rather than
      // on the true image-space corner. The untouched axis must not snap here.
      // Downloading scrolls the page down; restore it so invalidating the
      // result cannot clamp scrollY and move the canvas during this gesture.
      await page.evaluate(() => window.scrollTo(0, 0))
      const handle = page.locator(`.redact-handle.${corner}`)
      await handle.scrollIntoViewIfNeeded()
      const bounds = (await handle.boundingBox())!
      const start = {
        x: bounds.x + bounds.width * (corner.includes('w') ? .75 : .25),
        y: bounds.y + bounds.height * (corner.includes('n') ? .75 : .25),
      }
      const dx = axis === 'horizontal' ? (corner.includes('w') ? -30 : 30) : 0
      const dy = axis === 'vertical' ? (corner.includes('n') ? -30 : 30) : 0
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(start.x + dx, start.y + dy, { steps: 5 })
      await page.mouse.up()
      await expect(page.getByRole('link', { name: '下载已遮挡图片' })).toHaveCount(0)
      const [x, y, width, height] = await Promise.all(['左侧', '顶部', '宽度', '高度'].map(async (name) =>
        Number(await page.getByRole('spinbutton', { name, exact: true }).inputValue())))
      if (axis === 'horizontal') {
        expect.soft({ y, height }).toEqual({ y: original.y, height: original.height })
        expect(width).toBeGreaterThan(original.width)
        expect(corner.includes('w') ? x + width : x).toBe(corner.includes('w') ? 300 : 100)
      } else {
        expect.soft({ x, width }).toEqual({ x: original.x, width: original.width })
        expect(height).toBeGreaterThan(original.height)
        expect(corner.includes('n') ? y + height : y).toBe(corner.includes('n') ? 200 : 100)
      }

      const output = await exportImage(page, testInfo)
      const sample = await decode(page, output.bytes, 150, 197)
      expect([sample.width, sample.height]).toEqual([1000, 600])
      expect.soft(sample.pixel).toEqual([32, 41, 57, 255])
      expect(sample.outside).toEqual([208, 0, 144, 255])
      // Decode the downloaded PNG, checking every pixel along all four
      // original edges, not just the overlay or one interior sample.
      const exposedEdges = await page.evaluate(async ({ bytes, rect }) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
        const canvas = document.createElement('canvas')
        Object.assign(canvas, { width: bitmap.width, height: bitmap.height })
        const context = canvas.getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        bitmap.close()
        const { data } = context.getImageData(rect.x, rect.y, rect.width, rect.height)
        const exposed: { x: number; y: number; color: number[] }[] = []
        for (let y = 0; y < rect.height; y++) {
          for (let x = 0; x < rect.width; x++) {
            if (x !== 0 && x !== rect.width - 1 && y !== 0 && y !== rect.height - 1) continue
            const color = Array.from(data.slice((y * rect.width + x) * 4, (y * rect.width + x) * 4 + 4))
            if (color.some((value, i) => value !== [32, 41, 57, 255][i])) exposed.push({ x: rect.x + x, y: rect.y + y, color })
          }
        }
        return { count: exposed.length, sample: exposed.slice(0, 4) }
      }, { bytes: Array.from(output.bytes), rect: original })
      expect(exposedEdges).toEqual({ count: 0, sample: [] })
      if (corner === 'se' && axis === 'horizontal') {
        await testInfo.attach('off-center-resize-coverage', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
      }
    })
  }
}

test('cancelling an off-center resize restores the original coverage and allows the next gesture', async ({ page }) => {
  await page.goto('/filefit/privacy-redact/')
  await importScreenshot(page, await screenshotFixture(page))
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await setRect(page, { x: 100, y: 100, width: 200, height: 100 })
  await page.evaluate(() => window.scrollTo(0, 0))
  const handle = (await page.locator('.redact-handle.se').boundingBox())!
  const start = { x: handle.x + handle.width / 4, y: handle.y + handle.height / 4 }
  const drag = async () => {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 30, start.y, { steps: 5 })
  }
  await drag()
  expect(Number(await page.getByRole('spinbutton', { name: '宽度', exact: true }).inputValue())).toBeGreaterThan(200)
  const stage = page.getByRole('group', { name: '截图遮挡画布' })
  // Chromium's mouse uses pointer 1; deliver the cancellation while its real
  // pointer capture is active, then release the physical mouse button.
  await stage.dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  for (const [name, value] of [['左侧', 100], ['顶部', 100], ['宽度', 200], ['高度', 100]] as const) {
    await expect(page.getByRole('spinbutton', { name, exact: true })).toHaveValue(String(value))
  }
  expect(await stage.evaluate((element) => element.hasPointerCapture(1))).toBe(false)
  await drag()
  await page.mouse.up()
  expect(Number(await page.getByRole('spinbutton', { name: '宽度', exact: true }).inputValue())).toBeGreaterThan(200)
  await expect(page.getByRole('spinbutton', { name: '顶部', exact: true })).toHaveValue('100')
  await expect(page.getByRole('spinbutton', { name: '高度', exact: true })).toHaveValue('100')
})

test('PNG text and JPG EXIF metadata disappear and downloaded masks remain flattened when reopened', async ({ page }, testInfo) => {
  await page.goto('/filefit/privacy-redact/')
  for (const format of ['image/png', 'image/jpeg']) {
    const source = await screenshotFixture(page, format)
    const input = format === 'image/png'
      ? Buffer.concat([source.subarray(0, 33), textChunk(), source.subarray(33)])
      : Buffer.concat([source.subarray(0, 2), exifSegment(1), source.subarray(2)])
    await importScreenshot(page, input, format === 'image/png' ? 'secret.png' : 'secret.jpg', format)
    await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
    await setRect(page)
    await page.getByRole('button', { name: format === 'image/png' ? 'PNG 无损 · 保留透明度' : 'JPG 透明区域填充白色' }).click()
    const output = await exportImage(page, testInfo)
    const sample = await decode(page, output.bytes)
    expect([sample.width, sample.height]).toEqual([1100, 360])
    expect(sample.pixel.every((value, i) => Math.abs(value - [32, 41, 57, 255][i]) <= 3)).toBe(true)
    expect(sample.outside.every((value) => value >= 250)).toBe(true)
    for (const secret of ['source-private-metadata', 'tEXt', 'iTXt', 'zTXt', 'Exif', 'eXIf']) expect(output.bytes.includes(secret)).toBe(false)
    await importScreenshot(page, output.bytes, output.name, format)
    await expect(page.locator('.redact-box')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '清空遮挡', exact: true })).toBeDisabled()
    // Clearing the editor cannot undo the baked-in mask in the reimported file.
    const reopened = await exportImage(page, testInfo)
    expect((await decode(page, reopened.bytes)).pixel.every((value, i) => Math.abs(value - [32, 41, 57, 255][i]) <= 4)).toBe(true)
  }
})

test('real on-device OCR finds phone and email boxes; candidates can be disabled, edited and removed without uploads', async ({ page, context }, testInfo) => {
  const requests: { url: string; method: string; body: string | null }[] = []
  context.on('request', (request) => requests.push({ url: request.url(), method: request.method(), body: request.postData() }))
  await page.goto('/filefit/privacy-redact/')
  await importScreenshot(page, await screenshotFixture(page))
  await page.getByRole('button', { name: '本地识别手机号 / 邮箱' }).click()
  await expect(page.getByText(/识别完成，发现/)).toBeVisible({ timeout: 60000 })
  await expect(page.locator('.redact-region-list').getByRole('button', { name: /疑似手机号/ })).toHaveCount(1)
  await expect(page.locator('.redact-region-list').getByRole('button', { name: /疑似邮箱/ })).toHaveCount(1)
  await expect(page.locator('.redact-region-list li')).toHaveCount(2)
  // Translate an already-completed real OCR result and its candidate labels.
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.getByText(/Detection complete\. Possible phone numbers or emails: 2/)).toBeVisible()
  await expect(page.locator('.redact-region-list').getByRole('button', { name: /Possible phone number/ })).toHaveCount(1)
  await expect(page.locator('.redact-region-list').getByRole('button', { name: /Possible email/ })).toHaveCount(1)
  await page.getByRole('button', { name: '中文', exact: true }).click()
  await expect(page.getByText(/识别完成，发现 2 处/)).toBeVisible()
  const geometry = await page.locator('.redact-box').evaluateAll((elements) => elements.map((element) => {
    const value = element as HTMLElement
    return { x: parseFloat(value.style.left) / 100 * 1100, y: parseFloat(value.style.top) / 100 * 360, width: parseFloat(value.style.width) / 100 * 1100, height: parseFloat(value.style.height) / 100 * 360 }
  }))
  expect(geometry[0].x).toBeLessThanOrEqual(42)
  expect(geometry[0].y).toBeLessThan(70)
  expect(geometry[0].y + geometry[0].height).toBeGreaterThanOrEqual(90)
  expect(geometry[1].y).toBeGreaterThan(100)
  const output = await exportImage(page, testInfo)
  for (const box of geometry) {
    const sample = await decode(page, output.bytes, Math.ceil(box.x + 5), Math.ceil(box.y + 5))
    expect(sample.pixel).toEqual([32, 41, 57, 255])
  }
  await page.locator('.redact-region-list').getByRole('button', { name: /疑似邮箱/ }).click()
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).fill('500')
  await page.getByLabel('启用区域 1', { exact: true }).uncheck()
  await page.getByRole('button', { name: '删除区域 2', exact: true }).click()
  await expect(page.getByText('遮挡区域 · 0 / 1 已启用')).toBeVisible()
  expect(requests.filter(({ method, body }) => method !== 'GET' || body !== null)).toEqual([])
  expect(requests.filter(({ url }) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
  expect(requests.some(({ url }) => /13800138000|person|private-screenshot/.test(url))).toBe(false)
  expect(requests.filter(({ url }) => url.includes('/ocr/lang/')).length).toBeGreaterThanOrEqual(2)
  await testInfo.attach('ocr-network-audit', { body: JSON.stringify(requests), contentType: 'application/json' })
  await testInfo.attach('ocr-candidate-geometry', { body: JSON.stringify(geometry), contentType: 'application/json' })
})

test('failed model loading degrades to manual editing and exporting; cancellation does not replace later edits', async ({ page, context }, testInfo) => {
  await context.route('**/ocr/lang/**', (route) => route.abort())
  await page.goto('/filefit/privacy-redact/')
  await importScreenshot(page, await screenshotFixture(page))
  await page.getByRole('button', { name: '本地识别手机号 / 邮箱' }).click()
  await expect(page.getByText(/本地识别暂不可用/)).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await setRect(page)
  expect((await decode(page, (await exportImage(page, testInfo)).bytes)).pixel).toEqual([32, 41, 57, 255])
  await context.unroute('**/ocr/lang/**')
  let release!: () => void
  let started!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const loading = new Promise<void>((resolve) => { started = resolve })
  await context.route('**/ocr/lang/**', async (route) => { started(); await held; await route.abort() })
  await page.getByRole('button', { name: '本地识别手机号 / 邮箱' }).click()
  await loading
  // Recognition must never lock the manual editor or the export button.
  await page.getByRole('spinbutton', { name: '宽度', exact: true }).fill('500')
  await exportImage(page, testInfo)
  await page.getByRole('button', { name: '取消识别', exact: true }).click()
  release()
  await context.unrouteAll({ behavior: 'wait' })
  await expect(page.getByText('已取消识别，可继续手动遮挡。')).toBeVisible()
  await expect(page.locator('.redact-region-list li')).toHaveCount(1)
  await exportImage(page, testInfo)
})

test('unavailable lazy OCR code gives actionable guidance and keeps the manual workflow usable', async ({ page, context }, testInfo) => {
  await context.route('**/assets/ocr-*.js', (route) => route.abort())
  await page.goto('/filefit/privacy-redact/')
  await importScreenshot(page, await screenshotFixture(page))
  await page.getByRole('button', { name: '本地识别手机号 / 邮箱' }).click()
  await expect(page.getByText('本地识别暂不可用（离线、模型加载失败或超时）。请继续手动遮挡。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await setRect(page)
  expect((await decode(page, (await exportImage(page, testInfo)).bytes)).pixel).toEqual([32, 41, 57, 255])
})

test('clipboard and dropped screenshots, invalid input recovery and mobile layouts work locally', async ({ page, context }, testInfo) => {
  const requests: string[] = []
  context.on('request', (request) => requests.push(request.url()))
  await page.setViewportSize({ width: 390, height: 844 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4173' })
  await page.goto('/filefit/privacy-redact/')
  // goto completes before the lazy tool mounts. Wait for the usable tool,
  // then exercise a real clipboard shortcut rather than racing a DOM event.
  await expect(page.getByRole('heading', { name: '分享截图，先遮住隐私。', exact: true })).toBeVisible()
  const png = await screenshotFixture(page)
  await page.evaluate(async (bytes) => {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(bytes)], { type: 'image/png' }) })])
  }, Array.from(png))
  await page.keyboard.press('Control+V')
  await expect(page.getByRole('button', { name: '生成已遮挡图片', exact: true })).toBeEnabled()
  const clipboardName = await page.locator('.file-line span').first().textContent()
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await setRect(page)
  for (const [buffer, message] of [
    [Buffer.from('not an image'), '文件不是有效的 JPG 或 PNG'],
    [Buffer.from([255, 216, 255, 0]), '图片已损坏或无法解码'],
  ] as const) {
    await page.getByLabel('选择 JPG 或 PNG 截图').setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer })
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(page.getByRole('alert')).toContainText(`当前仍保留「${clipboardName}」及其遮挡区域`)
    await expect(page.locator('.redact-box')).toHaveCount(1)
  }
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array(bytes)], 'dropped-private.png', { type: 'image/png' }))
    return data
  }, Array.from(png))
  await page.getByRole('region', { name: '导入与遮挡' }).dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.locator('.file-line')).toContainText('dropped-private.png')
  await expect(page.locator('.redact-box')).toHaveCount(0)
  await page.getByRole('button', { name: '添加遮挡框', exact: true }).click()
  await setRect(page)
  await exportImage(page, testInfo)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await testInfo.attach('redact-mobile', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  expect(requests.filter((url) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
})
