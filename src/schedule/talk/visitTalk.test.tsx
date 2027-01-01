import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { appointment, me, renderApp } from '../../test/fixtures'
import { server } from '../../test/server'
import { fakeSpeech, speech } from '../../test/speech'
import { waitForSlow } from '../../test/wait'
import { resetAppSpeaker } from '../../voice/speaker'
import { startVisitTalk } from './open'

type Talk = Schemas['VisitTalkControllerTalk']

// Вымышленный пациент; приём идёт (в тестах сейчас 12:00)
const visit = appointment(10, 1, '11:50', 'Бакыт М.', { serviceName: 'Лечение кариеса', version: 3 })

const talk = (t: Partial<Talk>): Talk => ({
  state: 's', text: '', voice: '', options: [], signal: 'NONE', teeth: [], services: [], prescriptions: [], plan: [], note: [], missing: [], warnings: [], ...t,
})

/** «36 — анестезия, пломба, цвет А2» — как отвечает сервер. */
const filling = talk({
  state: 'first', text: '36 — анестезия, пломба.', question: 'Записать?', voice: '36 — анестезия, пломба. Записать?', about: 'SAVE',
  teeth: [{ key: 'tooth:36', tooth: 36, state: 'FILLING', surfaces: [], note: 'пломба, A2' }],
  services: [{ key: 'service:351', serviceId: 351, name: 'Лечение кариеса', teeth: [36], qty: 1, had: false, options: [{ id: 351, name: 'Лечение кариеса', priceSom: 1500 }] }],
  note: [{ title: 'Лечение', text: 'Зуб 36: анестезия, пломба (A2).' }],
})

type Sent = [string, Record<string, unknown>]

/** Сервер: на каждую фразу и нажатие — следующий ответ из списка. */
function backend(answers: Talk[], o: { note?: Partial<Schemas['VisitNoteView']>; visit?: Schemas['AppointmentView']; who?: Schemas['BookingViewsMe']; saved?: () => Response; chat?: (body: Record<string, unknown>) => Schemas['AssistChatAnswered'] } = {}) {
  const sent: Sent[] = []
  const queue = [...answers]
  let a = o.visit ?? visit
  const body = async (request: Request) => await request.json() as Record<string, unknown>
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(o.who ?? me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(Number(new URL(request.url).searchParams.get('doctorId')) === 1 ? [a] : [])),
    http.get('*/api/appointments/10', () => HttpResponse.json(a)),
    http.get('*/api/appointments/:id/note', () => HttpResponse.json({ note: '', ...o.note })),
    http.put('*/api/appointments/:id/note', async ({ request }) => {
      const b = await body(request)
      sent.push(['note', b])
      return HttpResponse.json({ note: b.note as string })
    }),
    http.post('*/api/appointments/:id/talk', async ({ request }) => {
      sent.push(['talk', await body(request)])
      return HttpResponse.json(queue.shift() ?? talk({ state: 'empty' }))
    }),
    http.post('*/api/appointments/:id/talk/press', async ({ request }) => {
      sent.push(['press', await body(request)])
      return HttpResponse.json(queue.shift() ?? talk({ state: 'empty' }))
    }),
    http.post('*/api/appointments/:id/talk/save', async ({ request }) => {
      sent.push(['save', await body(request)])
      return o.saved?.() ?? HttpResponse.json({ state: 'saved', notices: [] } satisfies Schemas['VisitTalkControllerTalkSaved'])
    }),
    http.post('*/api/appointments/:id/status', async ({ request }) => {
      const b = await body(request)
      sent.push(['status', b])
      a = { ...a, status: b.status as typeof a.status, version: a.version + 1 }
      return HttpResponse.json(a)
    }),
    http.post('*/api/assist/chat', async ({ request }) => {
      const b = await body(request)
      sent.push(['chat', b])
      return HttpResponse.json(o.chat?.(b) ?? { handled: false, rows: [], keepButtons: false, template: false })
    }),
  )
  return sent
}

async function openVisit() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.findByRole('region', { name: 'Альтрон' })
}

