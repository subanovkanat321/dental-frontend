import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'

import type { Schemas } from '../api/client'
import { useClinicFilter } from '../lib/clinicSearch'
import { server } from '../test/server'
import { ClinicPicker } from './ClinicPicker'
import type { PriceTopic } from './Prices'
import type { DirectoryClinic } from './web'

/** «Подобрать клинику» на главной и в /clinics: город запоминается, кнопки, «почему здесь», «Где дешевле», «Опишите…». Всё вымышленное. */
const svc = (name: string, priceSom: number, topics: string[]) => ({ name, priceSom, group: 'THERAPY' as const, topics })

const CLINICS: DirectoryClinic[] = [
  { name: 'Ак-Тиш', pageUrl: '/c/aktish', city: 'Бишкек', address: 'ул. Киевская 95', doctors: [], rating: { average: 5, count: 4 },
    services: [svc('Лечение кариеса', 2500, ['lechenie-kariesa']), svc('Консультация', 500, ['konsultaciya-stomatologa'])], kids: true, evenings: true, bookingUrl: '/c/aktish#book' },
  // Ссылки — как их отдаёт loadClinics: с меткой «с tish.kg»
  { name: 'Улыбка', pageUrl: '/c/smile?from=tish', city: 'Бишкек', address: 'мкр. Джал 12', doctors: [], rating: { average: 4.8, count: 80 },
    services: [svc('Пломба', 3200, ['lechenie-kariesa']), svc('Канал', 6000, ['lechenie-kanalov'])], installments: true, bookingUrl: '/c/smile?from=tish#book' },
  { name: 'Ош Дент', pageUrl: '/c/osh', city: 'Ош', address: 'ул. Ленина 1', doctors: [], services: [svc('Пломба', 1500, ['lechenie-kariesa'])] },
]

const spread = (minSom: number, medianSom: number, maxSom: number, count: number, cheapestName: string, cheapestUrl: string) =>
  ({ count, minSom, medianSom, maxSom, cheapestName, cheapestUrl })

const TOPICS: PriceTopic[] = [
  { slug: 'lechenie-kariesa', title: 'Лечение кариеса и пломба', genitive: 'лечение кариеса и пломбу', url: '/prices/lechenie-kariesa', count: 3, minSom: 1500,
    words: ['кариес'], spread: spread(1500, 2500, 3200, 3, 'Ош Дент', '/c/osh'),
    cities: [{ slug: 'bishkek', name: 'Бишкек', count: 2, where: 'в Бишкеке', spread: spread(2500, 2850, 3200, 2, 'Ак-Тиш', '/c/aktish') },
      { slug: 'osh', name: 'Ош', count: 1, where: 'в Оше', spread: spread(1500, 1500, 1500, 1, 'Ош Дент', '/c/osh') }] },
  { slug: 'lechenie-kanalov', title: 'Лечение каналов', genitive: 'лечение каналов зуба', url: '/prices/lechenie-kanalov', count: 1, minSom: 6000,
    words: ['канал'], spread: spread(6000, 6000, 6000, 1, 'Улыбка', '/c/smile'), cities: [] },
]

/** Как на главной: город — из общего фильтра списка (useClinicFilter, помнит выбор в браузере). */
function Page({ lang = 'ru' }: { lang?: 'ru' | 'ky' }) {
  const filter = useClinicFilter(CLINICS, (c) => [c.name], { searchFrom: 0 })
  const [, rerender] = useState(0)
  return (
    <>
      <ClinicPicker clinics={CLINICS} topics={TOPICS} lang={lang} city={filter.city} cities={filter.cities} onCity={(c) => { filter.setCity(c); rerender((n) => n + 1) }} />
      <p data-testid="shown">{filter.shown.map((c) => c.name).join(', ')}</p>
    </>
  )
}

beforeEach(() => localStorage.clear())

