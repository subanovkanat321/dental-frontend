import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { setVisitLayout, VISIT_LAYOUT_KEY } from '../lib/visitLayout'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// «Приём по шагам» (2026-12-09): выбор в «Я → Оформление», по умолчанию — карточка как была. Пациенты вымышленные

type Note = Schemas['ChartControllerNoteView']

function backend(visit: Schemas['AppointmentView'], teeth: Schemas['VisitToothView'][] = []) {
  let current = visit
  let note: Note = { note: '', editable: true, sectionsOn: true }
  const calls: { note: Schemas['ChartControllerNote'][]; status: Schemas['AppointmentRequestsChangeStatus'][] } = { note: [], status: [] }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === current.doctorId ? [current] : [])),
    http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/teeth', () => HttpResponse.json(teeth)),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([current])),
    http.get('*/api/appointments/:id/note', () => HttpResponse.json(note)),
    http.put('*/api/appointments/:id/note', async ({ request }) => {
      const body = await request.json() as Schemas['ChartControllerNote']
      calls.note.push(body)
      note = { ...note, note: body.note, sections: body.sections }
      return HttpResponse.json(note)
    }),
    http.post('*/api/appointments/:id/status', async ({ request }) => {
      const body = await request.json() as Schemas['AppointmentRequestsChangeStatus']
      calls.status.push(body)
      current = { ...current, status: body.status, version: current.version + 1 }
      return HttpResponse.json(current)
    }),
  )
  return calls
}

async function openCard() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

// Пришёл на приём сегодня в 10:00 («сейчас» в тестах — полдень): у врача идёт приём
const inProgress = () => appointment(10, 1, '10:00', 'Бакыт М.', { arrivedAt: new Date().toISOString() })

afterEach(() => setVisitLayout('all'))

test('по умолчанию — карточка как была: без полоски шагов и «Сохранить работу»', async () => {
  backend(inProgress())
  const panel = await openCard()
  expect(await within(panel).findByRole('region', { name: 'Заметка о приёме' })).toBeInTheDocument()
  expect(within(panel).queryByRole('navigation', { name: 'Шаги приёма' })).toBeNull()
  expect(within(panel).queryByRole('button', { name: 'Сохранить работу' })).toBeNull()
  expect(within(panel).getByRole('button', { name: 'Приём состоялся' })).toBeInTheDocument()
})

test('по шагам: полоска из пяти шагов, «Анамнез» — жалобы; нажали «Зубы» — формула, жалоб не видно; ✓ у зубов по данным', async () => {
  setVisitLayout('steps')
  expect(localStorage.getItem(VISIT_LAYOUT_KEY)).toBe('steps')
  backend(inProgress(), [{ number: 36, state: 'FILLING' }])
  const panel = await openCard()
  const bar = await within(panel).findByRole('navigation', { name: 'Шаги приёма' })
  const steps = within(bar).getAllByRole('button')
  expect(steps.map((b) => b.getAttribute('aria-label'))).toEqual([
    '1. Анамнез', '2. Осмотр', expect.stringMatching(/^3\. Зубы — готово$/), '4. Услуги', '5. Итог'])
  expect(steps[0]).toHaveAttribute('aria-current', 'step')
  const complaints = await within(panel).findByRole('textbox', { name: 'Жалобы' })
  expect(complaints).toBeVisible()
  // Одна главная кнопка внизу; «Приём состоялся» у пилюли не дублируем
  expect(within(panel).getByRole('button', { name: 'Сохранить работу' })).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'Приём состоялся' })).toBeNull()

  await userEvent.click(within(bar).getByRole('button', { name: /^3\. Зубы/ }))
  expect(within(bar).getByRole('button', { name: /^3\. Зубы/ })).toHaveAttribute('aria-current', 'step')
  expect(within(panel).getByRole('region', { name: 'Зубы этого приёма' })).toBeVisible()
  expect(within(panel).queryByRole('textbox', { name: 'Жалобы' })).toBeNull()

  // «Услуги ›» внизу — к следующему шагу без прокрутки к полоске; на «Итоге» кнопки «дальше» нет
  await userEvent.click(within(panel).getByRole('button', { name: 'Услуги ›' }))
  expect(within(bar).getByRole('button', { name: /^4\. Услуги/ })).toHaveAttribute('aria-current', 'step')
  await userEvent.click(within(panel).getByRole('button', { name: 'Итог ›' }))
  expect(within(bar).getByRole('button', { name: /^5\. Итог/ })).toHaveAttribute('aria-current', 'step')
  expect(within(panel).queryByRole('button', { name: /^(Анамнез|Осмотр|Зубы|Услуги|Итог) ›$/ })).toBeNull()
})

test('«Сохранить работу» сохраняет черновик заметки тем же PUT; на «Итоге» — ещё и «Приём состоялся»', async () => {
  setVisitLayout('steps')
  const calls = backend(inProgress())
  const panel = await openCard()
  await userEvent.type(await within(panel).findByRole('textbox', { name: 'Жалобы' }), 'Болит слева внизу')
  // Своей кнопки «Сохранить заметку» в режиме шагов нет
  expect(within(panel).queryByRole('button', { name: 'Сохранить заметку' })).toBeNull()

  // Черновик не теряется при переходе по шагам
  const bar = within(panel).getByRole('navigation', { name: 'Шаги приёма' })
  await userEvent.click(within(bar).getByRole('button', { name: /^2\. Осмотр/ }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить работу' }))
  await waitFor(() => expect(calls.note).toHaveLength(1))
  expect(calls.note[0]!.sections?.complaints).toBe('Болит слева внизу')
  expect(calls.status).toHaveLength(0)
  expect(await within(panel).findByText('Сохранено')).toBeInTheDocument()
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^1\. Анамнез/ })).toHaveAccessibleName('1. Анамнез — готово'))

  await userEvent.click(within(bar).getByRole('button', { name: /^5\. Итог/ }))
  expect(within(panel).getByText(/отметит «Приём состоялся»/)).toBeInTheDocument()
  expect(within(panel).getByRole('region', { name: 'Что сделали' })).toHaveTextContent('Болит слева внизу')
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить работу' }))
  await waitFor(() => expect(calls.status).toEqual([expect.objectContaining({ status: 'DONE' })]))
  expect(calls.note).toHaveLength(1)
})

test('«Я → Оформление»: «Карточка приёма: всё сразу / по шагам» — запоминается на устройстве', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/me/appearance'
  renderApp()
  const section = await screen.findByRole('region', { name: 'Карточка приёма' })
  expect(within(section).getByRole('button', { name: 'Всё сразу' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(section).getByRole('button', { name: 'По шагам' }))
  expect(within(section).getByRole('button', { name: 'По шагам' })).toHaveAttribute('aria-pressed', 'true')
  expect(localStorage.getItem(VISIT_LAYOUT_KEY)).toBe('steps')
  window.location.hash = ''
})