/** Набрать фразу вместо голоса. */
async function type(text: string) {
  const block = () => screen.getByRole('region', { name: 'Альтрон' })
  const open = within(block()).queryByRole('button', { name: 'написать текстом' })
  if (open) await userEvent.click(open)
  await userEvent.type(await within(block()).findByRole('textbox', { name: 'Написать Альтрону' }), `${text}{Enter}`)
}

const list = () => screen.findByRole('group', { name: 'Впишу в карточку' })

beforeEach(() => fakeSpeech())
afterEach(() => {
  resetAppSpeaker()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

test('пустой приём: пример под услугу записи и кнопка; микрофон до нажатия не включается', async () => {
  backend([])
  const block = await openVisit()
  expect(within(block).getByRole('heading', { name: 'Скажите, что сделали, — впишу сам' })).toBeInTheDocument()
  expect(block).toHaveTextContent('36 — анестезия, пломба, цвет А2')
  expect(await within(block).findByRole('button', { name: 'Сказать Альтрону' })).toBeInTheDocument()
  expect(speech.starts).toBe(0)
})

test('фраза — список «Впишу в карточку»; ничего не записано, пока не нажали «Записать»; записали — видно, что', async () => {
  const sent = backend([filling])
  await openVisit()
  await type('36 анестезия пломба цвет А2')
  const box = await list()
  expect(within(box).getByText('Лечение кариеса')).toBeInTheDocument()
  expect(box).toHaveTextContent('36 · 1 500 сом')
  // «Пломба» у зуба уже сказана состоянием — второй раз не пишем
  expect(box).toHaveTextContent('36 Пломба · A2')
  expect(box).toHaveTextContent('Лечение: Зуб 36: анестезия, пломба (A2).')
  expect(sent).toEqual([['talk', { text: '36 анестезия пломба цвет А2' }]])

  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  expect(await screen.findByText(/Лечение кариеса · зуб 36 · заметка/)).toHaveTextContent('✓ Записано в карточку:')
  expect(sent[1]).toEqual(['save', { state: 'first' }])
  expect(screen.queryByRole('group', { name: 'Впишу в карточку' })).not.toBeInTheDocument()

  // Продолжили — сервер получает своё же состояние: записанное не впишется второй раз
  await type('ещё 37 кариес пломба')
  await waitForSlow(() => expect(sent[2]).toEqual(['talk', { state: 'saved', text: 'ещё 37 кариес пломба' }]))
})

test('лишнее — ✕, услугу — из прайса, зуб — кнопкой', async () => {
  const which = talk({ state: 'q', text: 'Пломба.', question: 'На какой зуб?', voice: 'На какой зуб?', about: 'TOOTH', options: [{ label: '36', value: '36' }, { label: '46', value: '46' }] })
  const open: Talk = { ...filling, state: 'o', services: [{ ...filling.services[0]!, serviceId: undefined, name: 'Лечение кариеса', options: [{ id: 351, name: 'Кариес, средний', priceSom: 1500 }, { id: 352, name: 'Кариес, глубокий', priceSom: 2500 }] }] }
  const sent = backend([which, open, { ...filling, state: 'p' }, { ...filling, state: 'd', note: [] }])
  await openVisit()
  await type('поставил пломбу')
  expect(await screen.findByText('На какой зуб?')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '36' }))
  await waitForSlow(() => expect(sent[1]).toEqual(['press', { state: 'q', op: 'ANSWER', value: '36' }]))

  const box = await list()
  await userEvent.click(within(box).getByRole('combobox', { name: 'Услуга: Лечение кариеса, 36' }))
  await userEvent.click(await screen.findByRole('option', { name: /глубокий/ }))
  await waitForSlow(() => expect(sent[2]).toEqual(['press', { state: 'o', op: 'PICK', key: 'service:351', value: '352' }]))

  await waitForSlow(() => expect(screen.getByRole('button', { name: 'Не вписывать: заметка' })).toBeEnabled())
  await userEvent.click(screen.getByRole('button', { name: 'Не вписывать: заметка' }))
  await waitForSlow(() => expect(sent[3]).toEqual(['press', { state: 'p', op: 'DROP', key: 'note' }]))
  await waitForSlow(() => expect(screen.queryByText(/Зуб 36: анестезия/)).not.toBeInTheDocument())
})

