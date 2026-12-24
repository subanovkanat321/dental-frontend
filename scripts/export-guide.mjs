// «Руководство Tish» (src/site/guide/content.ts) → markdown для помощника бэкенда: Tish AI и «Альтрон» ищут по нему
// вместе с базой знаний. Запуск после правок руководства: npm run guide:export (бэкенд лежит рядом, ../dental).
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const out = process.argv[2] ?? '../dental/src/main/resources/support/guide.md'
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { CHAPTERS, ROLES } = await server.ssrLoadModule('/src/site/guide/content.ts')
const names = Object.fromEntries(ROLES)
const who = (roles) => (!roles || roles.length === ROLES.length ? '' : ` (кому: ${roles.map((r) => names[r].toLowerCase()).join(', ')})`)
const line = (text) => text.replace(/\s*\n\s*/g, ' ').trim()

const md = ['<!-- Собрано из руководства: dental-frontend, npm run guide:export. Руками не править. -->', '']
for (const chapter of CHAPTERS) {
  for (const section of chapter.sections) {
    md.push(`## Руководство → ${chapter.title} → ${section.title}${who(section.roles ?? chapter.roles)}`, '')
    if (section.text) md.push(line(section.text), '')
    for (const step of section.steps) md.push(`- ${line(step)}`)
    if (section.tip) md.push(`- ${line(section.tip)}`)
    md.push('')
  }
}
writeFileSync(out, md.join('\n'))
await server.close()
console.log(`Руководство: ${CHAPTERS.length} глав → ${out}`)
