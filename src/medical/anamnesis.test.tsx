import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { BotHealthAnswer } from './Anamnesis'
import { appointment, me, renderApp, medTab, openMedicalTab } from '../test/fixtures'
import { server } from '../test/server'

afterEach(() => {
  window.location.hash = ''
})

const anamnesis: Schemas['AnamnesisView'] = {
  items: [
    { questionId: 1, code: 'ALLERGY', section: 'QUESTION', kind: 'CHECK_TEXT', title: 'Есть аллергия?', label: '⚠️ Аллергия', alert: true, yes: true, text: 'лидокаин' },
    { questionId: 2, section: 'QUESTION', kind: 'TEXT', title: 'Заметки', alert: false, text: '', yes: false },
    { questionId: 3, section: 'DISEASE', kind: 'CHECK', title: 'Диабет', alert: true, yes: false },
  ],
}

test('медкарта: анкета с плашкой — отметить болезнь и сохранить', async () => {
  window.location.hash = '/patients'
  let saved: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json(anamnesis)),
    http.put('*/api/patients/2/anamnesis', async ({ request }) => {
      saved = await request.json()
      return HttpResponse.json({ ...anamnesis, updatedAt: '2026-10-31T05:00:00Z', updatedBy: 'Айгерим' })
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  // Пилюля «⚠ Аллергия…» — уже в шапке карточки пациента, как в карточке приёма (не плашка с полоской слева)
  const pill = await screen.findByRole('button', { name: /^Важно перед лечением/ })
  expect(pill).toHaveTextContent('⚠Аллергия: лидокаин')
  expect(pill.closest('.panel-head')).not.toBeNull()
  await openMedicalTab()
  await medTab('Анкета')
  const form = await screen.findByRole('form', { name: 'Анкета пациента' })
  expect(within(form).getByRole('textbox', { name: 'Есть аллергия? — что именно' })).toHaveValue('лидокаин')
  await user.click(within(form).getByRole('checkbox', { name: 'Диабет' }))
  await user.type(within(form).getByRole('textbox', { name: 'Заметки' }), 'боится уколов')
  await user.click(within(form).getByRole('button', { name: 'Сохранить анкету' }))
  // Сохранили — форма уступает место сводке: кто, когда, ответы «да» (здесь сервер вернул аллергию)
  expect(await screen.findByText(/^✓ Заполнена .* · Айгерим$/)).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Ответы пациента' })).toHaveTextContent('Есть аллергия лидокаин')
  expect(screen.getByText('На остальные вопросы — «нет».')).toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Анкета пациента' })).toBeNull()
  expect(saved).toEqual({ answers: [
    { questionId: 1, yes: true, text: 'лидокаин' },
    { questionId: 2, yes: false, text: 'боится уколов' },
    { questionId: 3, yes: true },
  ], seen: {} })
})

test('карточка приёма: важное из анкеты — жёлтой пилюлей у пациента; нажать — весь список и «Анкета в медкарте ›»', async () => {
  const asked: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [appointment(10, 1, '10:00', 'Бакыт М.')] : [])),
    http.get('*/api/patients/:id/anamnesis', ({ params }) => {
      asked.push(String(params.id))
      return HttpResponse.json(anamnesis)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const pill = await within(panel).findByRole('button', { name: /^Важно перед лечением/ })
  expect(pill).toHaveTextContent('⚠Аллергия: лидокаин')
  expect(pill).toHaveClass('med-pill', 'danger')
  // У пациента, под именем (с 2026-11-20 пациент — над статусом); отдельной плашки ниже и чипа «❗ Важно для врача» нет
  expect(pill.closest('[aria-label="Пациент"]')).not.toBeNull()
  expect(within(panel).queryByRole('note', { name: 'Важно перед лечением' })).toBeNull()
  expect(within(panel).queryByText('Важно для врача')).toBeNull()
  await user.click(pill)
  expect(pill).toHaveAttribute('aria-expanded', 'true')
  const full = within(panel).getByRole('note', { name: 'Важно перед лечением' })
  expect(full).toHaveTextContent('Аллергия: лидокаин')
  await user.click(within(full).getByRole('button', { name: 'Анкета в медкарте ›' }))
  expect(await screen.findByRole('form', { name: 'Анкета пациента' })).toBeInTheDocument()
  expect(asked).toContain('10')
})

test('анкета ребёнка (V311 бэкенда): заголовок «Анкета ребёнка», детские вопросы — группой «Ребёнок»', async () => {
  window.location.hash = '/patients'
  const kid: Schemas['AnamnesisView'] = { child: true, items: [
    ...(anamnesis.items ?? []),
    { questionId: 7, code: 'KID_HABITS', section: 'QUESTION', kind: 'CHECK_TEXT', title: '👄 Привычки: соска, сосёт палец, дышит ртом', alert: false, yes: false, who: 'CHILD' },
  ] }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айсулуу Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айсулуу Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json(kid)),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: 'Айсулуу Т.' }))
  await openMedicalTab()
  await medTab('Анкета')
  expect(await screen.findByRole('heading', { name: 'Анкета ребёнка: развитие, привычки, аллергии' })).toBeInTheDocument()
  const group = screen.getByRole('group', { name: 'Ребёнок' })
  expect(within(group).getByRole('checkbox', { name: /Привычки: соска/ })).toBeInTheDocument()
  expect(within(screen.getByRole('group', { name: 'Вопросы' })).queryByRole('checkbox', { name: /Привычки/ })).toBeNull()
})

