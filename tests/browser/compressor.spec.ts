import { test, expect } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { exifSegment, orientationLayouts } from '../fixtures'

const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  // Keep the detailed pixel/privacy regression suite in the supported Chinese UI.
  // language.spec.ts exercises clean English visits and switching in both directions.
  await page.addInitScript(() => localStorage.setItem('filefit.language.v1', 'zh-CN'))
  errors.set(page, [])
  page.on('pageerror', (error) => errors.get(page)!.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.get(page)!.push(message.text()) })
})
test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]) })

async function fixture(page: Page, mode: 'colors' | 'alpha' | 'noise', width = 600, height = 400) {
  const bytes = await page.evaluate(async ({ mode, width, height }) => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width, height })
    const ctx = canvas.getContext('2d')!
    if (mode === 'colors') {
      const colors = ['#ed2020', '#20bb20', '#2020ed', '#eded20', '#ed20ed', '#20eded']
      colors.forEach((color, index) => {
        ctx.fillStyle = color
        ctx.fillRect(index % 3 * width / 3, Math.floor(index / 3) * height / 2, width / 3, height / 2)
      })
    } else if (mode === 'alpha') {
      // Variable alpha exercises exact preservation, including semitransparency.
      const data = ctx.createImageData(width, height)
      let seed = 17
      for (let i = 0; i < data.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        data.data[i] = seed & 255
        data.data[i + 1] = (seed >>> 8) & 255
        data.data[i + 2] = (seed >>> 16) & 255
        data.data[i + 3] = Math.floor(i / 4 / width) % 256
      }
      ctx.putImageData(data, 0, 0)
    } else {
      const data = ctx.createImageData(width, height)
      let seed = 37
      for (let i = 0; i < data.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        data.data[i] = seed & 255
        data.data[i + 1] = (seed >>> 8) & 255
        data.data[i + 2] = (seed >>> 16) & 255
        data.data[i + 3] = 255
      }
      ctx.putImageData(data, 0, 0)
      ctx.font = '16px sans-serif'
      ctx.fillStyle = '#fff'
      ctx.fillRect(20, 20, 450, 50)
      ctx.fillStyle = '#101820'
      ctx.fillText('FileFit · Small text 0123456789', 30, 50)
    }
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), mode === 'alpha' ? 'image/png' : 'image/jpeg', 0.96))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { mode, width, height })
  return Buffer.from(bytes)
}

async function importImage(page: Page, buffer: Buffer, name = 'test.jpg', mimeType = 'image/jpeg') {
  await page.getByLabel('选择 JPG 或 PNG 图片').setInputFiles({ name, mimeType, buffer })
  await expect(page.getByRole('button', { name: '压缩图片', exact: true })).toBeEnabled()
}

async function exportedImage(page: Page, testInfo: TestInfo) {
  const downloaded = page.waitForEvent('download')
  await page.getByRole('link', { name: '下载图片' }).click()
  const download = await downloaded
  const path = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(path)
  const bytes = await readFile(path)
  const image = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: image.width, height: image.height })
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const grid = Array.from({ length: 6 }, (_, index) => {
      const cols = image.width > image.height ? 3 : 2
      const rows = 6 / cols
      return Array.from(ctx.getImageData(Math.floor((index % cols + 0.5) * image.width / cols), Math.floor((Math.floor(index / cols) + 0.5) * image.height / rows), 1, 1).data)
    })
    const firstPixel = Array.from(ctx.getImageData(0, 0, 1, 1).data)
    const alpha = Array.from(ctx.getImageData(0, 0, 1, image.height).data).filter((_, i) => i % 4 === 3)
    const result = { width: image.width, height: image.height, grid, firstPixel, alpha }
    image.close()
    return result
  }, Array.from(bytes))
  return { ...image, bytes: bytes.length, name: download.suggestedFilename() }
}

