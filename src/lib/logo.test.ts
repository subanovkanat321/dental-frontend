import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../..')
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')
const sources = (dir: string): string[] => readdirSync(join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.(tsx?|css|js)$/.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : []))
const pages = ['index.html', 'public/offline.html', ...readdirSync(join(ROOT, 'site')).filter((f) => f.endsWith('.html')).map((f) => `site/${f}`)]

/** Размер PNG — из заголовка файла. */
function pngSize(file: string): string {
  const b = readFileSync(join(ROOT, file))
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
}

test('логотип один: старых картинок талисмана нет ни на страницах, ни в коде', () => {
  for (const file of [...pages, ...sources('src'), 'public/widget.js']) {
    expect(read(file), file).not.toMatch(/tishka[-.\w]*\.(svg|png)|og-tish-1|manifest-ny/)
  }
})

test('у каждой страницы сайта — значок вкладки с новым логотипом', () => {
  for (const file of pages) expect(read(file), file).toContain('<link rel="icon" type="image/png" sizes="144x144" href="/logo.png" />')
})

test('картинки логотипа лежат на месте и своего размера; превью ссылки не тяжелее 300 КБ — иначе WhatsApp его не покажет', () => {
  const sizes = { 'logo.png': 144, 'icon-192.png': 192, 'icon-512.png': 512, 'icon-maskable-512.png': 512, 'apple-touch-icon.png': 180, 'badge-96.png': 96 }
  for (const [file, px] of Object.entries(sizes)) expect(pngSize(`public/${file}`), file).toBe(`${px}x${px}`)
  for (const file of read('src/lib/logo.ts').match(/assets\/[\w-]+\.webp/g) ?? []) expect(existsSync(join(ROOT, 'public', file)), file).toBe(true)
  const previews = new Set(pages.flatMap((p) => [...read(p).matchAll(/og:image" content="https:\/\/tish\.kg(\/[^"]+)"/g)].map((m) => m[1]!)))
  expect(previews.size).toBeGreaterThan(1)
  for (const file of previews) expect(statSync(join(ROOT, 'public', file)).size, file).toBeLessThan(300 * 1024)
})

/** Установленное приложение (Chrome, Edge) берёт новую иконку, только когда поменялся её адрес: под прежним остаётся старая.
 *  Поменяли картинку — поднимите ?v= в обоих файлах. */
test('У иконок установленного приложения в адресе есть версия', () => {
  for (const file of ['public/manifest.webmanifest', 'public/lab.webmanifest']) {
    const { icons } = JSON.parse(read(file)) as { icons: { src: string }[] }
    expect(icons, file).toHaveLength(3)
    for (const { src } of icons) expect(src, file).toMatch(/^\/icon-[a-z0-9-]+\.png\?v=\d+$/)
  }
})
