import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { setVisitLayout, VISIT_LAYOUT_KEY } from '../lib/visitLayout'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { forgetVisitSteps } from './visitStepMemory'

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

afterEach(() => {
  setVisitLayout('all')
  forgetVisitSteps()
})

test('по умолчанию — карточка как была: без полоски шагов и «Дальше»', async () => {
  backend(inProgress())
  const panel = await openCard()
  expect(await within(panel).findByRole('region', { name: 'Заметка о приёме' })).toBeInTheDocument()
  expect(within(panel).queryByRole('navigation', { name: 'Шаги приёма' })).toBeNull()
  expect(within(panel).queryByRole('button', { name: /^Дальше/ })).toBeNull()
  expect(within(panel).getByRole('button', { name: 'Приём состоялся' })).toBeInTheDocument()
})

test('по шагам: у каждого шага подпись, текущий отмечен, ✓ у зубов по данным; внизу одна кнопка «Дальше: Осмотр ›»', async () => {
  setVisitLayout('steps')
  expect(localStorage.getItem(VISIT_LAYOUT_KEY)).toBe('steps')
  backend(inProgress(), [{ number: 36, state: 'FILLING' }])
  const panel = await openCard()
  const bar = await within(panel).findByRole('navigation', { name: 'Шаги приёма' })
  const steps = within(bar).getAllByRole('button')
  expect(steps.map((b) => b.getAttribute('aria-label'))).toEqual([
    '1. Анамнез', '2. Осмотр', expect.stringMatching(/^3\. Зубы — готово$/), '4. Услуги', '5. Итог'])
  // Подпись видна у каждого шага, не только у текущего (было «1 Анамнез · 2 · 3 · ✓ · 5»)
  expect(steps.map((b) => b.textContent)).toEqual(['1Анамнез', '2Осмотр', '✓Зубы', '4Услуги', '5Итог'])
  expect(steps[0]).toHaveAttribute('aria-current', 'step')
  expect(within(panel).getByRole('region', { name: 'Шаг 1 из 5: Анамнез' })).toBeInTheDocument()
  const complaints = await within(panel).findByRole('textbox', { name: 'Жалобы' })
  expect(complaints).toBeVisible()
  // Одна главная кнопка внизу; ни «Сохранить работу», ни длинной подсказки; «Приём состоялся» у пилюли не дублируем
  const footer = within(panel).getByRole('group', { name: 'Следующий шаг' })
  expect(within(footer).getAllByRole('button').map((b) => b.textContent)).toEqual(['Дальше: Осмотр ›'])
  expect(within(panel).queryByRole('button', { name: 'Сохранить работу' })).toBeNull()
  expect(within(panel).queryByText(/одной кнопкой/)).toBeNull()
  expect(within(panel).queryByRole('button', { name: 'Приём состоялся' })).toBeNull()

  await userEvent.click(within(bar).getByRole('button', { name: /^3\. Зубы/ }))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^3\. Зубы/ })).toHaveAttribute('aria-current', 'step'))
  expect(within(panel).getByRole('region', { name: 'Зубы этого приёма' })).toBeVisible()
  expect(within(panel).queryByRole('textbox', { name: 'Жалобы' })).toBeNull()

  // «Дальше» — к следующему шагу без прокрутки к полоске; «‹» — назад
  await userEvent.click(within(panel).getByRole('button', { name: 'Дальше: Услуги ›' }))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^4\. Услуги/ })).toHaveAttribute('aria-current', 'step'))
  await userEvent.click(within(panel).getByRole('button', { name: 'Назад: Зубы' }))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^3\. Зубы/ })).toHaveAttribute('aria-current', 'step'))
  await userEvent.click(within(bar).getByRole('button', { name: /^5\. Итог/ }))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^5\. Итог/ })).toHaveAttribute('aria-current', 'step'))
  // На «Итоге» вместо «дальше» — «Приём состоялся», и сам итог подсказывает её
  expect(within(panel).queryByRole('button', { name: /^Дальше/ })).toBeNull()
  expect(within(panel).getByRole('button', { name: 'Приём состоялся' })).toBeInTheDocument()
  expect(within(panel).getByRole('region', { name: 'Что сделали' })).toHaveTextContent('нажмите внизу «Приём состоялся»')
})

