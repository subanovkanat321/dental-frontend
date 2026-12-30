import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { PriceChecklist } from '../lib/PriceChecklist'
import { checklistForTopic } from '../lib/priceChecklistKind'
import { server } from '../test/server'
import { ClinicPrices } from './ClinicPrices'
import type { Estimate } from './PriceHonesty'
import { Prices, type PricePage } from './Prices'
import type { ClinicPage } from './web'

afterEach(() => window.history.replaceState(null, '', '/'))

// Клиники и цены — вымышленные
const FULL: Estimate = {
  slug: 'implant', title: 'Имплант под ключ', pricesUrl: '/prices/implantaciya', totalSom: 63800,
  steps: [
    { stage: 'Консультация', service: 'Консультация хирурга', priceSom: 800 },
    { stage: 'КТ или снимок', service: 'КТ челюсти', priceSom: 2500 },
    { stage: 'Имплант', service: 'Имплант Osstem', priceSom: 39500, unit: 'за один имплант' },
    { stage: 'Формирователь или абатмент', service: 'Формирователь', priceSom: 3000 },
    { stage: 'Коронка', service: 'Коронка на имплант', priceSom: 18000 },
  ],
  missing: [], note: 'Не входят наращивание кости и синус-лифтинг.', disclaimer: 'Ориентир. Точную сумму врач назовёт после осмотра.',
}
const PARTIAL: Estimate = {
  ...FULL, totalSom: undefined, steps: FULL.steps.filter((s) => s.stage !== 'Формирователь или абатмент'), missing: ['Формирователь или абатмент'],
}

const PAGE: PricePage = {
  spread: { count: 2, minSom: 3000, medianSom: 4000, maxSom: 5000, cheapestName: 'Полный Прайс Тест', cheapestUrl: '/c/full1' },
  slug: 'implantaciya', title: 'Имплантация зубов', h1: 'Имплантация зубов в Бишкеке — цены в 2 клиниках', description: '…',
  path: '/prices/implantaciya', canonical: '/prices/implantaciya', where: 'в Бишкеке', intro: ['Имплантация — …'],
  clinics: [
    { name: 'Полный Прайс Тест', pageUrl: '/c/full1', priceSom: 3000, services: [{ name: 'Формирователь', priceSom: 3000 }],
      rating: { count: 0 }, estimate: FULL },
    { name: 'Без абатмента Тест', pageUrl: '/c/part1', priceSom: 30000, services: [{ name: 'Установка импланта', priceSom: 30000 }],
      rating: { count: 0 }, estimate: PARTIAL },
  ],
  minSom: 3000, maxSom: 30000, faq: [], cities: [], related: [], articles: [{ slug: 'skolko-stoit-implant', title: 'Сколько стоит имплант в Бишкеке', url: '/articles/skolko-stoit-implant' }], updatedOn: '2026-12-01',
  fullPrice: { title: 'Имплант под ключ', stages: ['КТ или снимок', 'Имплант', 'Формирователь или абатмент', 'Коронка'], optional: ['Консультация'],
    minSom: 63800, maxSom: 63800, count: 1, note: 'Не входят наращивание кости.', disclaimer: 'Ориентир.' },
}

test('страница цен: «Сколько стоит всё лечение» — этапы и ≈ от; у клиники ≈ сумма с раскрытием или «уточните у клиники»', async () => {
  window.history.replaceState(null, '', '/prices/implantaciya')
  server.use(http.get('*/web/prices/implantaciya', () => HttpResponse.json(PAGE)))
  render(<Prices />)
  const box = await screen.findByRole('region', { name: 'Сколько стоит всё лечение' })
  expect(box).toHaveTextContent('КТ или снимок + имплант + формирователь или абатмент + коронка')
  expect(box).toHaveTextContent(/≈ от 63\s800 сом за всё — в 1 клинике/)
  const [full, partial] = Array.from(screen.getByRole('list', { name: 'Клиники и цены' }).querySelectorAll<HTMLElement>('.price-row'))
  expect(full).toHaveTextContent(/≈ 63\s800 сом за всё/)
  await userEvent.click(within(full!).getByText('Из чего складывается'))
  expect(full).toHaveTextContent(/Имплант Osstem · за один имплант/)
  expect(full).toHaveTextContent(/от 39\s500 сом/)
  expect(partial).toHaveTextContent('уточните у клиники: формирователь или абатмент')
  expect(partial).not.toHaveTextContent('сом за всё')
})

test('полная цена диапазоном «≈ от … до …», когда суммы клиник разные', async () => {
  window.history.replaceState(null, '', '/prices/implantaciya')
  const range = { ...PAGE, fullPrice: { ...PAGE.fullPrice!, maxSom: 84000, count: 2 } } satisfies PricePage
  server.use(http.get('*/web/prices/implantaciya', () => HttpResponse.json(range)))
  render(<Prices />)
  const box = await screen.findByRole('region', { name: 'Сколько стоит всё лечение' })
  expect(box).toHaveTextContent(/≈ от 63\s800 до 84\s000 сом за всё — в 2 клиниках/)
})

test('страница клиники: прайс и «Сколько стоит всё лечение» из /web/prices/clinic/{code}', async () => {
  server.use(http.get('*/web/prices/clinic/full1', () => HttpResponse.json([FULL] satisfies Estimate[])))
  const page = { name: 'Полный Прайс Тест', doctors: [], services: [{ name: 'КТ челюсти', durationMinutes: 30, priceSom: 2500 }], settingUp: false } satisfies ClinicPage
  render(<ClinicPrices page={page} code="full1" lang="ru" />)
  const block = await screen.findByRole('region', { name: 'Сколько стоит всё лечение' })
  expect(block).toHaveTextContent('Имплант под ключ')
  expect(block).toHaveTextContent(/≈ 63\s800 сом за всё/)
  expect(screen.getAllByText('КТ челюсти').length).toBeGreaterThan(0)
})

