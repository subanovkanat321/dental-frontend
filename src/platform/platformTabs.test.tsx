import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { linkHash, readDeepLink } from '../lib/deepLink'
import { me, renderApp, findSub, openPlatform } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

// «Платформа» (2026-11-14): 14 вкладок объединены в 9 — режимы внутри вкладок, старые адреса ведут в нужный режим.

const owner = { ...me, owner: true, platform: true } satisfies Schemas['BookingViewsMe']
const clinic = (id: number, name: string) => ({
  id, name, code: `c${id}`, doctors: 1, staff: 1, patients: 3, appointments: 4, done30: 4, noShow30: 0, health: 'OK', billing: { state: 'FREE' }, bookedWeek: 0, selfBooked30: 0, unmarked: 0, hidden: false, listed: true, settingUp: false, selfSignup: false, demo: false,
}) satisfies Schemas['PlatformServiceClinicRow']

function backend(who: Schemas['BookingViewsMe'] = owner) {
  // Всё прочее «Платформы» — пусто: здесь важны вкладки и режимы, а не содержимое (свои ответы ниже — важнее: позже добавлены)
  server.use(http.get('*/api/platform/*', () => HttpResponse.json([])))
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/platform/clinics', () => HttpResponse.json([clinic(1, 'Улыбка'), clinic(2, 'Жемчуг')])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    // Слой «с открытой карты» — объект со списком мест, а не пустой массив «всего прочего»
    http.get('*/api/platform/outreach/open-map', () => HttpResponse.json({ on: false, shown: 0, places: [] } satisfies Schemas['OtherClinicsOpenMap'])),
    http.get('*/api/platform/broadcasts', () => HttpResponse.json([
      { id: 1, text: 'В субботу плановые работы', sentAt: '2026-11-10T06:00:00Z', clinics: 12, recipients: 11, delivered: 8 },
    ])),
  )
}

const modes = () => within(document.querySelector<HTMLElement>('.platform-modes')!)
const pressed = () => modes().getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent

afterEach(() => {
  window.location.hash = ''
})

test.each([
  ['/platform/outreach', 'Рассылка клиникам', 'По одной (WhatsApp и Instagram)', '#/platform/mailing/one'],
  ['/platform/broadcast', 'Рассылка клиникам', 'Всем сразу (руководителям)', '#/platform/mailing/all'],
  ['/platform/tickets', 'Обратная связь', 'Обращения', '#/platform/feedback/tickets'],
  ['/platform/support', 'Обратная связь', 'Обращения', '#/platform/feedback/tickets'],
  ['/platform/surveys', 'Обратная связь', 'Опросы', '#/platform/feedback/surveys'],
])('старый адрес %s — вкладка «%s», режим «%s»', async (old, tab, mode, now) => {
  backend()
  window.location.hash = old
  renderApp()
  expect(await findSub(tab)).toHaveAttribute('aria-current', 'page')
  await waitForSlow(() => expect(pressed()).toBe(mode))
  expect(window.location.hash).toBe(now)
})

test('режим — в адресе: переключили — адрес и экран сменились; вернулись во вкладку — тот же режим', async () => {
  backend()
  window.location.hash = '/platform'
  const user = userEvent.setup()
  renderApp()
  await openPlatform('Рассылка клиникам', undefined, user)
  expect(pressed()).toBe('По одной (WhatsApp и Instagram)')
  expect(await screen.findByRole('region', { name: 'Написать клиникам' })).toBeInTheDocument()
  await user.click(modes().getByRole('button', { name: 'Всем сразу (руководителям)' }))
  expect(window.location.hash).toBe('#/platform/mailing/all')
  expect(await screen.findByRole('form', { name: 'Сообщение клиникам' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Написать клиникам' })).not.toBeInTheDocument()

  await user.click(await findSub('Клиники'))
  await user.click(await findSub('Рассылка клиникам'))
  expect(pressed()).toBe('Всем сразу (руководителям)')
})

test('«Рассылка → Всем сразу»: предпросмотр как у руководителя и история «дошло руководителям: N из M»', async () => {
  backend()
  window.location.hash = '/platform'
  const user = userEvent.setup()
  renderApp()
  await openPlatform('Рассылка клиникам', 'Всем сразу (руководителям)', user)
  const preview = await screen.findByRole('region', { name: 'Как увидит руководитель' })
  const bubble = within(preview).getByLabelText('Предпросмотр сообщения')
  expect(bubble).toHaveTextContent('📣 Сообщение от команды Tish')
  expect(bubble).toHaveTextContent('Здесь появится ваш текст')
  await user.type(within(screen.getByRole('form', { name: 'Сообщение клиникам' })).getByRole('textbox'), 'Новое в приложении')
  expect(bubble).toHaveTextContent(/📣 Сообщение от команды Tish\s*Новое в приложении/)
  expect(await within(preview).findByText(/руководителям всех клиник \(2\)/)).toBeInTheDocument()

  const history = screen.getByRole('list', { name: 'Отправленные сообщения' })
  expect(await within(history).findByText('В субботу плановые работы')).toBeInTheDocument()
  expect(within(history).getByText(/дошло руководителям: 8 из 11/)).toBeInTheDocument()
})

test('«Обратная связь»: обращения и опросы — режимами; менеджеру — «Опросы» и «До и после»', async () => {
  backend()
  window.location.hash = '/platform'
  const user = userEvent.setup()
  const first = renderApp()
  await openPlatform('Обратная связь', 'Опросы', user)
  expect(window.location.hash).toBe('#/platform/feedback/surveys')
  await user.click(modes().getByRole('button', { name: 'Обращения' }))
  expect(await screen.findByText('Обращений пока нет')).toBeInTheDocument()
  first.unmount()

  backend({ ...me, doctor: false, admin: false, platform: true, owner: false })
  window.location.hash = '/platform/surveys'
  renderApp()
  expect(await findSub('Обратная связь')).toHaveAttribute('aria-current', 'page')
  // Менеджеру Tish — опросы и модерация «до / после» (V468 бэкенда); обращений и отзывов нет
  expect(modes().getByRole('button', { name: 'До и после' })).toBeInTheDocument()
  expect(modes().queryByRole('button', { name: 'Обращения' })).not.toBeInTheDocument()
  expect(modes().queryByRole('button', { name: 'Отзывы пациентов' })).not.toBeInTheDocument()
})

test('кнопка бота «Обращения клиник» (?screen=support-tickets) — «Обратная связь → Обращения»', () => {
  expect(linkHash(readDeepLink('?screen=support-tickets')!)).toBe('platform/feedback/tickets')
})

test('владелец платформы без клиники: не спрашивает рассрочки клиники (сервер ответил бы 403); имя — своё, платформы (V497)', async () => {
  backend({ ...me, doctor: false, admin: false, reception: false, doctorId: undefined, fullName: undefined, platform: true, owner: true })
  const asked: string[] = []
  server.use(
    http.get('*/api/plans/installments/due', () => { asked.push('installments'); return HttpResponse.json({ title: 'Нет доступа', status: 403 }, { status: 403 }) }),
  )
  renderApp()
  expect(await findSub('Клиники')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 300))
  expect(asked).toEqual([])
})