test('direct static entries have correct defaults and tools explain availability', async ({ page }) => {
  for (const [path, heading] of [
    ['', '让图片大小，刚刚好。'],
    ['compress-200kb/', '图片压到 200 KB。'],
    ['png-to-jpg/', 'PNG 转 JPG，轻松一点。'],
    ['images-to-pdf/', '把照片，整理成一份 PDF。'],
    ['privacy-redact/', '分享截图，先遮住隐私。'],
  ]) {
    const response = await page.goto(`/filefit/${path}`)
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    if (!path.includes('pdf') && !path.includes('redact')) {
      await expect(page.getByLabel('自定义上限')).toHaveValue('200')
      await expect(page.getByRole('button', { name: 'JPG 照片更轻巧' })).toHaveAttribute('aria-pressed', 'true')
    }
  }
})

for (let orientation = 1; orientation <= 8; orientation++) {
  test(`EXIF ${orientation} previews and exports the correct pixel arrangement exactly once`, async ({ page }, testInfo) => {
    await page.goto('/filefit/compress-200kb/')
    const source = await fixture(page, 'colors')
    const jpeg = Buffer.concat([source.subarray(0, 2), exifSegment(orientation), source.subarray(2)])
    await importImage(page, jpeg, 'phone.jpg')
    await page.getByRole('button', { name: '压缩图片', exact: true }).click()
    await expect(page.getByText('已达标，可以下载')).toBeVisible()
    const result = await exportedImage(page, testInfo)
    expect(result.bytes).toBeLessThanOrEqual(204800)
    expect([result.width, result.height]).toEqual(orientation >= 5 ? [400, 600] : [600, 400])
    const colors = [[237, 32, 32], [32, 187, 32], [32, 32, 237], [237, 237, 32], [237, 32, 237], [32, 237, 237]]
    const letters = result.grid.map((pixel) => {
      const distances = colors.map((color) => color.reduce((sum, value, i) => sum + (value - pixel[i]) ** 2, 0))
      return 'ABCDEF'[distances.indexOf(Math.min(...distances))]
    })
    expect(letters).toEqual(orientationLayouts[orientation - 1])
    await expect(page.getByAltText(`原图，${result.width} × ${result.height} 像素`)).toBeVisible()
  })
}

test('large photo requires explicit resize consent and downloaded output stays within 200 KB', async ({ page }, testInfo) => {
  await page.goto('/filefit/')
  const rawPhoto = await fixture(page, 'noise', 1800, 1200)
  const photo = Buffer.concat([rawPhoto.subarray(0, 2), exifSegment(6), rawPhoto.subarray(2)])
  await importImage(page, photo, 'large-phone.jpg')
  await page.getByRole('button', { name: '压缩图片', exact: true }).click()
  await expect(page.getByText('原尺寸未达标', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '下载图片' })).toHaveCount(0)
  await expect(page.getByText('1200 × 1800', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: '接受缩小尺寸' }).click()
  await expect(page.getByText('已达标，可以下载')).toBeVisible()
  await page.getByRole('button', { name: '处理结果1:1像素查看' }).click()
  await expect(page.getByRole('button', { name: '处理结果1:1像素查看' })).toHaveAttribute('aria-pressed', 'true')
  const output = await exportedImage(page, testInfo)
  expect(output.bytes).toBeLessThanOrEqual(204800)
  expect(output.width).toBeLessThan(1200)
  expect(output.height).toBeLessThan(1800)
  await testInfo.attach('measured-output', { body: JSON.stringify({ sourceBytes: photo.length, ...output }), contentType: 'application/json' })
  await page.getByRole('button', { name: '500 KB', exact: true }).click()
  await expect(page.getByRole('link', { name: '下载图片' })).toHaveCount(0)
})

