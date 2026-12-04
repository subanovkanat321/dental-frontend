import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { server } from '../test/server'
import { pickSlot } from '../test/wizard'
import { EmbedBooking } from './EmbedBooking'
import { accentStyle } from './embedParams'
import { isWidgetInit, startEmbedBridge } from './embedBridge'
import type { WebBooked, WebBookingInfo } from './web'

/** Клиника и пациент — вымышленные. */
const INFO: WebBookingInfo = {
  clinicName: 'Улыбка', legalName: 'ИП Садыкова', address: 'Бишкек, Шевченко 6', phones: ['996555000111'], available: true, daysAhead: 30,
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова' }, { id: 2, fullName: 'Бакыт Маматов' }],
  services: [{ id: 5, name: 'Осмотр и консультация', durationMinutes: 30, priceSom: 500 }, { id: 6, name: 'Чистка', durationMinutes: 60 }],
  telegramUrl: 'https://t.me/tish_bot?start=c_abc123',
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  document.body.innerHTML = ''
})

test('страница записи для чужого сайта: только мастер записи — без шапки и блоков сайта; врач и услуга из адреса, метка widget в заявке', async () => {
  window.history.replaceState(null, '', '/c/abc123/embed?from=widget&doctor=2&service=5&color=C24E35')
  let sent: Record<string, unknown> = {}
  server.use(
    http.get('*/web/booking', () => HttpResponse.json(INFO)),
    http.get('*/web/booking/slots', ({ request }) => {
      const date = new URL(request.url).searchParams.get('date')!
      return HttpResponse.json({ workingDay: true, starts: [`${date}T04:00:00Z`], taken: [], breaks: [] } satisfies Schemas['BookingViewsSlots'])
    }),
    http.get('*/web/booking/free-days', () => HttpResponse.json([addDays(todayIn(), 1)])),
    http.post('*/web/booking', async ({ request }) => {
      sent = await request.json() as Record<string, unknown>
      return HttpResponse.json({ startAt: sent.startAt as string, endAt: sent.startAt as string, doctorName: 'Бакыт Маматов',
        serviceName: 'Осмотр и консультация', phones: ['996555000111'] } satisfies WebBooked, { status: 201 })
    }),
  )
  const user = userEvent.setup()
  const { container } = render(<EmbedBooking />)
  // Врач и услуга уже выбраны — сразу день и время
  await pickSlot(user, addDays(todayIn(), 1), '10:00')
  // Без шапки, «Назад», меню и подвала сайта клиники; цвет кнопки виджета — цвет записи
  expect(container.querySelector('header, .cs-header, .cs-nav, .cs-bg, .site-top, .clinic-site')).toBeNull()
  expect(screen.queryByRole('button', { name: /К странице клиники/ })).toBeNull()
  expect(container.querySelector('.embed-page')).toHaveStyle({ '--accent': '#C24E35' })
  expect(screen.getByRole('link', { name: 'Открыть в новой вкладке' })).toHaveAttribute('href', '/c/abc123?from=widget#book')

  await user.type(screen.getByRole('textbox', { name: 'Имя пациента' }), 'Айгуль Тестова')
  await user.type(screen.getByRole('textbox', { name: 'Телефон' }), '700112233')
  await user.click(screen.getByRole('checkbox', { name: /ИП Садыкова/ }))
  await user.click(screen.getByRole('button', { name: 'Записаться' }))
  await screen.findByRole('region', { name: 'Заявка отправлена' })
  expect(sent).toMatchObject({ doctorId: 2, serviceTypeId: 5, from: 'widget', consent: true })
})

test('цвет из адреса: только #RRGGBB, на светлом — тёмный текст', () => {
  expect(accentStyle('?color=javascript:alert(1)')).toBeNull()
  expect(accentStyle('?color=FFD54F')).toMatchObject({ '--accent': '#FFD54F', '--accent-text': '#0F2A30' })
  expect(accentStyle('?color=0E8A80')).toMatchObject({ '--accent-text': '#FFFFFF' })
})

/** Окно с родителем — для моста фрейма: postMessage родителя записываем. */
function framedWindow() {
  const parent = { postMessage: vi.fn() } as unknown as Window & { postMessage: ReturnType<typeof vi.fn> }
  const target = new EventTarget()
  const win = Object.assign(target, { parent, document }) as unknown as Window
  return { win, parent }
}

