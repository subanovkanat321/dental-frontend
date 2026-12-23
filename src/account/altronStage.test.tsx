import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import type { TalkAnswer, TalkState } from '../voice/useTalk'
import { AltronStage, STAGE_CHIPS } from './AltronStage'

type Day = Schemas['DayCardDay']

/** Вымышленный день клиники глазами руководителя: видит всех врачей, выручку и долги. */
const DAY: Day = {
  own: false, total: 9, done: 3, left: 5, unconfirmedTomorrow: 2, unconfirmedLink: 'screen=booked&day=tomorrow&unconfirmed=1',
  tasks: 2, alerts: 1, debtors: 3, debtSom: 12500, revenueSom: 48200, tomorrow: 1,
  next: { startAt: '2026-11-02T08:30:00Z', patient: 'Т. А.', doctor: 'Айгерим С.', link: 'appointment=5' },
  upcoming: [{ startAt: '2026-11-02T08:30:00Z', patient: 'Т. А.', doctor: 'Айгерим С.', link: 'appointment=5' }],
  todo: [{ title: 'Заказать перчатки', dueAt: '2026-11-02T10:00:00Z', overdue: false, link: 'screen=tasks&task=4' },
    { title: 'Проверить стерилизатор', overdue: false, link: 'screen=tasks&task=7' }],
}

function show(props: Partial<Parameters<typeof AltronStage>[0]> = {}) {
  const calls = { open: [] as string[], quick: [] as string[], chosen: [] as string[], tap: 0, stop: 0, close: 0 }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AltronStage me={me} state={'off' as TalkState} heard="" asked="" answer={null} note={null} level={() => null} beat={() => 0} chips={[]}
        onTap={() => { calls.tap++ }} onChoose={(_a, label) => { calls.chosen.push(label) }} onQuick={(c) => { calls.quick.push(c.id) }}
        onOpen={(link) => { calls.open.push(link) }} onStop={() => { calls.stop++ }} onClose={() => { calls.close++ }} {...props} />
    </QueryClientProvider>,
  )
  return calls
}

const stage = () => screen.getByRole('dialog', { name: 'Альтрон — разговор голосом' })

beforeEach(() => {
  server.use(
    http.get('*/api/assist/day', () => HttpResponse.json(DAY)),
    http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 2 })),
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 0 })),
  )
})

test('руководитель: выручка и долги — отдельной панелью, строки открывают своё место в приложении', async () => {
  const user = userEvent.setup()
  const calls = show()
  const today = await within(stage()).findByRole('region', { name: 'Сегодня · вся клиника' })
  expect(within(today).getByText('9')).toBeInTheDocument()
  expect(within(today).getByText('приёмов')).toBeInTheDocument()
  // Врач виден тому, кто смотрит всю клинику; одна запись на завтра — «1 приём»
  expect(within(today).getByRole('button', { name: /14:30\s*Т\. А\.\s*Айгерим С\./ })).toBeInTheDocument()
  expect(within(today).getByText('Завтра — 1 приём')).toBeInTheDocument()
  const cash = within(stage()).getByRole('region', { name: 'Выручка сегодня' })
  expect(within(cash).getByText(/^48\s200$/)).toBeInTheDocument()
  // Долги — рядом с выручкой, а не второй раз в «Требует внимания»
  const attention = within(stage()).getByRole('region', { name: 'Требует внимания' })
  expect(within(attention).queryByText(/Должны/)).not.toBeInTheDocument()
  expect(within(attention).queryByText(/Задачи на сегодня/)).not.toBeInTheDocument()
  expect(within(attention).getByRole('button', { name: /2 заявки на запись/ })).toBeInTheDocument()
  // Дело без срока — без подписи о сроке; все дела уместились — «ещё» нет
  const tasks = within(stage()).getByRole('region', { name: 'Дела на сегодня · 2' })
  expect(within(tasks).getByRole('button', { name: /Заказать перчатки\s*до 16:00/ })).toBeInTheDocument()
  expect(within(tasks).getByRole('button', { name: 'Проверить стерилизатор' })).toBeInTheDocument()
  expect(within(tasks).queryByRole('button', { name: /все задачи/ })).not.toBeInTheDocument()

  await user.click(within(today).getByRole('button', { name: /14:30/ }))
  await user.click(within(cash).getByRole('button', { name: /48\s200/ }))
  await user.click(within(cash).getByRole('button', { name: /Должны 3 пациента — 12\s500\sсом/ }))
  await user.click(within(tasks).getByRole('button', { name: 'Проверить стерилизатор' }))
  await user.click(within(attention).getByRole('button', { name: 'Не подтвердили завтра: 2' }))
  expect(calls.open).toEqual(['appointment=5', 'screen=cash', 'screen=debtors', 'screen=tasks&task=7', 'screen=booked&day=tomorrow&unconfirmed=1'])
  // «Важно в анкете» — не переход, а готовый вопрос: ответ прозвучит
  await user.click(within(attention).getByRole('button', { name: /Важно в анкете у 1 пациента сегодня/ }))
  expect(calls.quick).toEqual(['ALERTS'])
})

