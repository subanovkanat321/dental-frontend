import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { About } from './About'
import { Labs } from './Labs'
import { TISH_BOT, TISH_INSTAGRAM, TISH_TELEGRAM } from '../lib/brand'

type Node = Record<string, unknown>

/** Все JSON-LD страницы: каждый — валидный JSON (иначе JSON.parse упадёт), узлы @graph — списком. */
function nodes(file: string): Node[] {
  const html = readFileSync(resolve(import.meta.dirname, '../..', file), 'utf8')
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '')
  expect(scripts.length, file).toBeGreaterThan(0)
  return scripts.flatMap((s) => {
    const data = JSON.parse(s) as Node
    expect(data['@context']).toBe('https://schema.org')
    return (data['@graph'] as Node[] | undefined) ?? [data]
  })
}

const byType = (list: Node[], type: string) => list.find((n) => n['@type'] === type)

test.each(['index.html', 'site/about.html', 'site/labs.html'])('%s: Organization и WebSite с поиском по каталогу — бренд Tish / Тиш / Tish.kg', (file) => {
  const list = nodes(file)
  expect(byType(list, 'Organization')).toMatchObject({
    '@id': 'https://tish.kg/#organization', name: 'Tish', alternateName: ['Тиш', 'Tish.kg', 'tish.kg'], url: 'https://tish.kg/',
    logo: 'https://tish.kg/icon-512.png', sameAs: [TISH_INSTAGRAM, TISH_BOT],
    contactPoint: { '@type': 'ContactPoint', url: TISH_TELEGRAM },
  })
  expect(byType(list, 'WebSite')).toMatchObject({
    name: 'Tish', url: 'https://tish.kg/',
    potentialAction: { '@type': 'SearchAction', target: { urlTemplate: 'https://tish.kg/clinics?q={search_term_string}' }, 'query-input': 'required name=search_term_string' },
  })
})

test.each([
  ['/about', 'site/about.html', 'Tish', <About key="about" />],
  ['/labs', 'site/labs.html', 'Tish для лабораторий', <Labs key="labs" />],
])('%s: SoftwareApplication (бесплатно) и FAQPage — те же вопросы и ответы, что на странице', (_, file, name, page) => {
  const list = nodes(file)
  expect(byType(list, 'SoftwareApplication')).toMatchObject({
    name, applicationCategory: 'BusinessApplication', operatingSystem: 'Web, iOS, Android',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KGS' },
  })
  const faq = (byType(list, 'FAQPage')?.mainEntity ?? []) as { name: string; acceptedAnswer: { text: string } }[]
  const { container } = render(page)
  const onPage = [...container.querySelectorAll('details')].map((d) => ({
    name: d.querySelector('summary')?.textContent ?? '',
    text: (d.querySelector('p')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  }))
  expect(faq.length).toBeGreaterThanOrEqual(5)
  expect(faq.map((q) => ({ name: q.name, text: q.acceptedAnswer.text }))).toEqual(onPage)
})
