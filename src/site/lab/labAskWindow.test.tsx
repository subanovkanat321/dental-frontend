import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { addDays, todayIn } from '../../lib/time'
import { fakeLab, labClient, labOrder, labPrice, labStats, labTask, labTech, openLab, warmLab } from '../../test/lab'
import { askReport } from '../../test/labAsk'
import { server } from '../../test/server'

/** Окно «Альтрона»: ответ — по данным кабинета, дело — после «да» теми же запросами, что и кнопки. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const FIELD = 'Спросите или скажите, что сделать'
const open = async () => {
  const sent: { what: string; body: unknown }[] = []
  const stock = { items: [{ id: 1, name: 'Винт M1.6', unit: 'шт', qty: 3, minQty: 4 }], moves: [] }
  const taken = (path: string, reply: () => Response) => http.post(path, async ({ request }) => {
    const text = await request.text()
    sent.push({ what: new URL(request.url).pathname, body: text ? JSON.parse(text) as unknown : undefined })
    return reply()
  })
  server.use(
    http.get('*/web/l/stock', () => HttpResponse.json(stock)),
    taken('*/web/l/expenses', () => new HttpResponse(null, { status: 204 })),
    taken('*/web/l/stock/:id/moves', () => { stock.items[0]!.qty += 10; return HttpResponse.json({}) }),
    taken('*/web/l/own/clients/:id/pay', () => HttpResponse.json({ status: 422, detail: 'Не оплачено только 1 000 сом' }, { status: 422, headers: { 'content-type': 'application/problem+json' } })),
    taken('*/web/l/own/orders/:id/tasks', () => HttpResponse.json({}, { status: 201 })),
    http.patch('*/web/l/own/orders/:id', async ({ request, params }) => { sent.push({ what: `PATCH order ${String(params.id)}`, body: await request.json() }); return HttpResponse.json({}) }),
    http.get('*/web/l/report', ({ request }) => {
      const month = new URL(request.url).searchParams.get('from')
      return HttpResponse.json({ ...askReport, from: month, to: month })
    }),
  )
  fakeLab({ own: { clients: [labClient({ dueSom: 5000 })], prices: [labPrice('Коронка циркониевая', undefined, 3)], orders: [labOrder({ dueOn: addDays(todayIn(), -1) })] }, techs: [labTech()] })
  const { user } = openLab()
  await user.click(await screen.findByRole('button', { name: /Спросите Альтрона/ }))
  const box = within(await screen.findByRole('dialog', { name: 'Альтрон' }))
  const tell = (q: string) => user.type(box.getByRole('textbox', { name: FIELD }), `${q}{Enter}`)
  return { user, box, tell, sent }
}

