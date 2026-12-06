import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Это их клиника — подтвердить» в «Платформа → Клиники»: владелец снимает пометку 2ГИС (MISMATCH / UNCONFIRMED) — после
 * подтверждения пометка пропадает и в карточке, и в списке. Менеджер кнопки не видит. Клиника вымышленная.
 */
type Row = Schemas['PlatformServiceClinicRow']

const clinic: Row = {
  id: 2, name: 'Улыбка Лид', code: 'c2', doctors: 1, staff: 1, patients: 3, appointments: 4, health: 'NEW', billing: { state: 'FREE' }, bookedWeek: 0,
  selfBooked30: 0, noShow30: 0, done30: 0, unmarked: 0, hidden: false, listed: true, settingUp: false, selfSignup: true, demo: false,
  leadCheck: 'MISMATCH',
}

function backend(who: Schemas['BookingViewsMe'], start: Row) {
  let row = start
  const calls: number[] = []
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/platform/clinics', () => HttpResponse.json([row])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
    http.get('*/api/platform/clinics/:id/agreement', () => HttpResponse.json({ scans: [] })),
    http.get('*/api/platform/clinics/:id/plan', () => HttpResponse.json({
      billing: { state: 'FREE' }, doctors: 1, tariff: { name: 'Клиника', monthSom: 3490, yearSom: 34900 }, payments: [],
    } satisfies Schemas['ClinicPaymentsPlan'])),
    http.post('*/api/platform/clinics/2/lead-trust', () => {
      calls.push(2)
      row = { ...row, leadCheck: 'TRUSTED' }
      return HttpResponse.json(row)
    }),
  )
  return calls
}

beforeEach(() => {
  window.location.hash = '/platform'
})
afterEach(() => {
  window.location.hash = ''
  vi.restoreAllMocks()
})

async function openPanel() {
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Улыбка Лид' }))
  return { user, panel: await screen.findByRole('complementary', { name: 'Клиника на платформе' }) }
}

test('владелец подтверждает — пометка пропадает в карточке и в списке', async () => {
  const calls = backend({ ...me, owner: true, platform: true }, clinic)
  const { user, panel } = await openPanel()
  expect(within(panel).getByText(/номера нет в 2ГИС — проверьте/)).toBeInTheDocument()
  expect(screen.getAllByText(/номера нет в 2ГИС/).length).toBeGreaterThan(1)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await user.click(within(panel).getByRole('button', { name: 'Это их клиника — подтвердить' }))
  expect(confirm).toHaveBeenCalled()
  expect(await within(panel).findByText(/подтверждено, что это их клиника/)).toBeInTheDocument()
  expect(screen.queryByText(/номера нет в 2ГИС/)).toBeNull()
  expect(within(panel).queryByRole('button', { name: 'Это их клиника — подтвердить' })).toBeNull()
  expect(calls).toEqual([2])
})

test('владелец передумал в окне — ничего не отправляется', async () => {
  const calls = backend({ ...me, owner: true, platform: true }, { ...clinic, leadCheck: 'UNCONFIRMED' })
  const { user, panel } = await openPanel()
  vi.spyOn(window, 'confirm').mockReturnValue(false)
  await user.click(within(panel).getByRole('button', { name: 'Это их клиника — подтвердить' }))
  expect(within(panel).getByText(/номер из 2ГИС не подтверждён/)).toBeInTheDocument()
  expect(calls).toEqual([])
})

test('менеджер видит пометку, но кнопки нет', async () => {
  backend({ ...me, owner: false, platform: true }, clinic)
  const { panel } = await openPanel()
  expect(within(panel).getByText(/номера нет в 2ГИС/)).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Это их клиника — подтвердить' })).toBeNull()
})