test('ответ с карточкой: «Да» — единственная залитая кнопка; пока думает — кнопки и шар не нажать; Esc закрывает', async () => {
  const user = userEvent.setup()
  const answer: TalkAnswer = {
    text: 'Записать?\nТестов Б. — завтра 15:00', yes: async () => ({ text: 'Записал.' }), no: async () => ({ text: 'Хорошо.' }),
    choices: [{ label: 'Другое время', pick: async () => ({ text: 'Какое?' }) }], links: [{ label: 'Открыть приём', link: 'appointment=9' }],
  }
  const chips = Array.from({ length: STAGE_CHIPS + 2 }, (_, i) => ({ id: `Q${i}`, label: `Вопрос ${i}` }))
  const calls = show({ state: 'listening', asked: 'запиши Бакыта', heard: '', answer, chips })
  const box = within(stage()).getByRole('region', { name: 'Ответ' })
  expect(within(box).getByText(/Тестов Б\. — завтра 15:00/)).toBeInTheDocument()
  expect(within(stage()).getByText('«запиши Бакыта»')).toBeInTheDocument()
  expect(within(stage()).getByText('слушаю')).toBeInTheDocument()
  expect(within(box).getByRole('button', { name: 'Да' })).toHaveClass('yes')
  expect(stage().querySelectorAll('.yes')).toHaveLength(1)
  await user.click(within(box).getByRole('button', { name: 'Да' }))
  await user.click(within(box).getByRole('button', { name: 'Другое время' }))
  await user.click(within(box).getByRole('button', { name: 'Открыть приём' }))
  expect(calls.chosen).toEqual(['Да', 'Другое время'])
  expect(calls.open).toEqual(['appointment=9'])
  // Подсказок на экране — не больше STAGE_CHIPS: остальные готовые вопросы в переписке
  expect(within(within(stage()).getByRole('region', { name: 'Спросите вслух или нажмите' })).getAllByRole('button')).toHaveLength(STAGE_CHIPS)
  await user.click(within(stage()).getByRole('button', { name: 'Я договорил — ответить' }))
  expect(calls.tap).toBe(1)
  await user.keyboard('{Escape}')
  expect(calls.close).toBe(1)
})

test('думает — шар и кнопки карточки выключены; отвечает — шар перебивает; что слышно сейчас — важнее прошлого вопроса', async () => {
  const answer: TalkAnswer = { text: 'Записать?', yes: async () => ({ text: '' }) }
  show({ state: 'thinking', asked: 'запиши', answer, chips: [{ id: 'NEXT', label: 'Кто следующий' }] })
  expect(within(stage()).getByRole('button', { name: 'Альтрон думает' })).toBeDisabled()
  expect(within(stage()).getByRole('button', { name: 'Да' })).toBeDisabled()
  expect(within(stage()).getByRole('button', { name: 'Кто следующий' })).toBeDisabled()
  // «Закончить» работает всегда
  expect(within(stage()).getByRole('button', { name: 'Закончить' })).toBeEnabled()
})

test('без входа сотрудника день клиники не спрашиваем: на экране только шар и разговор', async () => {
  let asked = 0
  server.use(http.get('*/api/assist/day', () => { asked++; return HttpResponse.json(DAY) }))
  show({ me: { ...me, doctor: false }, state: 'listening', heard: 'кто след', asked: 'прошлый вопрос' })
  expect(within(stage()).getByText('«кто след»')).toBeInTheDocument()
  expect(within(stage()).queryByText('«прошлый вопрос»')).not.toBeInTheDocument()
  expect(within(stage()).queryByRole('region', { name: /Сегодня/ })).not.toBeInTheDocument()
  expect(asked).toBe(0)
})