test('PNG worker optimization retains every alpha value and JPG fills the chosen background', async ({ page }, testInfo) => {
  await page.goto('/filefit/png-to-jpg/')
  const png = await fixture(page, 'alpha', 320, 256)
  await importImage(page, png, 'transparent.png', 'image/png')
  await expect(page.getByText('透明区域会被背景色填充。', { exact: true })).toBeVisible()
  await page.getByLabel('填充背景色').fill('#ff0000')
  await page.getByRole('button', { name: '压缩图片', exact: true }).click()
  await expect(page.getByText('已达标，可以下载')).toBeVisible()
  const jpg = await exportedImage(page, testInfo)
  expect(jpg.firstPixel[0]).toBeGreaterThan(240)
  expect(jpg.firstPixel[1]).toBeLessThan(20)
  expect(jpg.firstPixel[2]).toBeLessThan(20)
  expect(jpg.firstPixel[3]).toBe(255)
  await page.getByRole('button', { name: 'PNG 保留透明度' }).click()
  await page.getByLabel('自定义上限').fill('100')
  await page.getByRole('button', { name: '压缩图片', exact: true }).click()
  await expect(page.getByText('已达标，可以下载')).toBeVisible()
  const optimized = await exportedImage(page, testInfo)
  expect(optimized.name).toMatch(/\.png$/)
  expect(optimized.bytes).toBeLessThanOrEqual(102400)
  expect([optimized.width, optimized.height]).toEqual([320, 256])
  expect(optimized.alpha).toEqual(Array.from({ length: 256 }, (_, index) => index))
})

test('impossible limit explains failure with one-click format and limit recovery', async ({ page }) => {
  await page.goto('/filefit/')
  await importImage(page, await fixture(page, 'colors'))
  await page.getByRole('button', { name: 'PNG 保留透明度' }).click()
  await page.getByLabel('自定义上限').fill('0.001')
  await page.getByRole('button', { name: '压缩图片', exact: true }).click()
  await expect(page.getByText('即使缩至 1 × 1 像素', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: '改用 JPG 再试' })).toBeVisible()
  await expect(page.getByRole('link', { name: '下载图片' })).toHaveCount(0)
  await page.getByRole('button', { name: /提高上限至/ }).click()
  await expect(page.getByText('已达标，可以下载')).toBeVisible()
})

test('corrupt and unsupported files show clear errors and remain recoverable', async ({ page }) => {
  await page.goto('/filefit/')
  await page.getByLabel('选择 JPG 或 PNG 图片').setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is text') })
  await expect(page.getByRole('alert')).toContainText('文件不是有效的 JPG 或 PNG')
  await page.getByLabel('选择 JPG 或 PNG 图片').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 0, 1]) })
  await expect(page.getByRole('alert')).toContainText('图片已损坏或无法解码')
  await importImage(page, await fixture(page, 'colors'))
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('failed replacements identify the retained image and keep it compressible', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/filefit/')
  await importImage(page, await fixture(page, 'colors'), 'previous.jpg')
  for (const [name, buffer, message] of [
    ['invalid.jpg', Buffer.from('this is text'), '文件不是有效的 JPG 或 PNG'],
    ['broken.jpg', Buffer.from([255, 216, 255, 0, 1]), '图片已损坏或无法解码'],
  ] as const) {
    await page.getByLabel('选择 JPG 或 PNG 图片').setInputFiles({ name, mimeType: 'image/jpeg', buffer })
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(page.getByRole('alert')).toContainText('当前仍保留「previous.jpg」')
    await expect(page.getByAltText('原图，600 × 400 像素')).toBeVisible()
    await expect(page.getByRole('link', { name: '下载图片' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '压缩图片', exact: true })).toBeEnabled()
    await page.screenshot({ path: testInfo.outputPath(`${name}-retained.png`), fullPage: true })
    await page.getByRole('button', { name: '压缩图片', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByText('已达标，可以下载')).toBeVisible()
    const output = await exportedImage(page, testInfo)
    expect(output.name).toBe('previous-filefit.jpg')
    expect([output.width, output.height]).toEqual([600, 400])
    expect(output.bytes).toBeLessThanOrEqual(204800)
  }
})

test('desktop and mobile render without overflow; processing emits no uploads or external requests', async ({ page }, testInfo) => {
  const requests: { url: string; method: string }[] = []
  page.on('request', (request) => requests.push({ url: request.url(), method: request.method() }))
  await page.goto('/filefit/')
  await expect(page).toHaveTitle(/FileFit/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true })
  await importImage(page, await fixture(page, 'noise'))
  await page.getByRole('button', { name: '压缩图片', exact: true }).click()
  await expect(page.getByText('已达标，可以下载')).toBeVisible()
  await exportedImage(page, testInfo)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('mobile-success.png'), fullPage: true })
  expect(requests.filter(({ method }) => method !== 'GET')).toEqual([])
  expect(requests.filter(({ url }) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
})
