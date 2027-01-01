// «Руководство Tish» (src/site/guide/content.ts) → markdown для помощника бэкенда: Tish AI и «Альтрон» ищут по нему
// вместе с базой знаний. Запуск после правок руководства: npm run guide:export (бэкенд лежит рядом, ../dental).
// Текст собирает src/site/guide/markdown.ts — тот же, с которым файл сверяет сторож src/help/known.test.ts.
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const out = process.argv[2] ?? '../dental/src/main/resources/support/guide.md'
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { guideMarkdown } = await server.ssrLoadModule('/src/site/guide/markdown.ts')
const { CHAPTERS } = await server.ssrLoadModule('/src/site/guide/content.ts')
writeFileSync(out, guideMarkdown())
await server.close()
console.log(`Руководство: ${CHAPTERS.length} глав → ${out}`)