test('postMessage: «init» принимаем только от родителя, с адреса сайта; отвечаем только этому адресу', () => {
  const { win, parent } = framedWindow()
  const ok = { data: { source: 'tish-widget', type: 'init' }, origin: 'https://ulybka.kg', source: parent }
  expect(isWidgetInit(ok, parent)).toBe(true)
  expect(isWidgetInit({ ...ok, source: window }, parent)).toBe(false)
  expect(isWidgetInit({ ...ok, origin: 'null' }, parent)).toBe(false)
  expect(isWidgetInit({ ...ok, data: { source: 'other', type: 'init' } }, parent)).toBe(false)
  expect(isWidgetInit(ok, null)).toBe(false)

  const bridge = startEmbedBridge(win)
  // «hello» — без данных: виджет ответит на него «init», если «init» на событие load пропал
  expect(parent.postMessage).toHaveBeenCalledWith({ source: 'tish-embed', type: 'hello' }, '*')
  parent.postMessage.mockClear()
  // До рукопожатия — молчим: адрес сайта ещё не известен
  bridge.post({ type: 'booked' })
  expect(parent.postMessage).not.toHaveBeenCalled()
  // Чужое окно с «init» — не в счёт
  win.dispatchEvent(Object.assign(new Event('message'), { data: ok.data, origin: 'https://evil.example', source: window }))
  expect(parent.postMessage).not.toHaveBeenCalled()
  win.dispatchEvent(Object.assign(new Event('message'), ok))
  expect(parent.postMessage).toHaveBeenCalledWith({ source: 'tish-embed', type: 'ready' }, 'https://ulybka.kg')
  // Второй «init» с другого адреса адресата не меняет
  win.dispatchEvent(Object.assign(new Event('message'), { ...ok, origin: 'https://evil.example' }))
  bridge.post({ type: 'booked' })
  expect(parent.postMessage).toHaveBeenLastCalledWith({ source: 'tish-embed', type: 'booked' }, 'https://ulybka.kg')
  expect(parent.postMessage.mock.calls.every(([, origin]) => origin === 'https://ulybka.kg')).toBe(true)
  bridge.stop()
})

/** public/widget.js — как на сайте клиники: тег script с data-атрибутами, затем код файла. */
function loadWidget(attrs: Record<string, string>) {
  delete (window as { TishBooking?: unknown }).TishBooking
  const tag = document.createElement('script')
  tag.setAttribute('src', 'https://tish.kg/widget.js')
  for (const [k, v] of Object.entries(attrs)) tag.setAttribute(k, v)
  document.body.appendChild(tag)
  new Function(readFileSync(resolve(import.meta.dirname, '../../public/widget.js'), 'utf8'))()
  const host = document.querySelector('[data-tish-widget]')!
  return host.shadowRoot!
}

test('widget.js: кнопка цвета клиники открывает окно с фреймом записи; закрыть может только наш фрейм', async () => {
  const user = userEvent.setup()
  const root = loadWidget({ 'data-clinic': 'abc123', 'data-color': '#1A73E8', 'data-position': 'left', 'data-text': 'Запись к нам', 'data-doctor': '7' })
  const fab = within(root as unknown as HTMLElement).getByRole('button', { name: 'Запись к нам' })
  expect(root.querySelector('style')!.textContent).toContain('left:20px')
  await user.click(fab)
  const frame = root.querySelector('iframe')!
  expect(frame.getAttribute('src')).toBe('https://tish.kg/c/abc123/embed?from=widget&doctor=7&color=1A73E8')
  expect(root.querySelector('[role=dialog]')).not.toBeNull()
  // jsdom не даёт окна фрейму внутри Shadow DOM — подставим окно обычного фрейма
  const real = document.body.appendChild(document.createElement('iframe'))
  Object.defineProperty(frame, 'contentWindow', { value: real.contentWindow })

  const send = (origin: string, source: Window | null, type = 'close') =>
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'tish-embed', type }, origin, source }))
  // «hello» фрейма — виджет отвечает «init» строго на домен Tish
  const toFrame = vi.spyOn(frame.contentWindow!, 'postMessage')
  send('https://tish.kg', frame.contentWindow, 'hello')
  expect(toFrame).toHaveBeenCalledWith({ source: 'tish-widget', type: 'init' }, 'https://tish.kg')
  // Чужой адрес или чужое окно — мимо
  send('https://evil.example', frame.contentWindow)
  send('https://tish.kg', window)
  send('https://tish.kg', null)
  expect(root.querySelector('[role=dialog]')).not.toBeNull()
  // «Записались» — событие сайту, без данных пациента
  const booked = vi.fn()
  window.addEventListener('tish:booked', booked)
  send('https://tish.kg', frame.contentWindow, 'booked')
  expect((booked.mock.calls[0]![0] as CustomEvent).detail).toEqual({ clinic: 'abc123' })
  send('https://tish.kg', frame.contentWindow)
  await waitFor(() => expect(root.querySelector('[role=dialog]')).toBeNull())
})

test('widget.js: ссылка data-tish-book открывает то же окно, чужой код и мусорный цвет не проходят', async () => {
  const user = userEvent.setup()
  const root = loadWidget({ 'data-clinic': 'abc"><img>', 'data-color': 'red;background:url(x)' })
  // Неверный код клиники — плавающей кнопки нет
  expect(root.querySelector('.tw-fab')).toBeNull()
  expect(root.querySelector('style')!.textContent).toContain('#0E8A80')
  const a = document.createElement('a')
  a.href = 'https://tish.kg/c/zub777?doctor=3#book'
  a.dataset.tishBook = ''
  a.textContent = 'Записаться'
  document.body.appendChild(a)
  await user.click(a)
  expect(root.querySelector('iframe')!.getAttribute('src')).toBe('https://tish.kg/c/zub777/embed?from=widget&doctor=3&color=0E8A80')
  await user.keyboard('{Escape}')
  expect(root.querySelector('iframe')).toBeNull()
})
