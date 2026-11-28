import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

// A Chinese browser must still get English until the user explicitly chooses.
test.use({ locale: 'zh-CN' })
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  errors.set(page, [])
  page.on('pageerror', (error) => errors.get(page)!.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error' && !entry.text().includes('Failed to load resource')) errors.get(page)!.push(entry.text())
  })
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
})

async function choose(page: Page, language: 'en' | 'zh-CN') {
  const button = page.getByRole('button', { name: language === 'en' ? 'English' : '中文', exact: true })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('html')).toHaveAttribute('lang', language)
}

async function fixture(page: Page) {
  return Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 600; canvas.height = 400
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 400)
    ctx.fillStyle = '#111'; ctx.font = '24px sans-serif'
    ctx.fillText('Private receipt: 13800138000', 20, 90)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }))
}

const routes = [
  ['', 'Make your images the right size.', '让图片大小，刚刚好。', 'Image compression', '图片压缩'],
  ['compress-200kb/', 'Compress images to 200 KB.', '图片压到 200 KB。', 'Compress to 200 KB', '图片压到 200 KB'],
  ['png-to-jpg/', 'Convert PNG to JPG with ease.', 'PNG 转 JPG，轻松一点。', 'PNG to JPG', 'PNG 转 JPG'],
  ['images-to-pdf/', 'Turn your photos into one PDF.', '把照片，整理成一份 PDF。', 'Photos to PDF', '照片转 PDF'],
  ['privacy-redact/', 'Hide private details before sharing.', '分享截图，先遮住隐私。', 'Privacy redaction', '隐私遮挡'],
] as const

for (const [route, en, zh, titleEn, titleZh] of routes) {
  test(`clean Chinese-browser visit defaults to English and both languages fit ${route || 'home'}`, async ({ page }, testInfo) => {
    const response = await page.goto(`/filefit/${route}`)
    expect(response?.status()).toBe(200)
    expect(await page.evaluate(() => navigator.language)).toBe('zh-CN')
    expect(await page.evaluate(() => localStorage.getItem('filefit.language.v1'))).toBeNull()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en)
    await expect(page).toHaveTitle(`FileFit · ${titleEn}`)
    for (const language of ['en', 'zh-CN', 'en'] as const) {
      await choose(page, language)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language === 'en' ? en : zh)
      await expect(page).toHaveTitle(`FileFit · ${language === 'en' ? titleEn : titleZh}`)
      await expect(page.getByRole('group', { name: language === 'en' ? 'Interface language' : '界面语言', exact: true })).toBeVisible()
      await expect(page.getByRole('navigation', { name: language === 'en' ? 'Tools' : '工具导航', exact: true })).toBeVisible()
      // The only Chinese text on a clean English page is the language's own name.
      if (language === 'en') {
        expect((await page.locator('body').innerText()).replace('中文', '')).not.toMatch(/\p{Script=Han}/u)
        const labels = await page.locator('[aria-label], [alt], [title]').evaluateAll((elements) =>
          elements.flatMap((element) => ['aria-label', 'alt', 'title'].map((attr) => element.getAttribute(attr) ?? '')))
        expect(labels.join(' ')).not.toMatch(/\p{Script=Han}/u)
      }
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        await expect(page.getByRole('button', { name: 'English', exact: true })).toBeInViewport()
        await expect(page.getByRole('button', { name: '中文', exact: true })).toBeInViewport()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (route === '' && width !== 320) {
          const path = testInfo.outputPath(`${language}-${width}.png`)
          await page.screenshot({ path, fullPage: true })
          await testInfo.attach(`${language}-${width}`, { path, contentType: 'image/png' })
        }
      }
    }
  })
}

