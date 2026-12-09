import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp, openPlatform } from '../test/fixtures'
import { server } from '../test/server'
import { staffDative } from './staffNotice'

const owner = { ...me, owner: true, platform: true }

const clinic = (id: number, name: string, demo = false) => ({
  id, name, code: `c${id}`, doctors: 2, staff: 1, patients: 30, appointments: 40, done30: 18, noShow30: 2, health: 'OK', billing: { state: 'FREE' }, bookedWeek: 0, selfBooked30: 0, unmarked: 0, hidden: demo, listed: true, settingUp: false, selfSignup: false, demo,
}) satisfies Schemas['PlatformServiceClinicRow']

const notice = (extra: Partial<Schemas['StaffNoticesNotice']> = {}): Schemas['StaffNoticesNotice'] => ({
  id: 1, text: 'В субботу обновление', audience: 'ALL', doctorsOnly: false, sentByMe: true, recipients: 42, telegram: 30, app: 5,
  sentAt: '2026-12-08T06:00:00Z', finishedAt: '2026-12-08T06:00:20Z', ...extra,
})

beforeEach(() => {
  window.location.hash = '/platform'
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(owner)),
    http.get('*/api/platform/clinics', () => HttpResponse.json([clinic(1, 'Улыбка'), clinic(2, 'Жемчуг'), clinic(3, 'Демо', true)])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('дательный падеж числа сотрудников', () => {
  expect(staffDative(1)).toBe('1 сотруднику')
  expect(staffDative(21)).toBe('21 сотруднику')
  expect(staffDative(11)).toBe('11 сотрудникам')
  expect(staffDative(5)).toBe('5 сотрудникам')
})

test('уведомление всем: предпросмотр, число с сервера в подтверждении, одна клиника, журнал', async () => {
  const counts: string[] = []
  let sent: unknown = null
  server.use(
    http.get('*/api/platform/staff-notices/count', ({ request }) => {
      const q = new URL(request.url).searchParams
      counts.push(`${q.get('audience')}:${q.get('clinicId') ?? ''}:${q.get('doctorsOnly')}`)
      const body: Schemas['StaffNoticesCount'] = q.get('audience') === 'CLINIC'
        ? (q.get('doctorsOnly') === 'true' ? { recipients: 2, telegram: 2 } : { recipients: 4, telegram: 3 })
        : { recipients: 57, telegram: 50 }
      return HttpResponse.json(body)
    }),
    http.get('*/api/platform/staff-notices', () => HttpResponse.json([notice(),
      notice({ id: 3, audience: 'CLINIC', clinicId: 1, clinicName: 'Улыбка', doctorsOnly: true, recipients: 2 })])),
    http.post('*/api/platform/staff-notices', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(notice({ id: 2, text: 'Обновление в 22:00', audience: 'CLINIC', clinicId: 2, clinicName: 'Жемчуг', doctorsOnly: true, recipients: 2, finishedAt: undefined }))
    }),
  )
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderApp()
  await openPlatform('Рассылка клиникам', 'Уведомление всем', user)
  const form = await screen.findByRole('form', { name: 'Уведомление всем' })

  // Журнал: когда, кто, кому, сколько дошло
  const log = await screen.findByRole('list', { name: 'Отправленные уведомления' })
  expect(within(log).getByText(/вы · всем сотрудникам · получателей: 42 · в бот: 30, в приложение: 5/)).toBeInTheDocument()
  expect(within(log).getByText(/вы · врачам: клинике «Улыбка» · получателей: 2/)).toBeInTheDocument()

  await user.type(within(form).getByRole('textbox'), 'Обновление в 22:00')
  expect(screen.getByLabelText('Предпросмотр уведомления')).toHaveTextContent('📣 Уведомление от команды Tish Обновление в 22:00')
  expect(await within(form).findByText('57')).toBeInTheDocument()

  // Одна клиника: демо не предлагаем; пока не выбрана — отправить нельзя; поиск по названию
  await user.click(within(form).getByRole('button', { name: 'Одной клинике' }))
  const picker = within(form).getByRole('radiogroup', { name: 'Клиника' })
  expect(within(picker).queryByRole('radio', { name: 'Демо' })).not.toBeInTheDocument()
  expect(within(form).getByRole('button', { name: 'Отправить' })).toBeDisabled()
  expect(within(form).getByText('Выберите клинику — тогда можно отправить')).toBeInTheDocument()
  // «Только руководителям» — лишь для всех клиник
  expect(within(form).queryByRole('button', { name: 'Только руководителям' })).not.toBeInTheDocument()
  await user.type(within(form).getByRole('searchbox'), 'жем')
  expect(within(picker).queryByRole('radio', { name: 'Улыбка' })).not.toBeInTheDocument()
  await user.click(within(picker).getByRole('radio', { name: 'Жемчуг' }))
  expect(await within(form).findByText('4')).toBeInTheDocument()

  // Только врачам этой клиники — число пересчитал сервер
  await user.click(within(form).getByRole('button', { name: 'Только врачам' }))
  expect(await within(form).findByText('2')).toBeInTheDocument()
  expect(counts).toContain('CLINIC:2:true')

  // Отказались — ничего не ушло
  confirm.mockReturnValueOnce(false)
  await user.click(within(form).getByRole('button', { name: 'Отправить' }))
  expect(confirm).toHaveBeenLastCalledWith('Отправить 2 сотрудникам клиники «Жемчуг»?')
  expect(sent).toBeNull()

  await user.click(within(form).getByRole('button', { name: 'Отправить' }))
  expect(await within(form).findByText('Отправляется 2 сотрудникам — итог появится в журнале')).toBeInTheDocument()
  expect(sent).toEqual({ text: 'Обновление в 22:00', audience: 'CLINIC', clinicId: 2, doctorsOnly: true })
  expect(counts).toContain('ALL::false')
  expect(within(form).getByRole('textbox')).toHaveValue('')
})

test('чаще раза в 2 минуты — текст сервера (429)', async () => {
  server.use(
    http.get('*/api/platform/staff-notices/count', () => HttpResponse.json({ recipients: 3, telegram: 3 } satisfies Schemas['StaffNoticesCount'])),
    http.get('*/api/platform/staff-notices', () => HttpResponse.json([])),
    http.post('*/api/platform/staff-notices', () => HttpResponse.json(
      { status: 429, detail: 'Уведомление уже отправлено только что. Следующее — не раньше чем через 2 минуты после предыдущего.' },
      { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
    )),
  )
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const user = userEvent.setup()
  renderApp()
  await openPlatform('Рассылка клиникам', 'Уведомление всем', user)
  const form = await screen.findByRole('form', { name: 'Уведомление всем' })
  expect(await screen.findByText('Уведомлений ещё не было.')).toBeInTheDocument()
  await user.type(within(form).getByRole('textbox'), 'Привет')
  await within(form).findByText('3')
  await user.click(within(form).getByRole('button', { name: 'Отправить' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('не раньше чем через 2 минуты')
})

test('много клиник: без поиска — первые 8 и «ещё N», поиск находит остальные', async () => {
  server.use(
    http.get('*/api/platform/clinics', () => HttpResponse.json(Array.from({ length: 11 }, (_, i) => clinic(i + 1, `Клиника ${i + 1}`)))),
    http.get('*/api/platform/staff-notices/count', () => HttpResponse.json({ recipients: 3, telegram: 3 } satisfies Schemas['StaffNoticesCount'])),
    http.get('*/api/platform/staff-notices', () => HttpResponse.json([])),
  )
  const user = userEvent.setup()
  renderApp()
  await openPlatform('Рассылка клиникам', 'Уведомление всем', user)
  const form = await screen.findByRole('form', { name: 'Уведомление всем' })
  await user.click(within(form).getByRole('button', { name: 'Одной клинике' }))
  const picker = within(form).getByRole('radiogroup', { name: 'Клиника' })
  await within(picker).findByRole('radio', { name: 'Клиника 1' })
  expect(within(picker).getAllByRole('radio')).toHaveLength(8)
  expect(within(picker).getByText('Ещё 3 — начните вводить название')).toBeInTheDocument()
  await user.type(within(form).getByRole('searchbox'), '11')
  expect(within(picker).getAllByRole('radio').map((r) => r.parentElement?.textContent?.trim())).toEqual(['Клиника 11'])
})
