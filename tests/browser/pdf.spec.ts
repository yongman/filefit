import { test, expect } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { exifSegment, orientationLayouts } from '../fixtures'

const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('filefit.language.v1', 'zh-CN'))
  errors.set(page, [])
  page.on('pageerror', (error) => errors.get(page)!.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.get(page)!.push(message.text()) })
})
test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]) })

async function fixture(page: Page, mode: 'grid' | 'noise' | 'alpha' = 'grid', width = 600, height = 400) {
  return Buffer.from(await page.evaluate(async ({ mode, width, height }) => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width, height })
    const ctx = canvas.getContext('2d')!
    if (mode === 'noise') {
      const pixels = ctx.createImageData(width, height)
      let seed = 37
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        pixels.data[i] = seed & 255
        pixels.data[i + 1] = (seed >>> 8) & 255
        pixels.data[i + 2] = (seed >>> 16) & 255
        pixels.data[i + 3] = 255
      }
      ctx.putImageData(pixels, 0, 0)
    } else if (mode === 'alpha') {
      ctx.fillStyle = '#ed2020'
      ctx.fillRect(width / 2, 0, width / 2, height)
    } else {
      const colors = ['#ed2020', '#20bb20', '#2020ed', '#eded20', '#ed20ed', '#20eded']
      colors.forEach((color, i) => {
        ctx.fillStyle = color
        ctx.fillRect(i % 3 * width / 3, Math.floor(i / 3) * height / 2, width / 3, height / 2)
      })
    }
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), mode === 'alpha' ? 'image/png' : 'image/jpeg', 0.96))
    canvas.width = canvas.height = 0
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { mode, width, height }))
}

async function importFiles(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.getByLabel('选择多张 JPG 或 PNG 照片').setInputFiles(files)
  await expect(page.getByRole('button', { name: '生成 PDF', exact: true })).toBeEnabled()
}

async function downloadPdf(page: Page, testInfo: TestInfo) {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('link', { name: '下载 PDF' }).click()
  const download = await downloadPromise
  const path = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(path)
  const bytes = await readFile(path)
  const parsed = await PDFDocument.load(bytes)
  const pages = parsed.getPages().map((pdfPage) => {
    const objects = pdfPage.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
    const stream = objects.lookup(objects.keys()[0])
    if (!(stream instanceof PDFRawStream)) throw new Error('Expected an embedded image stream')
    return { ...pdfPage.getSize(), jpeg: Array.from(stream.getContents()) }
  })
  await expect(page.locator('.settings-panel > [role="status"]')).toContainText(`${bytes.length.toLocaleString('en-US')} B`)
  return { pages, bytes: bytes.length }
}

async function sampleJpeg(page: Page, jpeg: number[], cols: number, rows: number) {
  return page.evaluate(async ({ jpeg, cols, rows }) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }))
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: image.width, height: image.height })
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const pixels = Array.from({ length: cols * rows }, (_, i) => Array.from(ctx.getImageData(
      Math.floor((i % cols + 0.5) * image.width / cols),
      Math.floor((Math.floor(i / cols) + 0.5) * image.height / rows), 1, 1,
    ).data))
    const dimensions = [image.width, image.height]
    image.close()
    canvas.width = canvas.height = 0
    return { pixels, dimensions }
  }, { jpeg, cols, rows })
}

function letters(pixels: number[][]) {
  const colors = [[237, 32, 32], [32, 187, 32], [32, 32, 237], [237, 237, 32], [237, 32, 237], [32, 237, 237]]
  return pixels.map((pixel) => {
    const distances = colors.map((color) => color.reduce((sum, value, i) => sum + (value - pixel[i]) ** 2, 0))
    return 'ABCDEF'[distances.indexOf(Math.min(...distances))]
  })
}

