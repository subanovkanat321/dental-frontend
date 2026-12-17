import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { TIPS } from '../tips/catalog'
import { Carousel, SLIDE_MS } from './NewsCarousel'
import { firstLine, promoSlides, seededRandom, splitEmoji, type PromoSlide } from './promoSlides'

/**
 * Карусель «Новости и советы» (2026-12-12): порядок слайдов, автолистание и паузы, «уменьшение движения», нажатие —
 * туда, куда ведёт слайд, «Не показывать советы». Новости и советы — тексты Tish; данных пациентов нет.
 */

type News = Schemas['TishNewsControllerItem']

const NEWS: News[] = [
  { id: 'g-2', sentAt: '2026-12-10T04:00:00Z', title: '📲 QR на оплату', text: 'В карточке приёма — «QR на оплату». Пациент платит с телефона.' },
  { id: '2026-12-09-sklad', sentAt: '2026-12-09T04:00:00Z', title: '🛍 Склад: материалы и товары', text: 'Две вкладки.' },
]

const SLIDES: PromoSlide[] = ['Первый', 'Второй', 'Третий'].map((t, k) => ({ key: `tip:${k}`, kind: 'tip', label: 'Совет', title: t, art: '💡', cta: 'Показать' }))

function phone(reduced = false) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 760px') || (reduced && query.includes('prefers-reduced-motion')),
    addEventListener() {}, removeEventListener() {},
  }))
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

const shown = () => screen.getByRole('group').getAttribute('aria-label')
const live = () => screen.getByRole('group').parentElement!.getAttribute('aria-live')

test('случайный порядок на заход: непрочитанные новости первыми, остальное перемешано; одно зерно — один порядок', () => {
  const tips = TIPS.slice(0, 8)
  const args = { news: NEWS, isRead: (n: { id?: string }) => n.id === 'g-2', tips, stories: [] }
  const order = (seed: number) => promoSlides({ ...args, random: seededRandom(seed) }).map((s) => s.key)
  const keys = order(1)
  expect(keys[0]).toBe('news:2026-12-09-sklad')
  expect(keys.at(-1)).toBe('news:g-2')
  // Все слайды на месте, ничего не потерялось и не задвоилось
  expect([...keys].sort()).toEqual(promoSlides(args).map((s) => s.key).sort())
  expect(order(1)).toEqual(keys)
  // Разные заходы — разные первые советы (хотя бы у одного из десяти зёрен)
  const firsts = new Set(Array.from({ length: 10 }, (_, k) => order(k + 2)[1]))
  expect(firsts.size).toBeGreaterThan(1)
})

test('порядок: непрочитанные новости → советы → «как сделать» → прочитанные новости; эмодзи — на картинку', () => {
  const story = { id: 'howto-x', title: 'Склад', icon: '📦', slides: [{ key: 'a', title: 'Остатки' }, { key: 'b', title: 'Поставка' }] }
  const slides = promoSlides({ news: [...NEWS, { id: 'x', title: '' }], isRead: (n) => n.id === 'g-2', tips: TIPS.slice(0, 2), stories: [story, { ...story, id: 'empty', slides: [] }] })
  expect(slides.map((s) => s.key)).toEqual(['news:2026-12-09-sklad', `tip:${TIPS[0]!.id}`, `tip:${TIPS[1]!.id}`, 'story:howto-x', 'news:g-2'])
  expect(slides[0]).toMatchObject({ label: 'Новость', title: 'Склад: материалы и товары', art: '🛍', fresh: true, accent: 'Две вкладки.' })
  expect(slides[3]).toMatchObject({ label: 'Как сделать', title: 'Склад', art: '📦', accent: 'Остатки · ещё 1 шаг' })
  expect(slides[4]).toMatchObject({ fresh: false, accent: 'В карточке приёма — «QR на оплату».' })
  expect(splitEmoji('🎤 Надиктуйте приём', '💡')).toEqual({ art: '🎤', text: 'Надиктуйте приём' })
  expect(splitEmoji('Перенос перетаскиванием', '💡')).toEqual({ art: '💡', text: 'Перенос перетаскиванием' })
  expect(firstLine('\nПервая строка\nвторая')).toBe('Первая строка')
})

