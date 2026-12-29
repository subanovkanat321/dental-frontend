import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { newsInSection, tipInSection } from '../more/sectionMatch'
import { sectionHowto } from '../stories/howto'
import { TIPS } from '../tips/catalog'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow, warmSections } from '../test/wait'
import { SUB_HINT_KEY } from './section'

/**
 * Страница раздела на телефоне (layout/SectionHub.tsx, 2026-12-10): второе нажатие на открытый раздел внизу — «‹ Пациенты»,
 * карусель «Новости и советы» раздела (новости по словам раздела, советы раздела, истории «как сделать» по правам роли),
 * подразделы строками.
 * Данные вымышленные.
 */

type Me = Schemas['BookingViewsMe']
const assistant: Me = { ...me, admin: false, reception: false, doctorId: undefined, assistantOf: [1] }
const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined }
/** Врач без руководства: своя касса и «Мой заработок», без «Аналитики» клиники и настройки QR */
const doctor: Me = { ...me, admin: false }

const NEWS: Schemas['TishNewsControllerView'] = { news: [
  { id: 'n-1', sentAt: '2026-12-10T04:00:00Z', title: '📲 QR на оплату — пациент платит с телефона', text: 'Кнопка в карточке приёма.' },
  { id: 'n-2', sentAt: '2026-12-09T04:00:00Z', title: '💎 «Позвать снова»: план есть, не записались', text: 'Первой карточкой.' },
  { id: 'n-3', sentAt: '2026-12-08T04:00:00Z', title: '🗓 Рабочее время по неделям', text: '' },
] }

beforeAll(warmSections, 60_000)

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 760px'), addEventListener() {}, removeEventListener() {} }))
  localStorage.setItem(SUB_HINT_KEY, 'seen')
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

function as(who: Me, news = NEWS) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/tish-news', () => HttpResponse.json(news)),
  )
}

/** Открыть раздел и второе нажатие на него внизу — его страница */
async function openHub(page: string, title: string) {
  window.location.hash = `/${page}`
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Разделы' })
  await screen.findByRole('navigation', { name: `Подразделы: ${title}` })
  await userEvent.click(within(nav).getAllByRole('button', { name: new RegExp(`^${title}`) }).find((b) => !b.closest('.extra'))!)
  return screen.getByRole('region', { name: `Раздел «${title}»` })
}

/** Слайды карусели раздела по порядку: «подпись|заголовок» (листаем стрелкой «›»). */
async function slidesOf(hub: HTMLElement): Promise<string[]> {
  const box = within(hub).getByRole('region', { name: 'Новости и советы раздела' })
  const n = Number(/из (\d+)/.exec(within(box).getByRole('group').getAttribute('aria-label')!)![1])
  const out: string[] = []
  for (let k = 0; k < n; k++) {
    out.push(`${box.querySelector('.promo-label')!.textContent}|${box.querySelector('.promo-title')!.textContent}`)
    if (n > 1) await userEvent.click(within(box).getByRole('button', { name: 'Следующий слайд' }))
  }
  return out
}

/** Дождаться новостей и советов (истории — сразу, остальное — после ответа сервера). */
async function loaded(hub: HTMLElement, first: string) {
  const box = await within(hub).findByRole('region', { name: 'Новости и советы раздела' })
  await waitForSlow(() => expect(box.querySelector('.promo-label')?.textContent).toBe(first))
  return box
}

test('руководитель, «Пациенты»: карусель раздела — новости раздела, советы про «Пациентов», истории; история ведёт куда надо', async () => {
  as(me)
  const hub = await openHub('patients', 'Пациенты')
  const box = await loaded(hub, 'Новость · новое')
  // Кружков, «Совета по разделу» и «Что нового в разделе» отдельными блоками больше нет
  expect(within(hub).queryByRole('list', { name: /^Как сделать/ })).not.toBeInTheDocument()
  expect(within(hub).queryByRole('region', { name: 'Что нового в разделе' })).not.toBeInTheDocument()
  await waitForSlow(() => expect(Number(/из (\d+)/.exec(within(box).getByRole('group').getAttribute('aria-label')!)![1])).toBeGreaterThan(7))
  const slides = await slidesOf(hub)
  // Новости — только со словами раздела: «Позвать снова» — да, «QR на оплату — пациент…» — нет
  expect(slides.filter((x) => x.startsWith('Новость'))).toEqual(['Новость · новое|«Позвать снова»: план есть, не записались'])
  // Советы — про этот раздел: «Показать» ведёт в «Пациентов» или «Подробнее» — в главу «Пациенты» руководства
  const tips = slides.filter((x) => x.startsWith('Совет|')).map((x) => x.slice('Совет|'.length))
  expect(tips.length).toBeGreaterThan(0)
  for (const title of tips) expect(tipInSection(TIPS.find((t) => t.title.endsWith(title))!, 'patients')).toBe(true)
  // Советы и истории — в случайном порядке на заход (2026-12-17): сверяем набор, а не порядок
  expect(slides.filter((x) => x.startsWith('Как сделать|')).map((x) => x.slice('Как сделать|'.length)).sort())
    .toEqual(sectionHowto(me, 'patients').map((x) => x.title).sort())
  expect(sectionHowto(me, 'patients').map((x) => x.title.replace(/\s/g, ' ')))
    .toEqual(['Позвать снова', 'Напоминания', 'Дни рождения', 'Без бота → в бот', 'Лист ожидания', 'План лечения'])

  while (box.querySelector('.promo-title')?.textContent !== 'Позвать снова' || box.querySelector('.promo-label')?.textContent !== 'Как сделать') {
    await userEvent.click(within(box).getByRole('button', { name: 'Следующий слайд' }))
  }
  await userEvent.click(within(box).getByRole('button', { name: /^Как сделать.*Позвать снова/ }))
  const story = await screen.findByRole('dialog')
  expect(within(story).getByRole('heading', { name: 'Кого позвать — считает Tish' })).toBeInTheDocument()
  await userEvent.click(within(story).getByRole('button', { name: 'Открыть «Позвать снова»' }))
  expect(window.location.hash).toBe('#/patients/comeback')
})