test('direct PDF entry loads; all EXIF directions survive mixed imports and valid pages survive bad files', async ({ page }, testInfo) => {
  const response = await page.goto('/filefit/images-to-pdf')
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/FileFit/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把照片，整理成一份 PDF。')
  await expect(page.getByLabel('选择多张 JPG 或 PNG 照片')).toHaveAttribute('multiple', '')
  const source = await fixture(page)
  await importFiles(page, [
    { name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') },
    ...Array.from({ length: 8 }, (_, index) => ({
      name: `exif-${index + 1}.jpg`, mimeType: 'image/jpeg',
      buffer: Buffer.concat([source.subarray(0, 2), exifSegment(index + 1), source.subarray(2)]),
    })),
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 0, 1]) },
  ])
  await expect(page.getByRole('listitem', { name: /^第/ })).toHaveCount(8)
  await expect(page.getByRole('alert')).toContainText('fake.jpg')
  await expect(page.getByRole('alert')).toContainText('文件不是有效的 JPG 或 PNG')
  await expect(page.getByRole('alert')).toContainText('broken.jpg')
  await expect(page.getByRole('alert')).toContainText('图片已损坏或无法解码')
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toBeVisible()
  const result = await downloadPdf(page, testInfo)
  expect(result.pages).toHaveLength(8)
  for (const [index, pdfPage] of result.pages.entries()) {
    const portrait = index >= 4
    expect([pdfPage.width, pdfPage.height]).toEqual(portrait ? [300, 450] : [450, 300])
    const sample = await sampleJpeg(page, pdfPage.jpeg, portrait ? 2 : 3, portrait ? 3 : 2)
    expect(letters(sample.pixels)).toEqual(orientationLayouts[index])
    await expect(page.getByRole('img', { name: `第 ${index + 1} 页预览，${sample.dimensions[0]} × ${sample.dimensions[1]} 像素` })).toBeVisible()
  }
  await testInfo.attach('pdf-measurements', { body: JSON.stringify({ bytes: result.bytes, pages: result.pages.map(({ width, height }) => ({ width, height })) }), contentType: 'application/json' })
})