test(`сама листает каждые ${SLIDE_MS / 1000} с по кругу; пока листает — живой области нет`, () => {
  vi.useFakeTimers()
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  const region = screen.getByRole('region', { name: 'Новости и советы' })
  expect(region).toHaveAttribute('aria-roledescription', 'карусель')
  expect(shown()).toBe('1 из 3')
  expect(live()).toBe('off')
  act(() => { vi.advanceTimersByTime(SLIDE_MS - 100) })
  expect(shown()).toBe('1 из 3')
  act(() => { vi.advanceTimersByTime(100) })
  expect(shown()).toBe('2 из 3')
  act(() => { vi.advanceTimersByTime(SLIDE_MS) })
  act(() => { vi.advanceTimersByTime(SLIDE_MS) })
  expect(shown()).toBe('1 из 3')
})

test('пауза: мышь над каруселью, палец на экране, скрытая вкладка; кнопка «Остановить листание» — совсем', () => {
  vi.useFakeTimers()
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  const region = screen.getByRole('region', { name: 'Новости и советы' })

  fireEvent.mouseEnter(region)
  act(() => { vi.advanceTimersByTime(SLIDE_MS * 3) })
  expect(shown()).toBe('1 из 3')
  expect(live()).toBe('polite')
  fireEvent.mouseLeave(region)
  act(() => { vi.advanceTimersByTime(SLIDE_MS) })
  expect(shown()).toBe('2 из 3')

  fireEvent.touchStart(region, { touches: [{ clientX: 200, clientY: 50 }] })
  act(() => { vi.advanceTimersByTime(SLIDE_MS * 3) })
  expect(shown()).toBe('2 из 3')
  // Свайп влево — следующий слайд
  fireEvent.touchEnd(region, { changedTouches: [{ clientX: 120, clientY: 52 }] })
  expect(shown()).toBe('3 из 3')

  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  act(() => { vi.advanceTimersByTime(SLIDE_MS * 3) })
  expect(shown()).toBe('3 из 3')
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })

  const pause = screen.getByRole('button', { name: 'Остановить листание' })
  fireEvent.click(pause)
  fireEvent.blur(pause)
  act(() => { vi.advanceTimersByTime(SLIDE_MS * 3) })
  expect(shown()).toBe('3 из 3')
  expect(screen.getByRole('button', { name: 'Листать самим' })).toHaveAttribute('aria-pressed', 'true')
})

test('фокус внутри — пауза; ←/→ и точки листают', () => {
  vi.useFakeTimers()
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  const slide = screen.getByRole('button', { name: /^Совет.*Первый/ })
  fireEvent.focus(slide)
  act(() => { vi.advanceTimersByTime(SLIDE_MS * 2) })
  expect(shown()).toBe('1 из 3')
  fireEvent.keyDown(slide, { key: 'ArrowLeft' })
  expect(shown()).toBe('3 из 3')
  fireEvent.click(screen.getByRole('button', { name: 'Слайд 2: Второй' }))
  expect(shown()).toBe('2 из 3')
  expect(screen.getByRole('button', { name: 'Слайд 2: Второй' })).toHaveAttribute('aria-current', 'true')
})

test('«уменьшение движения» (часто включено на iPhone) — листает сама, без анимации сдвига; пауза есть', () => {
  phone(true)
  vi.useFakeTimers()
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  expect(document.querySelector('.promo-main .promo-slide')).not.toHaveClass('moving')
  act(() => { vi.advanceTimersByTime(SLIDE_MS) })
  expect(shown()).toBe('2 из 3')
  expect(screen.getByRole('button', { name: 'Остановить листание' })).toBeInTheDocument()
})

test('касание на iPhone: эмулированные mouseenter и фокус после него не ставят паузу навсегда', () => {
  vi.useFakeTimers()
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  const region = screen.getByRole('region', { name: 'Новости и советы' })
  const slide = screen.getByRole('button', { name: /^Совет.*Первый/ })
  fireEvent.touchStart(region, { touches: [{ clientX: 200, clientY: 50 }] })
  fireEvent.touchEnd(region, { changedTouches: [{ clientX: 200, clientY: 50 }] })
  fireEvent.mouseEnter(region)
  fireEvent.focus(slide)
  act(() => { vi.advanceTimersByTime(SLIDE_MS) })
  expect(shown()).toBe('2 из 3')
})

test('разные цвета подряд; край следующего слайда виден справа, нажатие на него — дальше', () => {
  render(<Carousel slides={SLIDES} label="Новости и советы" onOpen={() => {}} />)
  const peek = document.querySelector('.promo-peek')!
  expect(document.querySelector('.promo-main .promo-slide')).toHaveClass('tone-0')
  expect(peek).toHaveClass('tone-1')
  expect(peek).toHaveAttribute('aria-hidden', 'true')
  expect(peek).toHaveTextContent('Второй')
  fireEvent.click(peek)
  expect(shown()).toBe('2 из 3')
  expect(document.querySelector('.promo-main .promo-slide')).toHaveClass('tone-1')
})

