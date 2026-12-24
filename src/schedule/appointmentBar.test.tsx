import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, meArrivals } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { AppointmentPanel } from './AppointmentPanel'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']

// Вымышленный пациент «Бакыт Тестов»; приём сегодня, время уже наступило
const base = appointment(30, 1, '00:05', 'Бакыт Тестов', { version: 1, serviceName: 'Лечение кариеса' })
// До прихода: время приёма идёт сейчас (иначе следующий шаг — сразу «Приём состоялся»)
const currentVisit = () => ({ ...base, startAt: new Date(Date.now() - 5 * 60_000).toISOString(), endAt: new Date(Date.now() + 25 * 60_000).toISOString() })
const reception: Me = { ...me, admin: false, doctor: true, reception: true, doctorId: undefined }
const assistant: Me = { ...me, admin: false, doctor: true, doctorId: undefined, assistantOf: [1] }

function phoneScreen(on: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, writable: true,
    value: on ? (q: string) => ({ matches: q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) : undefined,
  })
}

function backend() {
  const sent: unknown[] = []
  server.use(
    http.post('*/api/appointments/:id/status', async ({ request }) => {
      sent.push(await request.json())
      return HttpResponse.json({ ...base, status: 'DONE' })
    }),
    http.get('*/api/appointments/:id/note', () => HttpResponse.json({ editable: true, sectionsOn: false } satisfies Schemas['ChartControllerNoteView'])),
  )
  return sent
}

function renderPanel(a: Appointment, who: Me = me) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><AppointmentPanel appointment={a} me={who} onClose={() => {}} /></QueryClientProvider>)
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

afterEach(() => phoneScreen(false))