test('кыргызская страница клиники просит этапы по-кыргызски (?lang=ky)', async () => {
  const KY: Estimate = { ...FULL, title: 'Имплант толугу менен (под ключ)', steps: [{ stage: 'КТ же сүрөт', service: 'КТ челюсти', priceSom: 2500 }] }
  server.use(http.get('*/web/prices/clinic/full1', ({ request }) =>
    HttpResponse.json((new URL(request.url).searchParams.get('lang') === 'ky' ? [KY] : [FULL]) satisfies Estimate[])))
  const page = { name: 'Полный Прайс Тест', doctors: [], services: [{ name: 'КТ челюсти', durationMinutes: 30, priceSom: 2500 }], settingUp: false } satisfies ClinicPage
  render(<ClinicPrices page={page} code="full1" lang="ky" />)
  const block = await screen.findByRole('region', { name: 'Толук дарылоо канча турат' })
  expect(block).toHaveTextContent('Имплант толугу менен (под ключ)')
  expect(block).not.toHaveTextContent('Имплант под ключ')
})

test('страница клиники без этапов в прайсе — блока полной цены нет', async () => {
  const page = { name: 'Клиника Тест', doctors: [], services: [{ name: 'Чистка', durationMinutes: 30, priceSom: 2000 }], settingUp: false } satisfies ClinicPage
  render(<ClinicPrices page={page} code="none1" lang="ky" />)
  expect(await screen.findByText('Кызматтардын баалары')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Толук дарылоо канча турат' })).not.toBeInTheDocument()
})

test('«за что цена» после цены и постоянная сноска под прайсом клиники', async () => {
  const page = { name: 'Клиника Тест', doctors: [], settingUp: false,
    services: [{ name: 'Лечение кариеса', durationMinutes: 60, priceSom: 1500, unit: 'за один зуб' }] } satisfies ClinicPage
  render(<ClinicPrices page={page} code="none1" lang="ru" />)
  const item = (await screen.findByText('Лечение кариеса')).closest('li')!
  expect(item).toHaveTextContent(/от 1\s500 сомза один зуб/)
  expect(screen.getByText(/Цена — за одну услугу\. Может стать выше, если нужен снимок/)).toBeInTheDocument()
})

test('чек-лист «Что уточнить, когда сравниваете цены» — на странице цен имплантации, на кыргызском — свой текст', async () => {
  window.history.replaceState(null, '', '/prices/implantaciya')
  server.use(http.get('*/web/prices/implantaciya', () => HttpResponse.json(PAGE)))
  render(<Prices />)
  expect(await screen.findByText('✅ Что уточнить, когда сравниваете цены')).toBeInTheDocument()
  expect(screen.getByText('Какой бренд и страна импланта')).toBeVisible()
  const { unmount } = render(<PriceChecklist kind="BRACES" lang="ky" open />)
  expect(screen.getByText('✅ Бааларды салыштырганда эмнени тактоо керек')).toBeInTheDocument()
  expect(screen.getByText('Брекеттер алынгандан кийин ретейнер киреби')).toBeInTheDocument()
  unmount()
  expect(checklistForTopic('udalenie-zuba')).toBeNull()
  expect(checklistForTopic('viniry')).toBe('CROWN')
})

test('«Спросить в WhatsApp» у услуги и полной цены — только если у клиники есть WhatsApp; «Нашли неточность» — в поддержку Tish', async () => {
  server.use(
    http.get('*/web/prices/clinic/wa1', () => HttpResponse.json([FULL] satisfies Estimate[])),
    http.get('*/web/links', () => HttpResponse.json({ supportWhatsapp: '996700000999', supportUrl: 'https://t.me/tish_support_test' })),
  )
  const page = { name: 'Клиника Тест', doctors: [], settingUp: false, whatsapp: '996700000111',
    services: [{ name: 'Лечение кариеса', durationMinutes: 60, priceSom: 1500 }] } satisfies ClinicPage
  const { unmount } = render(<ClinicPrices page={page} code="wa1" lang="ru" />)
  const ask = await screen.findByRole('link', { name: 'Спросить в WhatsApp: Лечение кариеса' })
  expect(ask).toHaveAttribute('href', `https://wa.me/996700000111?text=${encodeURIComponent('Здравствуйте! Пишу с tish.kg. Хочу записаться: Лечение кариеса')}`)
  expect(await screen.findByRole('link', { name: 'Спросить в WhatsApp: Имплант под ключ' })).toHaveTextContent('Спросить в WhatsApp')
  expect(screen.getByText(/Нашли неточность или устаревшую цену\? Напишите нам — исправим/)).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toContain('https://wa.me/996700000999?text='))
  expect(decodeURIComponent(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')!)).toContain(window.location.origin)
  expect(screen.getByRole('link', { name: 'Telegram' }).getAttribute('href')).toMatch(/^https:\/\/t\.me\/tish_support_test\?text=/)
  unmount()

  // Без WhatsApp у клиники — кнопок «Спросить» нет
  render(<ClinicPrices page={{ ...page, whatsapp: undefined }} code="wa1" lang="ru" />)
  await screen.findByRole('region', { name: 'Сколько стоит всё лечение' })
  expect(screen.queryByRole('link', { name: /Спросить в WhatsApp/ })).not.toBeInTheDocument()
})