test('город крупно и запоминается: «Ош» — и после перезагрузки страницы снова Ош; список ниже — того же города', async () => {
  const user = userEvent.setup()
  const first = render(<Page />)
  const cities = screen.getByRole('group', { name: 'Город' })
  await user.click(within(cities).getByRole('button', { name: /Ош/ }))
  expect(within(cities).getByRole('button', { name: /Ош/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('shown')).toHaveTextContent(/^Ош Дент$/)
  expect(localStorage.getItem('clinics.city')).toBe('Ош')
  first.unmount()
  render(<Page />)
  expect(within(screen.getByRole('group', { name: 'Город' })).getByRole('button', { name: /Ош/ })).toHaveAttribute('aria-pressed', 'true')
})

test('услуга + «Дешевле всего»: «Где дешевле» по ценам сервера и у каждой клиники — почему она здесь', async () => {
  localStorage.setItem('clinics.city', 'Бишкек')
  const user = userEvent.setup()
  render(<Page />)
  await user.click(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Кариес и пломба' }))
  const cheapest = screen.getByRole('region', { name: 'Где дешевле' })
  expect(cheapest).toHaveTextContent('Самая доступная цена на лечение кариеса и пломбу в Бишкеке — Ак-Тиш, от 2 500 сом')
  expect(cheapest).toHaveTextContent(/Обычно\s*2\s850/)
  expect(cheapest).toHaveTextContent('окончательная цена — после осмотра')
  expect(within(cheapest).getByRole('link', { name: /Сравнить все цены/ })).toHaveAttribute('href', '/prices/lechenie-kariesa/bishkek')

  await user.click(within(screen.getByRole('group', { name: 'Что важнее' })).getByRole('button', { name: /Дешевле всего/ }))
  const cards = screen.getAllByRole('listitem').filter((li) => li.classList.contains('finder-card'))
  expect(cards.map((c) => within(c).getByRole('heading').textContent)).toEqual(['Ак-Тиш', 'Улыбка'])
  expect(within(cards[0]!).getByRole('list', { name: 'Почему здесь' })).toHaveTextContent('Кариес и пломба — от 2 500 сом, дешевле всех в Бишкеке')
  expect(within(cards[1]!).getByRole('list', { name: 'Почему здесь' })).toHaveTextContent('★ 4,8 по 80 проверенным отзывам')
  expect(within(cards[0]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/aktish#book')
})

test('«Лучшая оценка» — байесовская: 4,8 по 80 выше 5,0 по 4, у второй — «мало отзывов»', async () => {
  localStorage.setItem('clinics.city', 'Бишкек')
  const user = userEvent.setup()
  render(<Page />)
  await user.click(screen.getByRole('button', { name: /Лучшая оценка/ }))
  const cards = screen.getAllByRole('listitem').filter((li) => li.classList.contains('finder-card'))
  expect(cards[0]).toHaveTextContent('Улыбка')
  expect(cards[0]).toHaveTextContent('лучшая оценка в Бишкеке')
  expect(cards[1]).toHaveTextContent('★ 5,0 · мало отзывов (4)')
  // Кнопок без подходящих клиник нет: «Рассрочка» есть (у «Улыбки»), английского нет ни у кого
  expect(screen.getByRole('button', { name: /Рассрочка/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /English/ })).not.toBeInTheDocument()
})

test('«Опишите, что беспокоит»: без ИИ понимает «болит зуб ночью» → каналы, «не диагноз», «Свободно сегодня»', async () => {
  localStorage.setItem('clinics.city', 'Бишкек')
  server.use(http.get('*/web/free-today', () => HttpResponse.json([{ bookingUrl: '/c/smile?at=1#book', clinicCode: 'smile', clinicName: 'Улыбка',
    doctorId: 1, doctorName: 'Айгуль Асанова', durationMinutes: 30, pageUrl: '/c/smile', serviceName: 'Осмотр', serviceTypeId: 1,
    startAt: new Date(Date.now() + 2 * 3600_000).toISOString() }] satisfies Schemas['FreeTodayWindow'][])))
  const user = userEvent.setup()
  render(<Page />)
  await user.type(screen.getByRole('textbox', { name: 'Опишите, что беспокоит' }), 'Болит зуб ночью{Enter}')
  const answer = await screen.findByRole('status')
  expect(answer).toHaveTextContent('Похоже, вам нужно: Лечение каналов')
  expect(answer).toHaveTextContent('Это не диагноз')
  expect(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Лечение каналов' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(await within(answer).findByRole('button', { name: /Свободно сегодня/ }))
  const card = screen.getAllByRole('listitem').find((li) => li.classList.contains('finder-card'))!
  expect(card).toHaveTextContent(/Сегодня свободно в \d\d:\d\d/)
  expect(within(card).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/smile?at=1&from=tish#book')
})

test('не поняли — ИИ только по кнопке и только если сервер разрешил; текст — в теле запроса', async () => {
  let body: unknown = null
  server.use(http.get('*/web/concern', () => HttpResponse.json({ ai: true } satisfies Schemas['ConcernControllerInfo'])),
    http.post('*/web/concern', async ({ request }) => {
      body = await request.json()
      expect(request.headers.get('X-Dental-Web')).toBe('1')
      return HttpResponse.json({ topic: 'lechenie-kariesa', urgent: false, kids: false } satisfies Schemas['ConcernControllerAnswer'])
    }))
  const user = userEvent.setup()
  render(<Page />)
  await user.type(screen.getByRole('textbox', { name: 'Опишите, что беспокоит' }), 'что-то странное{Enter}')
  expect(screen.getByRole('status')).toHaveTextContent('Не поняли')
  await user.click(await screen.findByRole('button', { name: /Спросить ИИ/ }))
  expect(await screen.findByText('Кариес и пломба', { selector: 'strong' })).toBeInTheDocument()
  expect(body).toEqual({ text: 'что-то странное' })
})

test('по-кыргызски: город, кнопки и «почему здесь»', async () => {
  localStorage.setItem('clinics.city', 'Бишкек')
  const user = userEvent.setup()
  render(<Page lang="ky" />)
  expect(screen.getByRole('heading', { name: 'Клиника тандап берели' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Эң арзан/ }))
  expect(screen.getAllByRole('listitem').find((li) => li.classList.contains('finder-card'))).toHaveTextContent('Консультация — 500 сомдон')
})

/** Карточки подборки (не карточки списка ниже). */
const pickCards = () => screen.queryAllByRole('listitem').filter((li) => li.classList.contains('finder-card'))

describe('«ничего не происходит» (2026-12-04): ответ сразу под кнопками', () => {
  test('услуга + «Подобрать» с пустым полем — подборка видна, без «Не поняли»', async () => {
    localStorage.setItem('clinics.city', 'Бишкек')
    const user = userEvent.setup()
    render(<Page />)
    await user.click(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Кариес и пломба' }))
    expect(screen.getByText('Нашли 2 клиники в Бишкеке')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Подобрать' }))
    expect(screen.queryByText(/Не поняли/)).not.toBeInTheDocument()
    expect(pickCards().map((c) => within(c).getByRole('heading').textContent)).toEqual(['Улыбка', 'Ак-Тиш'])
    expect(screen.getByText(/Подходит: 2/)).toHaveTextContent('Подходит: 2 · Кариес и пломба')
  })

  test('кнопка «Что важнее» сразу меняет число и подборку', async () => {
    localStorage.setItem('clinics.city', 'Бишкек')
    const user = userEvent.setup()
    render(<Page />)
    expect(screen.getByText('2 клиники в Бишкеке')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Рассрочка/ }))
    expect(screen.getByText('Нашли 1 клинику в Бишкеке')).toBeInTheDocument()
    expect(pickCards().map((c) => within(c).getByRole('heading').textContent)).toEqual(['Улыбка'])
    await user.click(screen.getByRole('button', { name: /Дешевле всего/ }))
    // «Дешевле всего» вместо рассрочки: консультация 500 сом у Ак-Тиш — первой
    expect(pickCards().map((c) => within(c).getByRole('heading').textContent)).toEqual(['Ак-Тиш'])
  })

  test('пустое поле и ни одной кнопки — «Подобрать» показывает лучшие клиники города', async () => {
    localStorage.setItem('clinics.city', 'Бишкек')
    const user = userEvent.setup()
    render(<Page />)
    expect(pickCards()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Подобрать' }))
    expect(screen.queryByText(/Не поняли/)).not.toBeInTheDocument()
    expect(pickCards()).toHaveLength(2)
    expect(within(pickCards()[0]!).getByRole('link', { name: 'Записаться' })).toHaveAttribute('href', '/c/smile?from=tish#book')
  })

  test('точно ничего не подходит — ближайшее и какое условие ослабили', async () => {
    localStorage.setItem('clinics.city', 'Бишкек')
    const user = userEvent.setup()
    render(<Page />)
    await user.click(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Лечение каналов' }))
    await user.click(screen.getByRole('button', { name: /Детский врач/ }))
    expect(screen.getByText('Точно под «Детский врач» в Бишкеке пока ничего — показываем без этого условия.')).toBeInTheDocument()
    expect(pickCards().map((c) => within(c).getByRole('heading').textContent)).toEqual(['Улыбка'])
  })

  test('в городе нет услуги — остаёмся в городе: другие клиники и почему', async () => {
    localStorage.setItem('clinics.city', 'Ош')
    const user = userEvent.setup()
    render(<Page />)
    await user.click(within(screen.getByRole('group', { name: 'Услуга' })).getByRole('button', { name: 'Лечение каналов' }))
    expect(screen.getByText('«Лечение каналов» пока нет в прайсах клиник в Оше — показываем другие клиники, услугу уточните при записи.')).toBeInTheDocument()
    expect(pickCards().map((c) => within(c).getByRole('heading').textContent)).toEqual(['Ош Дент'])
  })

  test('«Посмотреть клиники (N)» — к подборке: прокрутка и фокус на заголовок подборки', async () => {
    localStorage.setItem('clinics.city', 'Бишкек')
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const user = userEvent.setup()
    render(<Page />)
    await user.click(screen.getByRole('button', { name: /Лучшая оценка/ }))
    await user.click(screen.getByRole('button', { name: 'Посмотреть клиники (2)' }))
    const results = screen.getByText(/Подходит: 2/).closest('.finder-results')!
    expect(results).toHaveFocus()
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
    expect(within(results as HTMLElement).getAllByRole('link', { name: 'Записаться' })).toHaveLength(2)
    // @ts-expect-error — убираем заглушку jsdom
    delete Element.prototype.scrollIntoView
  })
})