test('«Дальше» сам сохраняет черновик заметки тем же PUT; на «Итоге» «Приём состоялся» отмечает приём', async () => {
  setVisitLayout('steps')
  const calls = backend(inProgress())
  const panel = await openCard()
  await userEvent.type(await within(panel).findByRole('textbox', { name: 'Жалобы' }), 'Болит слева внизу')
  // Своей кнопки «Сохранить заметку» в режиме шагов нет
  expect(within(panel).queryByRole('button', { name: 'Сохранить заметку' })).toBeNull()

  await userEvent.click(within(panel).getByRole('button', { name: 'Дальше: Осмотр ›' }))
  await waitFor(() => expect(calls.note).toHaveLength(1))
  expect(calls.note[0]!.sections?.complaints).toBe('Болит слева внизу')
  expect(calls.status).toHaveLength(0)
  const bar = within(panel).getByRole('navigation', { name: 'Шаги приёма' })
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^2\. Осмотр/ })).toHaveAttribute('aria-current', 'step'))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^1\. Анамнез/ })).toHaveAccessibleName('1. Анамнез — готово'))

  // Переход по полоске тоже сохраняет; сохранять нечего — второго PUT нет
  await userEvent.click(within(bar).getByRole('button', { name: /^5\. Итог/ }))
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^5\. Итог/ })).toHaveAttribute('aria-current', 'step'))
  expect(within(panel).getByRole('region', { name: 'Что сделали' })).toHaveTextContent('Болит слева внизу')
  await userEvent.click(within(panel).getByRole('button', { name: 'Приём состоялся' }))
  await waitFor(() => expect(calls.status).toEqual([expect.objectContaining({ status: 'DONE' })]))
  expect(calls.note).toHaveLength(1)
  // Приём состоялся — итог так и говорит, кнопка внизу — просто «Сохранить»
  expect(await within(panel).findByText('✓ Приём состоялся')).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Сохранить' })).toBeInTheDocument()
})

test('не сохранилось — шаг не меняется, внизу понятно что именно', async () => {
  setVisitLayout('steps')
  backend(inProgress())
  server.use(http.put('*/api/appointments/:id/note', () => HttpResponse.json(
    { type: 'about:blank', title: 'Error', status: 500, detail: 'Сервер недоступен' }, { status: 500 })))
  const panel = await openCard()
  await userEvent.type(await within(panel).findByRole('textbox', { name: 'Жалобы' }), 'Болит')
  await userEvent.click(within(panel).getByRole('button', { name: 'Дальше: Осмотр ›' }))
  expect(await within(panel).findByText('Не сохранилось: заметка — причина в блоке')).toBeInTheDocument()
  const bar = within(panel).getByRole('navigation', { name: 'Шаги приёма' })
  expect(within(bar).getByRole('button', { name: /^1\. Анамнез/ })).toHaveAttribute('aria-current', 'step')
  expect(within(panel).getByRole('textbox', { name: 'Жалобы' })).toHaveValue('Болит')
})

const question = (id: number, title: string, extra: Partial<Schemas['AnamnesisItem']> = {}): Schemas['AnamnesisItem'] =>
  ({ questionId: id, section: 'QUESTION', kind: 'CHECK_TEXT', title, alert: true, yes: false, ...extra })

test('«Анамнез»: заполненная анкета — коротко (важное и когда), весь список — «Изменить»', async () => {
  setVisitLayout('steps')
  backend(inProgress())
  server.use(http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({
    items: [question(1, 'Аллергия?', { code: 'ALLERGY', label: 'Аллергия', yes: true, text: 'лидокаин' }), question(2, 'Диабет?')],
    updatedAt: new Date().toISOString(), updatedBy: 'пациент, дома',
  } satisfies Schemas['AnamnesisView'])))
  const panel = await openCard()
  const short = await within(panel).findByRole('region', { name: 'Анкета пациента' })
  expect(await within(short).findByRole('note', { name: 'Важно перед лечением' })).toHaveTextContent('Аллергия: лидокаин')
  expect(within(short).getByText(/Обновлена .* · пациент, дома/)).toBeInTheDocument()
  expect(within(short).queryByRole('checkbox')).toBeNull()
  // Заполнена — «Заполнить дома» не предлагаем
  expect(within(short).queryByRole('button', { name: /Заполнить дома/ })).toBeNull()
  await userEvent.click(within(short).getByRole('button', { name: 'Изменить' }))
  expect(within(panel).getByRole('checkbox', { name: 'Диабет?' })).toBeInTheDocument()
})

test('«Анамнез»: анкеты нет — одна строка, «Заполнить здесь» и «📲 Заполнить дома»', async () => {
  setVisitLayout('steps')
  backend(inProgress())
  server.use(http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({ items: [question(1, 'Аллергия?')] } satisfies Schemas['AnamnesisView'])))
  const panel = await openCard()
  const short = await within(panel).findByRole('region', { name: 'Анкета пациента' })
  expect(within(short).getByText(/Анкеты нет/)).toBeInTheDocument()
  expect(within(short).queryByRole('checkbox')).toBeNull()
  expect(within(short).getByRole('button', { name: '📲 Заполнить дома' })).toBeInTheDocument()
  await userEvent.click(within(short).getByRole('button', { name: 'Заполнить здесь' }))
  expect(within(panel).getByRole('checkbox', { name: 'Аллергия?' })).toBeInTheDocument()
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