test('Готовый вопрос — ответ и сам заказ; нажали заказ — открылась его карточка, окна нет', async () => {
  const { user, box } = await open()
  await user.click(box.getByRole('button', { name: 'Что просрочено?' }))
  expect(box.getByRole('status')).toHaveTextContent('Просрочено: 1.')
  await user.click(box.getAllByRole('link', { name: /^№ 4/ })[0]!)
  await waitFor(() => expect(window.location.hash).toBe('#/orders/own/9'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('Расход по шагам: сколько, на что, «Записать?» — и записал после «Да»', async () => {
  const { user, box, tell, sent } = await open()
  await tell('запиши расход')
  expect(box.getByRole('status')).toHaveTextContent('Сколько потратили?')
  await tell('3000')
  await user.click(box.getByRole('button', { name: 'Материалы' }))
  expect(box.getByRole('status')).toHaveTextContent('Расход 3 000 сом: Материалы, сегодня. Записать?')
  expect(sent).toEqual([])
  await user.click(box.getByRole('button', { name: 'Да, записать' }))
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Записал расход'))
  expect(sent).toEqual([{ what: '/web/l/expenses', body: { som: 3000, category: 'MATERIALS' } }])
  expect(box.queryByRole('button', { name: 'Да, записать' })).toBeNull()
})

test('«Нет» — ничего не записано; «да» словом — то же, что кнопка', async () => {
  const { user, box, tell, sent } = await open()
  await tell('запиши расход 500 на такси')
  await user.click(box.getByRole('button', { name: 'Нет' }))
  expect(box.getByRole('status')).toHaveTextContent('Хорошо, не записываю.')
  await tell('да')
  expect(sent).toEqual([])
  await tell('запиши расход 500 на такси')
  await tell('да')
  await waitFor(() => expect(sent).toHaveLength(1))
})

test('Сервер не принял — говорит прямо и оставляет «Да», чтобы попробовать снова', async () => {
  const { box, tell } = await open()
  await tell('Улыбка заплатила 2000')
  await tell('да')
  expect(await screen.findByText('Не оплачено только 1 000 сом')).toBeInTheDocument()
  expect(box.getByRole('status')).toHaveTextContent('Не получилось')
  expect(box.getByRole('button', { name: 'Да, записать' })).toBeEnabled()
})

test('«Отдай заказ 4 Азамату» — сначала смотрит, кто делает, потом спрашивает и отдаёт', async () => {
  const { box, tell, sent } = await open()
  await tell('отдай заказ 4 Азамату')
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Заказ № 4, Улыбка. Делает: Азамат. Отдать?'))
  await tell('да')
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Азамат'))
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ what: '/web/l/own/orders/9/tasks', body: { techId: 7 } }))
})

test('Новый заказ — можно и формой: всё, что понял, уже вписано', async () => {
  const { user, box, tell } = await open()
  await tell('запиши заказ для Улыбки коронка циркониевая 36 А2 завтра')
  expect(box.getByRole('status')).toHaveTextContent('Улыбка: Коронка циркониевая 36, A2')
  await user.click(box.getByRole('button', { name: 'Открыть форму' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Новый заказ' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Что сделать' })).toHaveTextContent('Коронка')
  expect(screen.getByRole('textbox', { name: /Зубы/ })).toHaveValue('36')
})

test('«Пришло 10 винтов» — записал приход, и склад в ответах уже новый', async () => {
  const { user, box, tell, sent } = await open()
  await user.click(await box.findByRole('button', { name: 'Что заканчивается на складе?' }))
  expect(box.getByRole('status')).toHaveTextContent('Пора заказать: Винт M1.6 — 3 шт.')
  await tell('пришло 10 винтов')
  await tell('да')
  await waitFor(() => expect(sent).toEqual([{ what: '/web/l/stock/1/moves', body: { kind: 'IN', qty: 10 } }]))
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('13 шт'))
  await tell('сколько винтов осталось')
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('На складе: Винт M1.6 — 13 шт.'))
})

test('Не понял — так и говорит и показывает, что умеет', async () => {
  const { box, tell } = await open()
  await tell('почему трава зелёная')
  expect(box.getByRole('status')).toHaveTextContent('Не понял вопрос')
  expect(box.getByRole('button', { name: 'Что сегодня по заказам?' })).toBeInTheDocument()
  expect(box.getByRole('button', { name: 'Перенеси заказ 4 на пятницу' })).toBeInTheDocument()
})

test('Отчёт за период догружается сам, «а за прошлый месяц?» — тот же вопрос', async () => {
  const { box, tell } = await open()
  await tell('какая прибыль за этот месяц')
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('получено 180 000 сом, техникам 60 000 сом, расходы 35 000 сом. Осталось 85 000 сом.'))
  const first = box.getByRole('status').textContent
  await tell('а за прошлый месяц')
  await waitFor(() => expect(box.getByRole('status').textContent).not.toBe(first))
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Осталось 85 000 сом.'))
})

test('Срок с часом и «срочно» уходят на сервер: день, время, пометка', async () => {
  const { box, tell, sent } = await open()
  await tell('перенеси заказ 4 на завтра к 15:00')
  expect(box.getByRole('status')).toHaveTextContent('15:00')
  await tell('да')
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ what: 'PATCH order 9', body: { dueOn: addDays(todayIn(), 1), dueAt: '15:00' } }))
})

