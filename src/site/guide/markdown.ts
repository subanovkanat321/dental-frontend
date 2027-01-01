import { menuMapMarkdown } from '../../search/menuMap'
import { CHAPTERS, ROLES } from './content'

const line = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim()

/**
 * «Руководство Tish» одним markdown — для помощника бэкенда (`support/guide.md`): Tish AI и «Альтрон» ищут по нему вместе
 * с базой знаний. В конце — карта меню (`search/menuMap.ts`): где какой экран и кому он виден. Файл пишет
 * `npm run guide:export`; сторож `src/help/known.test.ts` сверяет его с этим текстом, чтобы помощник не читал вчерашнее.
 */
export function guideMarkdown(): string {
  const names = Object.fromEntries(ROLES)
  const who = (roles: readonly (typeof ROLES)[number][0][] | undefined) =>
    !roles || roles.length === ROLES.length ? '' : ` (кому: ${roles.map((r) => names[r]!.toLowerCase()).join(', ')})`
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
  return `${md.join('\n')}\n${menuMapMarkdown()}`
}