test('ответ пациента в боте «Что-то изменилось в здоровье?» (V435 бэкенда): «без изменений» — строкой, «есть изменения» — плашкой', () => {
  const { rerender } = render(<BotHealthAnswer an={{ ...anamnesis, botAnswer: 'SAME', botAnsweredAt: '2026-12-10T05:00:00Z' }} />)
  expect(screen.getByText(/Пациент подтвердил в боте 10 дек.*: в здоровье без изменений/)).toBeInTheDocument()
  rerender(<BotHealthAnswer an={{ ...anamnesis, botAnswer: 'CHANGED', botAnsweredAt: '2026-12-10T05:00:00Z' }} />)
  expect(screen.getByRole('note')).toHaveTextContent('в здоровье есть изменения')
  rerender(<BotHealthAnswer an={anamnesis} />)
  expect(screen.queryByRole('note')).toBeNull()
  expect(screen.queryByText(/Пациент подтвердил/)).toBeNull()
})

test('карточка приёма: пациент ответил в боте «Да, изменилось» — пилюля «Здоровье изменилось», нажать — анкета', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [appointment(10, 1, '10:00', 'Бакыт М.')] : [])),
    http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({ ...anamnesis, botAnswer: 'CHANGED', botAnsweredAt: '2026-12-10T05:00:00Z' })),
  )
  const user = userEvent.setup()
  renderApp()
  await user.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await user.click(await within(panel).findByRole('button', { name: /Здоровье изменилось/ }))
  const form = await screen.findByRole('form', { name: 'Анкета пациента' })
  expect(within(form).getByText(/в здоровье есть изменения/)).toBeInTheDocument()
})

/** Медкарта пациента «Айгуль Т.», вкладка «Анкета»; saves — тела PUT. */
async function openAnamnesis(view: () => Schemas['AnamnesisView'], put: (body: unknown) => Response) {
  window.location.hash = '/patients'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/patients/recent', () => HttpResponse.json([{ id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }])),
    http.get('*/api/appointments/by-patient/2', () => HttpResponse.json({
      patient: { id: 2, fullName: 'Айгуль Т.', phone: '996700333444' }, done: 1, noShow: 0, cancelled: 0, upcoming: [], past: [],
    })),
    http.get('*/api/appointments/debts', () => HttpResponse.json([])),
    http.get('*/api/patients/2/teeth', () => HttpResponse.json([])),
    http.get('*/api/patients/2/plan', () => HttpResponse.json([])),
    http.get('*/api/patients/2/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/2/files', () => HttpResponse.json([])),
    http.get('*/api/patients/2/anamnesis', () => HttpResponse.json(view())),
    http.put('*/api/patients/2/anamnesis', async ({ request }) => put(await request.json())),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Айгуль Т.' }))
  await openMedicalTab()
  await medTab('Анкета')
}

const healthy: Schemas['AnamnesisView'] = {
  items: anamnesis.items!.map((i) => ({ ...i, yes: false, text: '' })), updatedAt: '2026-11-10T05:00:00Z', updatedBy: 'пациент, дома по ссылке',
}

test('пациент ответил на всё «нет»: видно, что анкета заполнена, кем и когда, а не пустые галочки', async () => {
  await openAnamnesis(() => healthy, () => HttpResponse.json(healthy))
  expect(await screen.findByText(/^✓ Заполнена .* · пациент, дома по ссылке$/)).toBeInTheDocument()
  expect(screen.getByText('На все вопросы — «нет».')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Диабет' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Попросить обновить' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Изменить' }))
  expect(screen.getByRole('checkbox', { name: 'Диабет' })).not.toBeChecked()
})

test('пациент заполнил, пока медкарта открыта: сервер отвечает 409, его ответы появляются, отметка врача остаётся', async () => {
  const empty: Schemas['AnamnesisView'] = { items: healthy.items }
  const filled: Schemas['AnamnesisView'] = { ...anamnesis, updatedAt: '2026-11-11T05:00:00Z', updatedBy: 'пациент, дома по ссылке' }
  let now = empty
  const saves: { seen?: unknown }[] = []
  await openAnamnesis(() => now, (body) => {
    saves.push(body as { seen?: unknown })
    if (saves.length > 1) return HttpResponse.json(filled)
    now = filled
    return HttpResponse.json({ code: 'anamnesis-changed', detail: 'Анкету только что обновили — проверьте ответы и сохраните ещё раз' }, { status: 409 })
  })
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Диабет' }))
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить анкету' }))
  expect(await screen.findByText(/Анкету только что обновили/)).toBeInTheDocument()
  expect(await screen.findByDisplayValue('лидокаин')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Диабет' })).toBeChecked()
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить анкету' }))
  await screen.findByText(/^✓ Заполнена/)
  expect(saves.map((s) => s.seen)).toEqual([{}, { at: '2026-11-11T05:00:00Z' }])
})
