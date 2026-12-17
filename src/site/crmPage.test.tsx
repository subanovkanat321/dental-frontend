import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'

import { Crm } from './Crm'
import { CRM_FAQ } from './crmFaq'

const FILE = resolve(import.meta.dirname, '../../site/crm.html')
const ROOT = /<div id="root">[\s\S]*?<\/div>\n {4}<script type="module"/
const LD = /<script type="application\/ld\+json">[\s\S]*?<\/script>/

/** FAQPage из CRM_FAQ — тот же текст, что на странице. */
function faqLd(): string {
  const data = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: CRM_FAQ.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
  }
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/^/gm, '      ')}\n    </script>`
}

const markup = () => renderToStaticMarkup(<Crm />)

// UPDATE_CRM_HTML=1 — переписать статичный HTML и JSON-LD в site/crm.html по компоненту
if (process.env.UPDATE_CRM_HTML) {
  const html = readFileSync(FILE, 'utf8').replace(ROOT, `<div id="root">${markup()}</div>\n    <script type="module"`).replace(LD, faqLd())
  writeFileSync(FILE, html)
}

const html = readFileSync(FILE, 'utf8')

test('site/crm.html: робот без JS видит ту же страницу, что рисует Crm.tsx', () => {
  expect(html.match(ROOT)?.[0]).toBe(`<div id="root">${markup()}</div>\n    <script type="module"`)
  expect(html).toContain('<title>CRM для стоматологии в Кыргызстане — бесплатно | Tish</title>')
  expect(html).toContain('<link rel="canonical" href="https://tish.kg/crm" />')
  for (const href of ['/about', '/tour', '/join#form', '/start', '/start?from=header', '/login']) expect(markup()).toContain(`href="${href}"`)
})

test('site/crm.html: FAQPage — валидный JSON, вопросы и ответы — из CRM_FAQ (6–8)', () => {
  expect(CRM_FAQ.length).toBeGreaterThanOrEqual(6)
  expect(CRM_FAQ.length).toBeLessThanOrEqual(8)
  const ld = html.match(LD)?.[0] ?? ''
  const data = JSON.parse(ld.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')) as { '@type': string; mainEntity: { name: string; acceptedAnswer: { text: string } }[] }
  expect(data['@type']).toBe('FAQPage')
  expect(data.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(CRM_FAQ)
  expect(ld).toBe(faqLd())
})

test('/crm#compare: Tish — тетрадь — программа записи; «Чего в Tish пока нет»; без цен Tish и названий программ', async () => {
  const { render, screen, within } = await import('@testing-library/react')
  const { COMPARE, COMPARE_COLUMNS, NOT_YET } = await import('./crmCompare')
  render(<Crm />)
  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([...COMPARE_COLUMNS])
  expect(within(table).getAllByRole('rowheader')).toHaveLength(COMPARE.length)
  // У каждой строки три ответа, отметка читается словами
  for (const row of COMPARE) expect(row.slice(1)).toHaveLength(3)
  expect(within(table).getAllByRole('img', { name: 'Да' }).length).toBeGreaterThanOrEqual(COMPARE.length)
  const notYet = screen.getByRole('region', { name: 'Чего в Tish пока нет' })
  expect(within(notYet).getAllByRole('listitem')).toHaveLength(NOT_YET.length)
  const text = [...COMPARE.flat(2), ...NOT_YET.flat()].join(' ')
  expect(text).not.toMatch(/\d\s?сом|\$|тариф|бесплатн/i)
  expect(markup()).toContain('id="compare"')
})
