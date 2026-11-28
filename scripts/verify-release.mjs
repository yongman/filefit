import { readFile } from 'node:fs/promises'

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
if (process.argv[2] !== `v${version}`) {
  console.error(`Release tag must equal v${version}; got ${process.argv[2] ?? '(missing)'}.`)
  process.exit(1)
}
console.log(`Release version verified: v${version}`)