test('телефон: следующий шаг — внизу закреплённой панелью, в строке статуса не дублируется', async () => {
  phoneScreen(true)
  const sent = backend()
  const panel = renderPanel({ ...base, arrivedAt: new Date().toISOString(), inChairAt: new Date().toISOString() })
  const bar = within(panel).getByRole('toolbar', { name: 'Действия с приёмом' })
  expect(within(panel).getAllByRole('button', { name: 'Приём состоялся' })).toHaveLength(1)
  await userEvent.click(within(bar).getByRole('button', { name: 'Приём состоялся' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ status: 'DONE' })
})

test('телефон: «🗓️ Перенести» — в строке статуса, в «⋯» его нет (задача, лаборатория, показать пациенту); нажали — форма', async () => {
  phoneScreen(true)
  backend()
  const panel = renderPanel(currentVisit(), meArrivals)
  const bar = within(panel).getByRole('toolbar', { name: 'Действия с приёмом' })
  expect(within(bar).getByRole('button', { name: 'Пришёл' })).toBeInTheDocument()
  // Вторые действия статуса — на виду (2026-12-11, владелец: «незаметно прячутся под три точки»)
  // «Перенести» — в строке статуса, коротко; полное название — для экранного диктора (2026-12-12)
  const move = within(panel).getByRole('button', { name: 'Перенести или передать врачу' })
  expect(move.closest('.appt-status-row')).not.toBeNull()
  expect(move.textContent).toBe('Перенести')
  expect(within(panel).queryByRole('group', { name: 'Другие действия' })).not.toBeInTheDocument()
  await userEvent.click(within(bar).getByRole('button', { name: 'Ещё действия' }))
  const labels = screen.getAllByRole('menuitem').map((i) => i.querySelector('.menu-label')?.textContent)
  expect(labels).toEqual(expect.arrayContaining(['Новая задача', 'Заказ в лабораторию', 'Показать пациенту']))
  expect(labels.some((l) => l?.startsWith('Перенести'))).toBe(false)
  await userEvent.keyboard('{Escape}')
  await userEvent.click(move)
  expect(panel.querySelector('.appt-move')).not.toBeNull()
  // Форма открыта — кнопки нет (одно место, без двух «Перенести»)
  expect(within(panel).queryByRole('button', { name: 'Перенести или передать врачу' })).not.toBeInTheDocument()
})

test('телефон, заявка: внизу «Подтвердить», рядом со статусом «🗓️ Другое время», под ним «Отклонить» (окно с причиной); номер — позвонить', async () => {
  phoneScreen(true)
  backend()
  const panel = renderPanel({ ...base, status: 'REQUESTED', startAt: new Date(Date.now() + 86_400_000).toISOString(), endAt: new Date(Date.now() + 86_400_000 + 1_800_000).toISOString() })
  const bar = within(panel).getByRole('toolbar', { name: 'Действия с приёмом' })
  expect(within(bar).getByRole('button', { name: 'Подтвердить' })).toBeInTheDocument()
  const second = within(panel).getByRole('group', { name: 'Другие действия' })
  expect(within(second).getAllByRole('button').map((b) => b.textContent)).toEqual(['Отклонить'])
  expect(within(panel).getByRole('button', { name: 'Другое время / врач' }).textContent).toBe('Другое время')
  // Позвонить — номер пациента на виду, под именем
  expect(within(panel).getByRole('link', { name: /^Позвонить/ })).toBeInTheDocument()
  await userEvent.click(within(bar).getByRole('button', { name: 'Ещё действия' }))
  const labels = screen.getAllByRole('menuitem').map((i) => i.querySelector('.menu-label')?.textContent)
  expect(labels.some((l) => l?.startsWith('Перенести') || l === 'Отклонить')).toBe(false)
  await userEvent.keyboard('{Escape}')
  await userEvent.click(within(second).getByRole('button', { name: 'Отклонить' }))
  expect(await screen.findByText(/Отклонить заявку\?/)).toBeInTheDocument()
})

test('телефон, приход не отмечают (по умолчанию): внизу «Приём состоялся», рядом ссылка «🚷 Неявка» и «⋯»', async () => {
  phoneScreen(true)
  backend()
  const panel = renderPanel(currentVisit())
  const bar = within(panel).getByRole('toolbar', { name: 'Действия с приёмом' })
  expect(within(bar).getByRole('button', { name: 'Приём состоялся' })).toHaveClass('primary')
  expect(within(bar).getByRole('button', { name: '🚷 Неявка' })).toHaveClass('link')
  expect(within(bar).getByRole('button', { name: 'Ещё действия' })).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Пришёл' })).not.toBeInTheDocument()
  expect(panel.querySelectorAll('.btn.primary')).toHaveLength(1)
})

test('телефон: после приёма без оплаты — всё про оплату в одном блоке: «💰 Принять оплату», под ней «Бесплатно» и «Оплачено заранее»; внизу её нет', async () => {
  phoneScreen(true)
  backend()
  const panel = renderPanel({ ...base, status: 'DONE' })
  // Главной внизу нет — и нижней панели нет; «⋯» — в шапке карточки (2026-11-23)
  expect(within(panel).queryByRole('toolbar', { name: 'Действия с приёмом' })).not.toBeInTheDocument()
  expect(within(panel.querySelector<HTMLElement>('.panel-head')!).getByRole('button', { name: 'Ещё действия' })).toBeInTheDocument()
  const box = panel.querySelector<HTMLElement>('.appt-pay')!
  const pay = within(panel).getAllByRole('button', { name: /Принять оплату/ })
  expect(pay).toHaveLength(1)
  expect(box).toContainElement(pay[0]!)
  expect(pay[0]).toHaveClass('primary')
  expect(within(box).getByRole('button', { name: 'Бесплатно' })).toHaveClass('link')
  expect(before(pay[0]!, within(box).getByRole('button', { name: 'Оплачено заранее' }))).toBe(true)
  await userEvent.click(pay[0]!)
  const form = await within(panel).findByRole('form', { name: 'Оплата' })
  expect(within(form).getByRole('button', { name: /^Сохранить оплату/ })).toBeInTheDocument()
  expect(within(panel).queryAllByRole('button', { name: /Принять оплату/ })).toHaveLength(0)
})

test('компьютер: после приёма без оплаты — одна залитая «Принять оплату» в блоке оплаты, «Бесплатно» и «Оплачено заранее» — ссылками ниже', () => {
  backend()
  const panel = renderPanel({ ...base, status: 'DONE' })
  const pay = within(panel).getAllByRole('button', { name: /Принять оплату/ })
  expect(pay).toHaveLength(1)
  expect(pay[0]).toHaveClass('primary')
  expect(panel.querySelector('.appt-pay')).toContainElement(pay[0]!)
  expect(before(pay[0]!, within(panel).getByRole('button', { name: 'Оплачено заранее' }))).toBe(true)
  // «Записать на следующий визит» — не главная, пока не оплачено; залитая на экране одна
  expect(panel.querySelectorAll('.btn.primary')).toHaveLength(1)
})

test('компьютер: панели внизу нет, следующий шаг — рядом со статусом, «Перенести» — внизу ленты', () => {
  backend()
  const panel = renderPanel(currentVisit(), meArrivals)
  expect(within(panel).queryByRole('toolbar', { name: 'Действия с приёмом' })).not.toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Пришёл' })).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Перенести или передать врачу' })).toBeInTheDocument()
})

/** a раньше b в карточке */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

test('врач своего приёма в кресле: «Приём» сразу под статусом, запись и связь — ниже в «О записи»', async () => {
  backend()
  const panel = renderPanel({ ...base, arrivedAt: new Date().toISOString(), inChairAt: new Date().toISOString(), comment: 'Боится уколов' })
  const visit = within(panel).getByRole('region', { name: 'Приём' })
  const about = within(panel).getByRole('region', { name: 'О записи' })
  expect(before(visit, about)).toBe(true)
  expect(before(within(panel).getByRole('region', { name: 'Пациент' }), visit)).toBe(true)
  // Комментарий записи — у пациента, на виду; услуга — подписью свёрнутой «О записи»; задача — только в «⋯» (2026-12-11)
  expect(within(within(panel).getByRole('region', { name: 'Пациент' })).getByText('Боится уколов')).toBeInTheDocument()
  expect(about).toHaveTextContent('Лечение кариеса')
  await userEvent.click(within(about).getByRole('button', { name: /О записи/ }))
  expect(within(about).queryByText('Боится уколов')).not.toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: /Задача/ })).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Ещё действия' }))
  expect(screen.getByRole('menuitem', { name: /^Новая задача/ })).toBeInTheDocument()
})