test('много слайдов — счёт «3 / 20» вместо точек', () => {
  const many = Array.from({ length: 20 }, (_, k) => ({ ...SLIDES[0]!, key: `tip:${k}`, title: `Совет ${k}` }))
  render(<Carousel slides={many} label="Новости и советы" onOpen={() => {}} />)
  expect(screen.queryByRole('button', { name: /^Слайд 1/ })).not.toBeInTheDocument()
  expect(document.querySelector('.promo-count')).toHaveTextContent('1 / 20')
})

function app(tips: Partial<Schemas['StaffTipsTipsView']> = {}) {
  phone()
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/tish-news', () => HttpResponse.json({ news: NEWS } satisfies Schemas['TishNewsControllerView'])),
    http.get('*/api/me/tips', () => HttpResponse.json({ ready: false, shownToday: true, seen: [], off: true,
      used: [], hidden: false, ...tips } satisfies Schemas['StaffTipsTipsView'])),
  )
  window.location.hash = '/more'
  renderApp()
}

async function carousel() {
  return screen.findByRole('region', { name: 'Новости и советы' })
}

test('нажатие на новость — открывает её; прочитанная уходит в конец', async () => {
  app()
  const box = await carousel()
  const first = await within(box).findByRole('button', { name: /QR на оплату/ })
  expect(first).toHaveTextContent('Новость · новое')
  await userEvent.click(first)
  const dialog = screen.getByRole('dialog', { name: 'Новости Tish' })
  expect(dialog).toHaveTextContent('Пациент платит с телефона')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Закрыть истории' }))
  // Открыли — прочитана: первой теперь вторая новость, а «QR» — последним слайдом
  await waitForSlow(() => expect(box.querySelector('.promo-title')?.textContent).toBe('Склад: материалы и товары'))
  await userEvent.click(within(box).getByRole('button', { name: 'Предыдущий слайд' }))
  expect(box.querySelector('.promo-title')?.textContent).toBe('QR на оплату')
  expect(box.querySelector('.promo-main .promo-new')).toBeNull()
  // В хранилище — только id новости (данных пациентов там нет)
  expect(localStorage.getItem('tish.storiesSeen')).toBe('{"news-g-2":"1"}')
})

test('нажатие на совет — туда, куда он ведёт; окно «Совет дня» выключено (по умолчанию) — советы в карусели есть', async () => {
  // Порядок советов случайный на заход: зерно фиксируем, чтобы тест не зависел от удачи (и не листал долго)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
  app({ off: true, hidden: false })
  const box = await carousel()
  random.mockRestore()
  await within(box).findByRole('button', { name: /QR на оплату/ })
  await waitForSlow(() => expect(Number(/из (\d+)/.exec(within(box).getByRole('group').getAttribute('aria-label')!)![1])).toBeGreaterThan(12))
  // Порядок советов случайный на заход: листаем до первого совета и узнаём его по заголовку
  while (!within(box).queryByRole('button', { name: /^Совет/ })) await userEvent.click(within(box).getByRole('button', { name: 'Следующий слайд' }))
  const tip = within(box).getByRole('button', { name: /^Совет/ })
  const first = TIPS.find((t) => t.show(me, { phone: true, telegram: false }) && tip.textContent!.includes(t.title.replace(/^\p{Extended_Pictographic}️?\s*/u, '')))!
  expect(first).toBeDefined()
  await userEvent.click(tip)
  const a = first.action
  expect(window.location.hash).toBe('show' in a ? `#/${a.show}` : 'guide' in a ? `#/help/guide/${a.guide}` : window.location.hash)
}, 20_000)

test('«Не показывать советы» — в карусели советов нет, остаются новости и «как сделать»', async () => {
  app({ off: true, hidden: true })
  const box = await carousel()
  await within(box).findByRole('button', { name: /QR на оплату/ })
  const n = Number(/из (\d+)/.exec(within(box).getByRole('group').getAttribute('aria-label')!)![1])
  const labels: string[] = []
  for (let k = 0; k < n; k++) {
    labels.push(box.querySelector('.promo-label')!.textContent!)
    await userEvent.click(within(box).getByRole('button', { name: 'Следующий слайд' }))
  }
  expect(labels.some((l) => l.startsWith('Совет'))).toBe(false)
  expect(labels.filter((l) => l.startsWith('Новость'))).toHaveLength(2)
  expect(labels).toContain('Как сделать')
})
