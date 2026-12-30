import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { openAt, patientMe, patientServer } from '../../test/patient'
import { server } from '../../test/server'

/** Заявка в клинику не из Tish — в приложении пациента рядом с записями. Клиника вымышленная. */
type Mine = Schemas['ClinicRequestsMine']
const MINE: Mine = {
  id: 5, request: {
    side: 'PATIENT', status: 'NEW', clinicName: 'Тест-Берег', address: 'ул. Вымышленная, 5', city: 'Бишкек', phone: '996555001001', what: 'CHECKUP', wishDay: '2026-11-12',
    wishTime: '15:00', wishPart: 'ANY', seen: true, coming: false, telegram: true, told: true, createdAt: '2026-11-11T05:00:00Z',
  },
}

afterEach(() => openAt('/'))

function cabinet(mine: Mine, after: Mine[]) {
  const sent: unknown[] = []
  openAt('/me')
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(
    http.get('*/api/patient/clinic-requests', () => HttpResponse.json([mine])),
    http.put('*/api/patient/clinic-requests/5/coming', async ({ request }) => {
      sent.push(await request.json())
      return HttpResponse.json(after)
    }),
  )
  renderApp()
  return { sent, user: userEvent.setup() }
}

test('ждём ответа; «Отменить» — в два нажатия, карточка уходит', async () => {
  const { sent, user } = cabinet(MINE, [])
  const card = await screen.findByRole('region', { name: 'Ждём ответа клиники: Тест-Берег' })
  expect(card).toHaveTextContent('завтра, 12 ноября, в 15:00')
  await user.click(within(card).getByRole('button', { name: 'Отменить' }))
  await user.click(within(card).getByRole('button', { name: 'Точно отменить?' }))
  expect(sent).toEqual([{ coming: false }])
  expect(screen.queryByRole('region', { name: /Тест-Берег/ })).toBeNull()
})

test('клиника подтвердила — время, адрес и «Приду»', async () => {
  const yes: Mine = { ...MINE, request: { ...MINE.request, status: 'CONFIRMED', visitAt: '2026-11-12T10:30:00Z' } }
  const { sent, user } = cabinet(yes, [{ ...yes, request: { ...yes.request, coming: true } }])
  const card = await screen.findByRole('region', { name: 'Клиника ждёт вас: Тест-Берег' })
  expect(card).toHaveTextContent('завтра, 12 ноября, в 16:30')
  await user.click(within(card).getByRole('button', { name: 'Приду' }))
  expect(sent).toEqual([{ coming: true }])
  expect(await within(card).findByText(/Клиника знает, что вы придёте/)).toBeInTheDocument()
})