test('ассистент этого врача — тот же порядок; регистратура — как раньше: услуга и связь сверху', () => {
  backend()
  const seated = { ...base, arrivedAt: new Date().toISOString(), inChairAt: new Date().toISOString() }
  renderPanel(seated, assistant)
  let panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  expect(within(panel).getByRole('region', { name: 'О записи' })).toBeInTheDocument()
  panel.parentElement?.remove()
  document.body.innerHTML = ''
  panel = renderPanel(seated, reception)
  expect(within(panel).queryByRole('region', { name: 'О записи' })).not.toBeInTheDocument()
  expect(within(panel).getByText('Лечение кариеса')).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: '＋ Задача' })).not.toBeInTheDocument()
})

test('врач — до прихода пациента порядок обычный (утром карточка как у регистратуры)', () => {
  backend()
  const panel = renderPanel(base)
  expect(within(panel).queryByRole('region', { name: 'О записи' })).not.toBeInTheDocument()
})

test('комментарий из самозаписи — с подписью «от пациента»; свой комментарий клиники — без неё', () => {
  backend()
  const panel = renderPanel({ ...base, comment: 'Болит зуб слева', commentByPatient: true })
  expect(within(panel).getByText('Болит зуб слева').closest('.comment')).toHaveTextContent('💬 от пациента:Болит зуб слева')
})

test('свой комментарий клиники — без подписи «от пациента»', () => {
  backend()
  const panel = renderPanel({ ...base, comment: 'Перезвонить', commentByPatient: false })
  expect(within(panel).queryByText('💬 от пациента:')).toBeNull()
})

test('заявка с сайта завела вторую карточку: «Объединить карточки» прямо в карточке приёма, остаётся прежняя', async () => {
  backend()
  const merged: string[] = []
  let left: Schemas['PatientDuplicatesMatch'][] = [{ patient: { id: 3, fullName: 'Бакыт Вымышленный', telegram: false }, reason: 'SITE' }]
  server.use(
    http.get('*/api/patients/:id/duplicates', () => HttpResponse.json(left)),
    http.get('*/api/patients/:id/merge/:other', ({ params }) => HttpResponse.json({
      keep: { id: Number(params.id), fullName: 'Бакыт Вымышленный', telegram: false }, other: { id: Number(params.other), fullName: 'Бакыт Тестов', telegram: false },
      keepVisits: 4, otherVisits: 1, moves: [{ label: 'Записи и приёмы', count: 1 }], fills: [], stays: [],
    } satisfies Schemas['PatientMergesPreview'])),
    http.post('*/api/patients/:id/merge/:other', ({ params }) => {
      merged.push(`${params.id}<-${params.other}`)
      left = []
      return HttpResponse.json({ id: Number(params.id), fullName: 'Бакыт Вымышленный', telegram: false } satisfies Schemas['PatientView'])
    }),
  )
  const patient = { ...base.patient, id: 900 }
  const comment = '⚠️ На этот номер уже есть карточка с другим именем — если это тот же человек, объедините карточки: «Пациенты → Похожие карточки».\nБолит зуб'
  const panel = renderPanel({ ...base, patient, comment, commentByPatient: true })
  await userEvent.click(await within(panel).findByRole('button', { name: /Объединить карточки/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Объединить карточки' })
  expect(within(sheet).getByRole('radio', { name: /Бакыт Вымышленный/ })).toBeChecked()
  await within(sheet).findByText('Записи и приёмы')
  await userEvent.click(within(sheet).getByRole('button', { name: 'Объединить' }))
  // Объединили — остаётся только то, что написал пациент
  await waitForSlow(() => expect(within(panel).queryByText(/уже есть карточка/)).toBeNull())
  expect(within(panel).getByText(/Болит зуб/)).toHaveTextContent('💬 от пациента:Болит зуб')
  expect(merged).toEqual(['3<-900'])
})

test('похожих карточек уже нет или смотрит регистратура: без «Объединить»', async () => {
  backend()
  server.use(http.get('*/api/patients/:id/duplicates', () => HttpResponse.json([{ patient: { id: 3, fullName: 'Бакыт Вымышленный', telegram: false }, reason: 'SITE' }] satisfies Schemas['PatientDuplicatesMatch'][])))
  const panel = renderPanel({ ...base, comment: '⚠️ У этого номера уже есть запись в клинике — проверьте, не дубль ли.' }, reception)
  await userEvent.click(await within(panel).findByRole('button', { name: /Похожие карточки/ }))
  expect(await screen.findByText('Объединить карточки может руководитель.')).toBeInTheDocument()
})