test('«Повтори» — тот же ответ, «закрой» — окна нет', async () => {
  const { box, tell } = await open()
  await tell('что просрочено')
  await tell('повтори')
  expect(box.getByRole('status')).toHaveTextContent('Просрочено: 1.')
  await tell('закрой')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('Техник вернул работу словами — она уходит в свободные', async () => {
  const back: string[] = []
  const step = labTask({ id: 5, number: 15, step: 1 })
  server.use(http.delete('*/web/l/tasks/:id', ({ params }) => { back.push(String(params.id)); return new HttpResponse(null, { status: 204 }) }))
  fakeLab({ cabinet: { technician: true, team: false }, own: { labName: undefined }, mine: { name: 'Азамат', stats: labStats(0), tasks: [step] } })
  const { user } = openLab('#/mine')
  await user.click((await screen.findAllByRole('button', { name: 'Альтрон' }))[0]!)
  const box = within(await screen.findByRole('dialog', { name: 'Альтрон' }))
  await user.type(box.getByRole('textbox', { name: FIELD }), 'верни 15{Enter}')
  expect(box.getByRole('status')).toHaveTextContent('Вернуть в свободные?')
  await user.type(box.getByRole('textbox', { name: FIELD }), 'да{Enter}')
  await waitFor(() => expect(back).toEqual(['5']))
})

test('Отчёт не загрузился — говорит прямо, а не показывает нули', async () => {
  const { box, tell } = await open()
  server.use(http.get('*/web/l/report', () => HttpResponse.json({}, { status: 500 })))
  await tell('какая прибыль за этот месяц')
  await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Не загрузилось. Проверьте связь и спросите ещё раз.'))
})

// Владелец, 2027-01-02: «сделай так, чтобы Альтрона можно было остановить, чтобы он дальше не читал»
test('Спросили голосом — отвечает вслух; пока читает, на месте микрофона «Остановить ответ»: нажали — замолчал', async () => {
  const synth = {
    speaking: false,
    cancelled: 0,
    said: [] as string[],
    getVoices: () => [{ lang: 'ru-RU', localService: true, default: true, name: 'Тестовый голос' }],
    speak(u: { text: string; onstart: (() => void) | null }) {
      synth.said.push(u.text)
      synth.speaking = true
      window.setTimeout(() => u.onstart?.(), 0)
    },
    cancel() {
      if (synth.speaking) synth.cancelled++
      synth.speaking = false
    },
  }
  class Utterance {
    onstart: (() => void) | null = null
    onend: (() => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly text: string) {}
  }
  /** Распознавание браузера: включили — «услышало» вопрос и выключилось. */
  class Speech {
    onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null
    onerror: ((e: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    start() {
      window.setTimeout(() => {
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'что просрочено' } }] })
        this.onend?.()
      }, 0)
    }
    stop() {}
    abort() {}
  }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  vi.stubGlobal('webkitSpeechRecognition', Speech)
  try {
    const { user, box } = await open()
    await user.click(box.getByRole('button', { name: 'Сказать голосом' }))
    await waitFor(() => expect(box.getByRole('status')).toHaveTextContent('Просрочено: 1.'))
    await waitFor(() => expect(synth.said).toHaveLength(1))
    // Зазвучал — микрофон сменился кнопкой остановки
    const hush = await box.findByRole('button', { name: 'Остановить ответ' })
    expect(box.queryByRole('button', { name: 'Сказать голосом' })).toBeNull()
    await user.click(hush)
    expect(synth.cancelled).toBe(1)
    // Тишина — и микрофон сам не включается: снова кнопка «Сказать голосом»
    expect(await box.findByRole('button', { name: 'Сказать голосом' })).toBeInTheDocument()
    expect(box.queryByRole('button', { name: 'Остановить ответ' })).toBeNull()
    expect(box.getByRole('status')).toHaveTextContent('Просрочено: 1.')
  } finally {
    vi.unstubAllGlobals()
  }
})
