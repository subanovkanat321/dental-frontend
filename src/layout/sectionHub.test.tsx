import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { newsInSection, tipInSection } from '../more/sectionMatch'
import { sectionHowto } from '../stories/howto'
import { TIPS } from '../tips/catalog'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { SUB_HINT_KEY } from './section'

/**
 * Страница раздела на телефоне (layout/SectionHub.tsx, 2026-12-10): второе нажатие на открытый раздел внизу — «‹ Пациенты»,
 * истории «как сделать» раздела по правам роли, подразделы строками, «Совет по разделу» и «Что нового в разделе».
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

const storyTitles = (hub: HTMLElement, title: string) => within(within(hub).getByRole('list', { name: `Как сделать: ${title}` }))
  .getAllByRole('button').map((b) => b.querySelector('.story-label')?.textContent)

test('руководитель, «Пациенты»: истории раздела, совет только про «Пациентов», новости раздела; история открывается и ведёт куда надо', async () => {
  as(me)
  const hub = await openHub('patients', 'Пациенты')
  expect(storyTitles(hub, 'Пациенты')).toEqual(['Позвать снова', 'Напоминания', 'Дни рождения', 'Без бота → в бот', 'Лист ожидания', 'План лечения'])
  // Совет — про этот раздел: «Показать» ведёт в «Пациентов» или «Подробнее» — в главу «Пациенты» руководства
  const tip = hub.querySelector<HTMLElement>('.tip-block')!
  expect(within(tip).getByText('Совет по разделу')).toBeInTheDocument()
  const tipId = TIPS.find((t) => t.title === within(tip).getByRole('heading', { level: 2 }).textContent)!
  expect(tipInSection(tipId, 'patients')).toBe(true)
  // «Что нового в разделе» — только новости со словами раздела: «Позвать снова» — да, «QR на оплату — пациент…» — нет
  const news = within(hub).getByRole('region', { name: 'Что нового в разделе' })
  expect(within(news).getAllByRole('button').map((b) => b.querySelector('.news-title')?.textContent)).toEqual(['💎 «Позвать снова»: план есть, не записались'])

  await userEvent.click(within(hub).getByRole('button', { name: /^Позвать снова/ }))
  const story = await screen.findByRole('dialog')
  expect(within(story).getByRole('heading', { name: 'Кого позвать — считает Tish' })).toBeInTheDocument()
  await userEvent.click(within(story).getByRole('button', { name: 'Открыть «Позвать снова»' }))
  expect(window.location.hash).toBe('#/patients/comeback')
})

test('руководитель, «Касса»: истории про деньги; новостей раздела нет — блока нет', async () => {
  as(me, { news: [NEWS.news![2]!] })
  const hub = await openHub('cash', 'Касса')
  expect(storyTitles(hub, 'Касса')).toEqual(['Принять оплату', 'QR на оплату', 'Рассрочка', 'Цель месяца', 'Должники'])
  expect(within(hub).queryByRole('region', { name: 'Что нового в разделе' })).not.toBeInTheDocument()
})

test('истории по правам: ассистенту — без «Позвать снова» и без денег; регистратуре — без плана лечения; врачу — своя цель, без настройки QR', () => {
  const titles = (who: Me, page: 'patients' | 'cash') => sectionHowto(who, page).map((s) => s.title)
  expect(titles(assistant, 'patients')).toEqual(['Напоминания', 'Дни рождения', 'Без бота → в бот', 'Лист ожидания', 'План лечения'])
  expect(titles(assistant, 'cash')).toEqual([])
  expect(titles(reception, 'patients')).not.toContain('План лечения')
  // Регистратура без кресла: у «Кассы» нет подразделов — нет и страницы с историями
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
