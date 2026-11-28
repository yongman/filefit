import { copyFile, mkdir, writeFile } from 'node:fs/promises'

const routes = ['compress-200kb', 'png-to-jpg', 'images-to-pdf', 'privacy-redact']
await Promise.all(routes.map(async (route) => {
  await mkdir(`dist/${route}`, { recursive: true })
  await copyFile('dist/index.html', `dist/${route}/index.html`)
}))
await copyFile('dist/index.html', 'dist/404.html')
await writeFile('dist/.nojekyll', '')