test('голосом: сказали, услышали список, сказали «записывай» — записано, и «Альтрон» слушает дальше', async () => {
  const sent = backend([filling, { ...filling, signal: 'SAVE' }])
  const block = await openVisit()
  speech.phrases = ['36 анестезия пломба', 'записывай']
  await userEvent.click(await within(block).findByRole('button', { name: 'Сказать Альтрону' }))
  await waitForSlow(() => expect(sent.map(([what]) => what)).toEqual(['talk', 'talk', 'save']))
  expect(speech.spoken.join(' ')).toContain('анестезия, пломба')
  await waitForSlow(() => expect(speech.spoken).toContain('Записал.'))
  expect(await screen.findByText(/Записано в карточку/)).toBeInTheDocument()
  // После «Записал» микрофон снова включился: дальше можно говорить
  await waitForSlow(() => expect(speech.starts).toBeGreaterThanOrEqual(3))
})

test('назвали «Альтрон» при открытой карточке — начинается разговор приёма', async () => {
  const sent = backend([filling])
  const block = await openVisit()
  await within(block).findByRole('button', { name: 'Сказать Альтрону' })
  speech.phrases = ['36 анестезия пломба']
  expect(startVisitTalk()).toBe(true)
  await waitForSlow(() => expect(sent[0]).toEqual(['talk', { text: '36 анестезия пломба' }]))
})

test('«приём закончен»: записал и предложил «Состоялся»; «Да» — отмечен', async () => {
  const sent = backend([filling, { ...filling, signal: 'FINISH' }])
  await openVisit()
  await type('36 анестезия пломба')
  await list()
  await type('приём закончен')
  expect(await screen.findByText('Отметить приём «Состоялся»?')).toBeInTheDocument()
  expect(sent.map(([what]) => what)).toEqual(['talk', 'talk', 'save'])
  await userEvent.click(screen.getByRole('button', { name: 'Да' }))
  await waitForSlow(() => expect(sent.at(-1)).toEqual(['status', { version: 3, status: 'DONE' }]))
})

test('сказали и не записали, нажали «Приём состоялся» — сначала запишет; отказались — приём не закрыт', async () => {
  const sent = backend([filling])
  await openVisit()
  await type('36 анестезия пломба')
  await list()
  const done = () => screen.getAllByRole('button', { name: 'Приём состоялся' })[0]!
  await userEvent.click(done())
  const first = await screen.findByRole('alertdialog')
  expect(first).toHaveTextContent('Записать в карточку то, что вы сказали (Лечение кариеса · зуб 36 · заметка), и отметить приём?')
  await userEvent.click(within(first).getByRole('button', { name: 'Не сейчас' }))
  expect(sent.map(([what]) => what)).toEqual(['talk'])

  await userEvent.click(done())
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Записать и отметить' }))
  await waitForSlow(() => expect(sent.map(([what]) => what)).toEqual(['talk', 'save', 'status']))
})

test('не записалось — причина на экране, список остался, приём не закрыт', async () => {
  const sent = backend([filling], { saved: () => HttpResponse.json({ title: 'Conflict', status: 409, detail: 'Приём изменили на другом устройстве' }, { status: 409 }) })
  await openVisit()
  await type('36 анестезия пломба')
  await list()
  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Приём изменили на другом устройстве')
  expect(await list()).toBeInTheDocument()
  expect(screen.queryByText(/Записано в карточку/)).not.toBeInTheDocument()

  await userEvent.click(screen.getAllByRole('button', { name: 'Приём состоялся' })[0]!)
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Записать и отметить' }))
  await waitForSlow(() => expect(sent.filter(([what]) => what === 'save')).toHaveLength(2))
  expect(sent.some(([what]) => what === 'status')).toBe(false)
})