test('руководитель, «Касса»: истории про деньги; новостей раздела нет — в карусели их нет', async () => {
  as(me, { news: [NEWS.news![2]!] })
  const hub = await openHub('cash', 'Касса')
  const box = await within(hub).findByRole('region', { name: 'Новости и советы раздела' })
  await waitForSlow(() => expect(['Совет', 'Как сделать']).toContain(box.querySelector('.promo-label')?.textContent))
  const slides = await slidesOf(hub)
  expect(slides.some((x) => x.startsWith('Новость'))).toBe(false)
  expect(slides.filter((x) => x.startsWith('Как сделать|')).map((x) => x.slice('Как сделать|'.length)).sort())
    .toEqual(['Принять оплату', 'QR на оплату', 'Рассрочка', 'Цель месяца', 'Должники'].sort())
})

test('истории по правам: ассистенту — без «Позвать снова» и без денег; регистратуре — без плана лечения; врачу — своя цель, без настройки QR', () => {
  const titles = (who: Me, page: 'patients' | 'cash') => sectionHowto(who, page).map((s) => s.title)
  expect(titles(assistant, 'patients')).toEqual(['Напоминания', 'Дни рождения', 'Без бота → в бот', 'Лист ожидания', 'План лечения'])
  expect(titles(assistant, 'cash')).toEqual([])
  expect(titles(reception, 'patients')).not.toContain('План лечения')
  // Регистратура без кресла: у «Кассы» два подраздела, страницы раздела нет — нет и историй
  expect(titles(reception, 'cash')).toEqual([])
  const cash = sectionHowto(doctor, 'cash')
  expect(cash.find((s) => s.id === 'hub-c-goal')?.slides.map((s) => s.key)).toEqual(['mine'])
  expect(cash.find((s) => s.id === 'hub-c-qr')?.slides.map((s) => s.key)).toEqual(['scan'])
  expect(cash.find((s) => s.id === 'hub-c-installments')?.slides.map((s) => s.key)).toEqual(['plan'])
  // Где набор уже есть в «Ещё» — тот же id: посмотрели в одном месте — серое кольцо и в другом
  expect(sectionHowto(me, 'patients').map((s) => s.id)).toContain('howto-napominaniya')
})

test('совет и новости раздела: по адресу «Показать» / главе руководства и по словам заголовка с начала слова', () => {
  const cash = TIPS.filter((t) => tipInSection(t, 'cash'))
  expect(cash.length).toBeGreaterThan(0)
  for (const t of cash) {
    const a = t.action
    expect('show' in a ? a.show.startsWith('cash') : 'guide' in a && a.guide.startsWith('kassa/')).toBe(true)
  }
  expect(TIPS.filter((t) => tipInSection(t, 'patients')).every((t) => !('show' in t.action) || t.action.show.startsWith('patients'))).toBe(true)
  const n = (title: string) => ({ id: 'x', title })
  expect(newsInSection(n('Рассрочка: кто просрочил платёж'), 'cash')).toBe(true)
  expect(newsInSection(n('Напоминание ботом о долге'), 'cash')).toBe(true)
  expect(newsInSection(n('Пригласить в бот одной ссылкой'), 'patients')).toBe(true)
  // «бот» — с начала слова: «работа» не в счёт
  expect(newsInSection(n('Работа с графиком смен'), 'patients')).toBe(false)
  expect(newsInSection(n('Склад: материалы и товары'), 'cash')).toBe(false)
})
