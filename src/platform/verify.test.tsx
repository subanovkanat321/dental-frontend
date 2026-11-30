import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { todayIn } from '../lib/time'

/** «✓ Проверена Tish» в «Платформа → Клиники» (V284): ставит и снимает владелец, менеджер только видит. Клиника вымышленная. */
type Row = Schemas['PlatformServiceClinicRow']

const clinic: Row = {
  id: 2, name: 'Улыбка Тест', code: 'c2', doctors: 2, staff: 1, patients: 30, appointments: 40, health: 'OK', billing: { state: 'FREE' }, bookedWeek: 0,
  selfBooked30: 0, noShow30: 0, done30: 0, unmarked: 0, hidden: false, listed: true, settingUp: false, selfSignup: false, demo: false,
}

function backend(who: Schemas['BookingViewsMe'], start: Row) {
  let row = start
  const sent: unknown[] = []
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/platform/clinics', () => HttpResponse.json([row])),
    http.get('*/api/platform/applications', () => HttpResponse.json([])),
    http.get('*/api/platform/agreements/statuses', () => HttpResponse.json({})),
    http.get('*/api/platform/pay-requests', () => HttpResponse.json([])),
    http.get('*/api/platform/clinics/:id/agreement', () => HttpResponse.json({ scans: [] })),
    http.get('*/api/platform/clinics/:id/plan', () => HttpResponse.json({
      billing: { state: 'FREE' }, doctors: 2, tariff: { name: 'Клиника', monthSom: 3490, yearSom: 34900 }, payments: [],
    } satisfies Schemas['ClinicPaymentsPlan'])),
    http.put('*/api/platform/clinics/2/verification', async ({ request }) => {
      const body = await request.json() as { licenseNumber: string; checkedOn: string }
      sent.push(body)
      row = { ...row, verification: { licenseNumber: body.licenseNumber, checkedOn: body.checkedOn, checkedBy: 111 } }
      return HttpResponse.json(row)
    }),
    http.delete('*/api/platform/clinics/2/verification', () => {
      row = { ...row, verification: undefined }
      return HttpResponse.json(row)
    }),
  )
  return sent
}

beforeEach(() => {
  window.location.hash = '/platform'
})
afterEach(() => {
  window.location.hash = ''
})

async function openBox() {
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Улыбка Тест' }))
  const panel = await screen.findByRole('complementary', { name: 'Клиника на платформе' })
  return { user, box: within(panel).getByRole('region', { name: 'Проверена Tish' }) }
}

test('владелец: номер лицензии и дата — «Отметить «Проверена»», затем «Снять отметку»', async () => {
  const sent = backend({ ...me, owner: true, platform: true }, clinic)
  const { user, box } = await openBox()
  expect(within(box).getByText(/Не проверена/)).toBeInTheDocument()
  const button = within(box).getByRole('button', { name: 'Отметить «Проверена»' })
  expect(button).toBeDisabled()
  await user.type(within(box).getByRole('textbox', { name: 'Номер лицензии' }), 'ЛМ-000123')
  await user.click(button)
  expect(await within(box).findByText(/лицензия № ЛМ-000123/)).toBeInTheDocument()
  expect(sent).toEqual([{ licenseNumber: 'ЛМ-000123', checkedOn: todayIn() }])
  await user.click(within(box).getByRole('button', { name: 'Снять отметку' }))
  expect(await within(box).findByText(/Не проверена/)).toBeInTheDocument()
})

test('менеджер видит отметку, но не меняет', async () => {
  backend({ ...me, owner: false, platform: true }, { ...clinic, verification: { licenseNumber: 'ЛМ-7', checkedOn: '2026-11-30', checkedBy: 111 } })
  const { box } = await openBox()
  expect(within(box).getByText(/лицензия № ЛМ-7/)).toBeInTheDocument()
  expect(within(box).queryByRole('button')).toBeNull()
})