test('назвали следующий визит — после записи предложит записать на этот день', async () => {
  backend([{ ...filling, next: { key: 'fact:2', inDays: 7, day: '2026-11-18' } }], {
    saved: () => HttpResponse.json({ state: 'saved', notices: ['Каналы 46 — в плане отмечено'], next: { key: 'fact:2', inDays: 7, day: '2026-11-18' } }),
  })
  await openVisit()
  await type('36 пломба, следующий визит через неделю')
  expect(await list()).toHaveTextContent('Следующий визит')
  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  expect(await screen.findByText('Следующий визит — ср, 18 нояб. Записать пациента?')).toBeInTheDocument()
  expect(screen.getByText('Каналы 46 — в плане отмечено')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Нет' }))
  expect(await screen.findByRole('button', { name: 'Записать на ср, 18 нояб' })).toBeInTheDocument()
})

test('следующий визит с днём и часом: в списке — день, час и зачем; «Да» — помощник записывает на этот день и час', async () => {
  const next = { key: 'fact:2', inDays: 7, day: '2026-11-18', at: '10:00', why: 'снять швы' }
  const sent = backend([{ ...filling, next }], {
    saved: () => HttpResponse.json({ state: 'saved', notices: [], next }),
    chat: () => ({ handled: true, text: 'Свободно в 10:00. Записать?', rows: [], keepButtons: false, template: false }),
  })
  await openVisit()
  await type('36 пломба, снять швы в среду в 10')
  expect(await list()).toHaveTextContent('ср, 18 нояб в 10:00 · снять швы')
  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  expect(await screen.findByText('Следующий визит — ср, 18 нояб в 10:00. Записать пациента?')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Да' }))
  expect(await screen.findByText('Свободно в 10:00. Записать?')).toBeInTheDocument()
  expect(sent.at(-1)).toEqual(['chat', { text: 'запиши его на 18 ноября в 10:00', appointmentId: 10 }])
})

test('следующий визит «утром»: кнопка после «Нет» — с днём и временем суток', async () => {
  const next = { key: 'fact:2', inDays: 7, day: '2026-11-18', at: 'утром' }
  backend([{ ...filling, next }], { saved: () => HttpResponse.json({ state: 'saved', notices: [], next }) })
  await openVisit()
  await type('36 пломба, придёт в среду утром')
  await list()
  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Нет' }))
  expect(await screen.findByRole('button', { name: 'Записать на ср, 18 нояб утром' })).toBeInTheDocument()
})

test('вопрос о пациенте — обычному помощнику, об этом приёме; не понял — честно говорит', async () => {
  const pass = talk({ state: 'x', signal: 'PASS' })
  const sent = backend([pass, pass], {
    chat: (b) => (String(b.text).includes('должен') ? { handled: true, text: 'Долга нет.', rows: [], keepButtons: false, template: false } : { handled: false, rows: [], keepButtons: false, template: false }),
  })
  await openVisit()
  await type('сколько он должен')
  expect(await screen.findByText('Долга нет.')).toBeInTheDocument()
  expect(sent[1]).toEqual(['chat', { text: 'сколько он должен', appointmentId: 10 }])
  await type('какая сегодня погода')
  expect(await screen.findByText('Это не о приёме. Спросите в Tish AI.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Открыть Tish AI' })).toBeInTheDocument()
})

test('набранная рядом заметка сохраняется раньше записи «Альтрона»', async () => {
  const sent = backend([filling], { note: { note: 'Жалоб нет' } })
  await openVisit()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Заметка о приёме' }), '. Аллергии нет')
  await type('36 анестезия пломба')
  await list()
  await userEvent.click(screen.getByRole('button', { name: 'Записать' }))
  await waitForSlow(() => expect(sent.map(([what]) => what)).toEqual(['talk', 'note', 'save']))
})

test('нет права писать заметку — блока нет; микрофона нет — поле сразу на виду', async () => {
  backend([], { note: { editable: false } })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  await screen.findAllByRole('button', { name: 'Приём состоялся' })
  expect(screen.queryByRole('region', { name: 'Альтрон' })).not.toBeInTheDocument()
})

test('браузер без распознавания речи: кнопки нет, поле «Написать Альтрону» — сразу', async () => {
  vi.stubGlobal('webkitSpeechRecognition', undefined)
  backend([])
  const block = await openVisit()
  expect(await within(block).findByRole('textbox', { name: 'Написать Альтрону' })).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: 'Сказать Альтрону' })).not.toBeInTheDocument()
})