test('explicit choices survive refresh, navigation, direct entry, and a later tab', async ({ page, context }) => {
  await page.goto('/filefit/')
  await page.getByRole('button', { name: '中文', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(routes[0][2])
  await page.getByRole('navigation').getByRole('link', { name: '照片转 PDF', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(routes[3][2])
  for (const [route, , heading] of routes) {
    await page.goto(`/filefit/${route}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
  }
  const later = await context.newPage()
  await later.goto('/filefit/compress-200kb/')
  await expect(later.getByRole('heading', { level: 1 })).toHaveText(routes[1][2])
  await choose(later, 'en')
  await later.close()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(routes[4][1])
  expect(await page.evaluate(() => localStorage.getItem('filefit.language.v1'))).toBe('en')
})

for (const mode of ['invalid', 'blocked-read', 'blocked-write'] as const) {
  test(`${mode} preference storage keeps switching and image processing usable`, async ({ page }) => {
    await page.addInitScript((mode) => {
      if (mode === 'invalid') localStorage.setItem('filefit.language.v1', 'unsupported')
      if (mode === 'blocked-read') Object.defineProperty(Storage.prototype, 'getItem', { value: () => { throw new DOMException('Blocked', 'SecurityError') } })
      if (mode !== 'invalid') Object.defineProperty(Storage.prototype, 'setItem', { value: () => { throw new DOMException('Full', 'QuotaExceededError') } })
    }, mode)
    await page.goto('/filefit/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(routes[0][1])
    await choose(page, 'zh-CN')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(routes[0][2])
    await choose(page, 'en')
    await page.getByLabel('Choose a JPG or PNG image', { exact: true }).setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: await fixture(page) })
    await page.getByRole('button', { name: 'Compress image', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Download image', exact: true })).toBeVisible()
  })
}

test('compression errors, constraints, previews, settings, and finished downloads translate without resetting work', async ({ page }) => {
  const requests: { method: string; url: string; body: string | null }[] = []
  page.on('request', (request) => requests.push({ method: request.method(), url: request.url(), body: request.postData() }))
  await page.goto('/filefit/png-to-jpg/')
  await page.getByLabel('Choose a JPG or PNG image', { exact: true }).setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') })
  await expect(page.getByRole('alert')).toContainText('This is not a valid JPG or PNG.')
  await choose(page, 'zh-CN')
  await expect(page.getByRole('alert')).toContainText('文件不是有效的 JPG 或 PNG')
  await choose(page, 'en')
  await page.getByLabel('Choose a JPG or PNG image', { exact: true }).setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: await fixture(page) })
  await page.getByLabel('Background color', { exact: true }).fill('#ff8800')
  await page.getByRole('button', { name: 'Original: view at 1:1', exact: true }).click()
  await page.getByLabel('Custom limit', { exact: true }).fill('0')
  await expect(page.locator('#target-error')).toContainText('Enter a valid size')
  await choose(page, 'zh-CN')
  await expect(page.locator('#target-error')).toContainText('请输入大于 0')
  await expect(page.getByLabel('填充背景色', { exact: true })).toHaveValue('#ff8800')
  await expect(page.getByRole('button', { name: '原图1:1像素查看', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await choose(page, 'en')
  await page.getByLabel('Custom limit', { exact: true }).fill('0.001')
  await page.getByRole('button', { name: 'Compress image', exact: true }).click()
  await expect(page.getByText(/Even at 1 × 1 pixel/)).toBeVisible()
  await choose(page, 'zh-CN')
  await expect(page.getByText(/即使缩至 1 × 1 像素/)).toBeVisible()
  await choose(page, 'en')
  await page.getByRole('button', { name: /Raise limit to/ }).click()
  const download = page.getByRole('link', { name: 'Download image', exact: true })
  await expect(download).toBeVisible()
  const blobUrl = await download.getAttribute('href')
  await choose(page, 'zh-CN')
  await expect(page.getByRole('link', { name: '下载图片', exact: true })).toHaveAttribute('href', blobUrl!)
  await choose(page, 'en')
  await expect(download).toHaveAttribute('href', blobUrl!)
  const output = await page.evaluate(async (url) => {
    const blob = await (await fetch(url!)).blob()
    const decoded = await createImageBitmap(blob)
    const result = { bytes: blob.size, width: decoded.width, height: decoded.height }
    decoded.close()
    return result
  }, blobUrl)
  expect([output.width, output.height]).toEqual([600, 400])
  expect(output.bytes).toBeLessThanOrEqual(Number(await page.getByLabel('Custom limit', { exact: true }).inputValue()) * 1024)
  expect(requests.filter(({ method, body }) => method !== 'GET' || body !== null)).toEqual([])
  expect(requests.filter(({ url }) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
})

test('PDF edits, import errors, in-flight progress, and size results follow the language without replacing canvases', async ({ page }) => {
  await page.goto('/filefit/images-to-pdf/')
  const buffer = await fixture(page)
  await page.getByLabel('Choose multiple JPG or PNG photos', { exact: true }).setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer },
    { name: 'two.png', mimeType: 'image/png', buffer },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255, 0]) },
  ])
  await expect(page.getByRole('alert')).toContainText('This image is damaged')
  await page.getByRole('button', { name: 'Rotate page 1 90 degrees clockwise', exact: true }).click()
  await page.getByRole('button', { name: 'Crop', exact: true }).first().click()
  await page.getByRole('slider', { name: 'Page 1: crop Top edge in pixels', exact: true }).fill('40')
  const canvas = await page.getByRole('img', { name: 'Page 1 preview, 400 × 560 pixels', exact: true }).elementHandle()
  await choose(page, 'zh-CN')
  await expect(page.getByRole('alert')).toContainText('图片已损坏')
  await expect(page.getByRole('slider', { name: '第 1 页上边裁去像素', exact: true })).toHaveValue('40')
  await choose(page, 'en')
  await page.getByLabel('Enable total size limit', { exact: true }).check()
  await page.getByLabel('PDF size unit', { exact: true }).selectOption('KB')
  await page.getByLabel('Custom total size limit', { exact: true }).fill('0.001')
  let release!: () => void
  let started!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const loading = new Promise<void>((resolve) => { started = resolve })
  await page.route(/\/assets\/.*\.js$/, async (route) => { started(); await held; await route.continue() })
  await page.getByRole('button', { name: 'Generate PDF', exact: true }).click()
  await loading
  await expect(page.getByRole('button', { name: 'Generating page 0 / 2', exact: true })).toBeVisible()
  await choose(page, 'zh-CN')
  await expect(page.getByRole('button', { name: '正在生成 0 / 2 页', exact: true })).toBeVisible()
  release()
  await page.unrouteAll({ behavior: 'wait' })
  await expect(page.getByText('成品超出大小上限', { exact: true })).toBeVisible()
  await choose(page, 'en')
  await expect(page.getByText('Output exceeds the size limit', { exact: true })).toBeVisible()
  await expect(page.getByText(/The output exceeds the limit by/)).toContainText('use fewer pages')
  expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true)
  await page.getByRole('button', { name: '5 MB', exact: true }).click()
  await page.getByRole('button', { name: 'Generate PDF', exact: true }).click()
  const download = page.getByRole('link', { name: 'Download PDF', exact: true })
  await expect(download).toBeVisible()
  const url = await download.getAttribute('href')
  await choose(page, 'zh-CN')
  await expect(page.getByRole('link', { name: '下载 PDF', exact: true })).toHaveAttribute('href', url!)
  await choose(page, 'en')
  const bytes = await page.evaluate(async (url) => Array.from(new Uint8Array(await (await fetch(url!)).arrayBuffer())), url)
  const pdf = await PDFDocument.load(new Uint8Array(bytes))
  expect(pdf.getPageCount()).toBe(2)
  expect(pdf.getPages().map((item) => item.getSize())).toEqual([{ width: 300, height: 420 }, { width: 450, height: 300 }])
})

test('redaction coordinates, masks, results, and OCR failure stay usable when language changes during recognition', async ({ page, context }, testInfo) => {
  const requests: { method: string; url: string; body: string | null }[] = []
  context.on('request', (request) => requests.push({ method: request.method(), url: request.url(), body: request.postData() }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/filefit/privacy-redact/')
  await page.getByLabel('Choose a JPG or PNG screenshot', { exact: true }).setInputFiles({ name: 'private.png', mimeType: 'image/png', buffer: await fixture(page) })
  await page.getByRole('button', { name: 'Add redaction box', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Left', exact: true }).fill('25')
  await page.getByRole('spinbutton', { name: 'Top', exact: true }).fill('45')
  const canvas = await page.getByRole('img', { name: 'Redaction preview, 600 × 400 pixels', exact: true }).elementHandle()
  await page.getByRole('button', { name: 'Generate redacted image', exact: true }).click()
  const url = await page.getByRole('link', { name: 'Download redacted image', exact: true }).getAttribute('href')
  await choose(page, 'zh-CN')
  await expect(page.getByRole('spinbutton', { name: '左侧', exact: true })).toHaveValue('25')
  await expect(page.getByRole('checkbox', { name: '启用区域 1', exact: true })).toBeChecked()
  await expect(page.getByRole('link', { name: '下载已遮挡图片', exact: true })).toHaveAttribute('href', url!)
  // A paste handler must remain attached without releasing the source canvas.
  expect(await canvas!.evaluate((element) => ({ connected: element.isConnected, width: (element as HTMLCanvasElement).width }))).toEqual({ connected: true, width: 600 })
  await choose(page, 'en')
  const pixel = await page.evaluate(async (url) => {
    const bitmap = await createImageBitmap(await (await fetch(url!)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return Array.from(ctx.getImageData(50, 70, 1, 1).data)
  }, url)
  expect(pixel).toEqual([32, 41, 57, 255])
  // Hold the lazy OCR module to verify the pending state deterministically.
  let release!: () => void
  let started!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const loading = new Promise<void>((resolve) => { started = resolve })
  await context.route('**/assets/ocr-*.js', async (route) => { started(); await held; await route.abort() })
  await page.getByRole('button', { name: 'Detect phone numbers / emails locally', exact: true }).click()
  await loading
  await choose(page, 'zh-CN')
  await expect(page.getByRole('button', { name: '本地识别中 0%', exact: true })).toBeVisible()
  release()
  await context.unrouteAll({ behavior: 'wait' })
  await expect(page.getByText(/本地识别暂不可用/)).toBeVisible()
  await choose(page, 'en')
  await expect(page.getByText(/Local detection is unavailable/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download redacted image', exact: true })).toHaveAttribute('href', url!)
  const screenshot = testInfo.outputPath('redaction-english-mobile.png')
  await page.screenshot({ path: screenshot, fullPage: true })
  await testInfo.attach('redaction-english-mobile', { path: screenshot, contentType: 'image/png' })
  expect(requests.filter(({ method, body }) => method !== 'GET' || body !== null)).toEqual([])
  expect(requests.filter(({ url }) => !url.startsWith('http://127.0.0.1:4173/') && !url.startsWith('blob:'))).toEqual([])
})