test('drag and button sorting, both rotations, visual crop, reset and deletion match the exported pixels', async ({ page }, testInfo) => {
  await page.goto('/filefit/images-to-pdf/')
  const grid = await fixture(page)
  await importFiles(page, [
    { name: 'landscape.jpg', mimeType: 'image/jpeg', buffer: grid },
    { name: 'portrait.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([grid.subarray(0, 2), exifSegment(6), grid.subarray(2)]) },
    { name: 'transparent.png', mimeType: 'image/png', buffer: await fixture(page, 'alpha') },
  ])
  const names = page.locator('.pdf-photo-heading strong')
  await page.getByRole('button', { name: '拖动第 3 页排序' }).dragTo(page.getByRole('listitem', { name: '第 1 页：landscape.jpg' }))
  await expect(names).toHaveText(['transparent.png', 'landscape.jpg', 'portrait.jpg'])
  await page.getByRole('button', { name: '下移第 1 页' }).click()
  await page.getByRole('button', { name: '上移第 3 页' }).click()
  await expect(names).toHaveText(['landscape.jpg', 'portrait.jpg', 'transparent.png'])
  await page.getByRole('button', { name: '第 1 页顺时针旋转 90 度', exact: true }).click()
  await expect(page.getByRole('img', { name: '第 1 页预览，400 × 600 像素' })).toBeVisible()
  await page.getByRole('button', { name: '裁边', exact: true }).first().click()
  await page.getByRole('slider', { name: '第 1 页上边裁去像素' }).fill('200')
  await page.getByRole('slider', { name: '第 1 页左边裁去像素' }).fill('200')
  await expect(page.getByRole('img', { name: '第 1 页预览，200 × 400 像素' })).toBeVisible()
  await page.getByRole('button', { name: '重置裁边' }).click()
  await expect(page.getByRole('img', { name: '第 1 页预览，400 × 600 像素' })).toBeVisible()
  await page.getByRole('slider', { name: '第 1 页上边裁去像素' }).fill('200')
  await page.getByRole('slider', { name: '第 1 页左边裁去像素' }).fill('200')
  await page.getByRole('button', { name: '第 1 页逆时针旋转 90 度', exact: true }).click()
  await expect(page.getByRole('img', { name: '第 1 页预览，400 × 200 像素' })).toBeVisible()
  const previewPixels = await page.getByRole('img', { name: '第 1 页预览，400 × 200 像素' }).evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    return [100, 300].map((x) => Array.from(canvas.getContext('2d')!.getImageData(x, 100, 1, 1).data))
  })
  expect(letters(previewPixels)).toEqual(['B', 'C'])
  await page.getByRole('button', { name: '删除第 3 页' }).click()
  await expect(page.locator('.pdf-count')).toHaveText('2 页')
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toBeVisible()
  const output = await downloadPdf(page, testInfo)
  expect(output.pages.map(({ width, height }) => [width, height])).toEqual([[300, 150], [300, 450]])
  expect(letters((await sampleJpeg(page, output.pages[0].jpeg, 2, 1)).pixels)).toEqual(['B', 'C'])
  expect(letters((await sampleJpeg(page, output.pages[1].jpeg, 2, 3)).pixels)).toEqual(orientationLayouts[5])
  await page.screenshot({ path: testInfo.outputPath('pdf-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: '第 1 页顺时针旋转 90 度', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toHaveCount(0)
  await page.getByRole('button', { name: '清空列表' }).click()
  await expect(page.locator('.pdf-count')).toHaveText('0 页')
  await expect(page.getByRole('button', { name: '生成 PDF', exact: true })).toBeDisabled()
})

test('actual PDF size blocks oversized downloads and recovery actions regenerate with explicit resize consent', async ({ page }, testInfo) => {
  await page.goto('/filefit/images-to-pdf/')
  await importFiles(page, [{ name: 'large.jpg', mimeType: 'image/jpeg', buffer: await fixture(page, 'noise', 1800, 1200) }])
  await page.getByLabel('启用总大小上限').check()
  await page.getByLabel('PDF 大小单位').selectOption('KB')
  await page.getByLabel('自定义总大小上限').fill('0.001')
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByText('成品超出大小上限', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toHaveCount(0)
  await expect(page.getByLabel('允许缩小像素尺寸')).not.toBeChecked()
  await expect(page.getByRole('img', { name: '第 1 页预览，1800 × 1200 像素' })).toBeVisible()
  await expect(page.locator('.settings-panel > [role="status"]')).toContainText('1 B')
  const originalSize = await page.locator('.settings-panel > [role="status"]').innerText()
  await page.getByRole('button', { name: '降低质量并重新生成' }).click()
  await expect(page.getByText('成品超出大小上限', { exact: true })).toBeVisible()
  await expect(page.getByLabel('图片质量')).toHaveValue('65')
  expect(await page.locator('.settings-panel > [role="status"]').innerText()).not.toEqual(originalSize)
  await page.getByRole('button', { name: '允许缩小至长边 1600 px 并重新生成' }).click()
  await expect(page.getByText('成品超出大小上限', { exact: true })).toBeVisible()
  await expect(page.getByLabel('允许缩小像素尺寸')).toBeChecked()
  await expect(page.getByRole('img', { name: '第 1 页预览，1600 × 1067 像素' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('pdf-over-limit.png'), fullPage: true })
  await page.getByRole('button', { name: '前往页面列表，删除不需要的页' }).click()
  await expect(page.getByRole('heading', { name: /整理照片/ })).toBeFocused()
  await page.getByRole('button', { name: '5 MB', exact: true }).click()
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByText('已达标，可以下载。', { exact: true })).toBeVisible()
  const output = await downloadPdf(page, testInfo)
  expect(output.bytes).toBeLessThanOrEqual(5 * 1024 * 1024)
  expect((await sampleJpeg(page, output.pages[0].jpeg, 1, 1)).dimensions).toEqual([1600, 1067])
  await page.getByLabel('自定义总大小上限').fill('0')
  await expect(page.getByRole('alert')).toContainText('有效大小')
  await expect(page.getByRole('button', { name: '生成 PDF', exact: true })).toBeDisabled()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toHaveCount(0)
})

test('mobile drop import, PNG white backing and export stay local and fit narrow screens', async ({ page }, testInfo) => {
  const requests: { url: string; method: string; body: string | null }[] = []
  page.on('request', (request) => requests.push({ url: request.url(), method: request.method(), body: request.postData() }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/filefit/images-to-pdf/')
  await page.screenshot({ path: testInfo.outputPath('pdf-mobile-empty.png'), fullPage: true })
  const png = await fixture(page, 'alpha', 600, 400)
  const transfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(bytes)], 'private-receipt.png', { type: 'image/png' }))
    return transfer
  }, Array.from(png))
  await page.getByRole('region', { name: /整理照片/ }).dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.getByRole('button', { name: '生成 PDF', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '第 1 页顺时针旋转 90 度', exact: true }).click()
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toBeVisible()
  const output = await downloadPdf(page, testInfo)
  const sample = await sampleJpeg(page, output.pages[0].jpeg, 1, 2)
  expect(sample.dimensions).toEqual([400, 600])
  expect(sample.pixels[0].slice(0, 3).every((v) => v >= 250)).toBe(true)
  expect(sample.pixels[1][0]).toBeGreaterThan(220)
  expect(sample.pixels[1][1]).toBeLessThan(50)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('pdf-mobile-success.png'), fullPage: true })
  expect(requests.filter(({ method, body }) => method !== 'GET' || body !== null)).toEqual([])
  expect(requests.filter(({ url }) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
  expect(requests.some(({ url }) => url.includes('private-receipt'))).toBe(false)
  await testInfo.attach('network-audit', { body: JSON.stringify(requests), contentType: 'application/json' })
})

test('batch capacity is bounded and clearing pages frees owned canvases and PDF URLs', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const canvases: HTMLCanvasElement[] = []
    const urls = new Set<string>()
    const createElement = document.createElement.bind(document)
    document.createElement = ((...args: Parameters<typeof createElement>) => {
      const element = createElement(...args)
      if (element instanceof HTMLCanvasElement) canvases.push(element)
      return element
    }) as typeof document.createElement
    const createUrl = URL.createObjectURL.bind(URL)
    const revokeUrl = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (blob) => { const url = createUrl(blob); urls.add(url); return url }
    URL.revokeObjectURL = (url) => { urls.delete(url); revokeUrl(url) }
    Object.assign(window, { pdfResources: { canvases, urls } })
  })
  await page.goto('/filefit/images-to-pdf/')
  const tiny = await fixture(page, 'grid', 30, 20)
  await importFiles(page, Array.from({ length: 51 }, (_, i) => ({ name: `${i}.jpg`, mimeType: 'image/jpeg', buffer: tiny })))
  await expect(page.locator('.pdf-count')).toHaveText('50 页')
  await expect(page.getByRole('alert')).toContainText('最多整理 50 页')
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toBeVisible()
  expect((await downloadPdf(page, testInfo)).pages).toHaveLength(50)
  await page.getByRole('button', { name: '清空列表' }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => {
    const resources = (window as unknown as { pdfResources: { canvases: HTMLCanvasElement[]; urls: Set<string> } }).pdfResources
    return { canvases: resources.canvases.filter((canvas) => canvas.width > 0 && canvas.height > 0).length, urls: resources.urls.size }
  })).toEqual({ canvases: 0, urls: 0 })
})

test('cancelled generation cannot overwrite a later edited document', async ({ page }) => {
  await page.goto('/filefit/images-to-pdf/')
  const grid = await fixture(page)
  await importFiles(page, [{ name: 'page.jpg', mimeType: 'image/jpeg', buffer: grid }])
  // Hold only the lazy PDF dependency so cancellation is deterministic.
  let release!: () => void
  let started!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const requestStarted = new Promise<void>((resolve) => { started = resolve })
  await page.route(/\/assets\/.*\.js$/, async (route) => { started(); await held; await route.continue() })
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await requestStarted
  await page.getByRole('button', { name: '取消生成' }).click()
  await expect(page.getByRole('button', { name: '生成 PDF', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '第 1 页顺时针旋转 90 度', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toHaveCount(0)
  release()
  await page.unrouteAll({ behavior: 'wait' })
  await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载 PDF' })).toBeVisible()
  await expect(page.getByRole('img', { name: '第 1 页预览，400 × 600 像素' })).toBeVisible()
})
