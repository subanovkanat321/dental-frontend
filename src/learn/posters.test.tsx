import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { PART_KEY } from './callouts'
import LessonDialog from './LessonDialog'
import PosterView from './PosterView'
import { POSTERS, posterForTopic, type Mark } from './posters'
import { SHOTS } from './shots.gen'
import { TOPICS } from './catalog'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const marksOf = (p: (typeof POSTERS)[number]): { shot: keyof typeof SHOTS; marks: Mark[] }[] =>
  p.kind === 'anatomy' ? [{ shot: p.shot, marks: p.legend }] : p.panels.map((x) => ({ shot: x.shot, marks: x.marks }))

test('плакаты: кадры 3D лежат в public/content/learn, у каждой подписи есть точка на кадре; тексты ru и ky, без цен', () => {
  expect(POSTERS.map((p) => p.slug)).toEqual(['tooth', 'caries', 'gums', 'replace', 'wisdom', 'implant-steps', 'allon', 'allon-options', 'crown-steps', 'braces'])
  const dir = resolve(import.meta.dirname, '../../public/content/learn')
  for (const p of POSTERS) {
    const texts = [p.title, p.lead, p.note, ...(p.kind === 'anatomy' ? [p.alt, ...p.legend.map((r) => r.text)] : p.panels.flatMap((x) => [x.title, x.text, x.alt]))]
    for (const t of texts.filter(Boolean)) {
      expect(t!.ru.trim() && t!.ky.trim(), p.slug).toBeTruthy()
      expect(`${t!.ru} ${t!.ky}`).not.toMatch(/\d\s?сом|сомдон/i)
    }
    for (const { shot, marks } of marksOf(p)) {
      for (const f of [`${shot}-640.webp`, `${shot}-1280.webp`]) expect(existsSync(resolve(dir, f)), f).toBe(true)
      const at = SHOTS[shot].at as Record<string, unknown>
      expect(marks.length, shot).toBeGreaterThan(0)
      for (const m of marks) expect(m.at ?? at[PART_KEY[m.part] ?? m.part], `${p.slug}/${shot}: ${m.part}`).toBeDefined()
    }
  }
  // «Если зуба нет» — новые сцены 3D на том же участке челюсти, что «пустое место»
  expect(marksOf(POSTERS[3]!).map((x) => x.shot)).toEqual(['gap-3', 'fix-implant', 'fix-bridge', 'fix-denture'])
  // Плакат есть у тем, где есть что показать на картинке
  expect(TOPICS.filter((t) => posterForTopic(t.slug)).map((t) => t.slug)).toEqual(expect.arrayContaining(['caries', 'canals', 'gums', 'implant', 'extraction', 'crown', 'braces']))
  // Шаги из 3D-атласа: имплант, вся челюсть на имплантах, коронка, брекеты — без цен, со «схема типовая»
  expect(marksOf(POSTERS.find((p) => p.slug === 'allon')!).map((x) => x.shot)).toEqual(['allon-empty', 'allon-implants', 'allon-mu', 'allon-final'])
  for (const slug of ['implant-steps', 'allon', 'allon-options'] as const) expect(POSTERS.find((p) => p.slug === slug)!.note!.ru).toMatch(/типов/)
})

test('плакаты по умолчанию — только большие картинки: подписи и пояснения скрыты, «Подписи» их показывают и запоминаются', async () => {
  const onClose = vi.fn()
  const { unmount } = render(<PosterView start="tooth" onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: 'Плакат: Строение зуба' })
  expect(within(dialog).getByRole('heading', { name: 'Строение зуба' })).toBeInTheDocument()
  // Картинка — да, пояснений и легенды — нет; на частях только номера
  expect(screen.getByRole('img', { name: /Здоровый зуб в разрезе/ })).toHaveAttribute('src', '/content/learn/healthy-1280.webp')
  expect(screen.queryByText(/Самая твёрдая ткань организма/)).toBeNull()
  expect(screen.queryByText('Зуб в разрезе: из чего он состоит и на чём держится')).toBeNull()
  expect(document.querySelectorAll('.pst-callout')).toHaveLength(0)
  expect(document.querySelectorAll('.pst-dot')).toHaveLength(7)
  expect(screen.queryByText('Эмаль')).toBeNull()
  const caps = screen.getByRole('button', { name: 'Подписи' })
  expect(caps).toHaveAttribute('aria-pressed', 'false')

  // Цифра — название части рядом с номером («вот здесь»); Esc снимает, второй Esc закрывает
  fireEvent.keyDown(window, { key: '1' })
  expect(screen.getByRole('button', { name: '1. Эмаль' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Эмаль')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByText('Эмаль')).toBeNull()
  expect(onClose).not.toHaveBeenCalled()

  // Ряд картинок: только номера и короткие названия, без пояснений; цифра — одна картинка крупно, ← → по картинкам
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByRole('heading', { name: 'Кариес: от пятна до воспаления у корня' })).toBeInTheDocument()
  expect(screen.getAllByRole('img')).toHaveLength(5)
  expect(screen.getByRole('button', { name: '4. Пульпит' })).toBeInTheDocument()
  expect(screen.queryByText(/Кариес дошёл до нерва/)).toBeNull()
  expect(screen.queryByText(/Чем раньше — тем проще/)).toBeNull()
  fireEvent.keyDown(window, { key: '4' })
  expect(screen.getAllByRole('img')).toHaveLength(1)
  expect(screen.getByRole('img', { name: 'Кариес дошёл до пульпы, нерв воспалён' })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByRole('img', { name: /Нерв погиб/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Кариес: от пятна до воспаления у корня' })).toBeInTheDocument()
  // За последней картинкой — следующий плакат
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByRole('heading', { name: 'Дёсны: гингивит и пародонтит' })).toBeInTheDocument()
  expect(screen.getAllByRole('img')).toHaveLength(4)

  // «Подписи» — прежние пояснения; выбор помнит устройство
  await userEvent.click(caps)
  expect(screen.getByRole('button', { name: 'Подписи' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText(/Бледно-розовая, плотная, не кровит/)).toBeInTheDocument()
  expect(screen.getByText(/Гингивит проходит полностью/)).toBeInTheDocument()
  expect(localStorage.getItem('tish.posterCaptions')).toBe('1')
  unmount()
  render(<PosterView start="tooth" onClose={onClose} />)
  expect(screen.getByText(/Самая твёрдая ткань организма/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Подписи' }))
  expect(screen.queryByText(/Самая твёрдая ткань организма/)).toBeNull()
  expect(localStorage.getItem('tish.posterCaptions')).toBeNull()

  // KG: название и номера — на кыргызском
  await userEvent.click(screen.getByRole('button', { name: 'KG' }))
  expect(screen.getByRole('heading', { name: 'Тиштин түзүлүшү' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Жазуулар' })).toBeInTheDocument()
})

test('плакаты с «Подписями» (прежний вид): ← → и кнопки, Home/End, цифра или подпись выделяет часть, Esc снимает выделение и закрывает; язык', async () => {
  localStorage.setItem('tish.posterCaptions', '1')
  const onClose = vi.fn()
  render(<PosterView start="tooth" onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: 'Плакат: Строение зуба' })
  expect(within(dialog).getByRole('heading', { name: 'Строение зуба' })).toBeInTheDocument()
  // Строение: 7 подписей на картинке с номерами и легенда с пояснениями
  expect(screen.getByRole('button', { name: '1. Эмаль' })).toBeInTheDocument()
  expect(screen.getByText(/Самая твёрдая ткань организма/)).toBeInTheDocument()
  expect(document.querySelectorAll('.pst-callout')).toHaveLength(7)
  expect(screen.getByRole('img', { name: /Здоровый зуб в разрезе/ })).toHaveAttribute('src', '/content/learn/healthy-1280.webp')

  fireEvent.keyDown(window, { key: '3' })
  expect(screen.getByRole('button', { name: '3. Пульпа (нерв)' })).toHaveClass('on')
  expect(screen.getByRole('button', { name: /Пульпа \(нерв\) Мягкая ткань/ })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: '6. Десна' }))
  expect(screen.getByRole('button', { name: '6. Десна' })).toHaveClass('on')
  expect(screen.getByRole('button', { name: '3. Пульпа (нерв)' })).not.toHaveClass('on')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  expect(document.querySelector('.pst-callout.on')).toBeNull()

  expect(screen.getByRole('button', { name: 'Предыдущий плакат' })).toBeDisabled()
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByRole('heading', { name: 'Кариес: от пятна до воспаления у корня' })).toBeInTheDocument()
  expect(document.querySelectorAll('.pst-panel')).toHaveLength(5)
  expect(screen.getByText('Пульпит', { selector: '.pst-cap-title' })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: '4' })
  expect(document.querySelector('.pst-panel.on')).toHaveTextContent('Пульпит')
  expect(document.querySelectorAll('.pst-panel.dim')).toHaveLength(4)

  await userEvent.click(screen.getByRole('button', { name: 'Следующий плакат' }))
  expect(screen.getByRole('heading', { name: 'Дёсны: гингивит и пародонтит' })).toBeInTheDocument()
  expect(document.querySelector('.pst-panel.on')).toBeNull()
  fireEvent.keyDown(window, { key: 'End' })
  expect(screen.getByRole('heading', { name: 'Брекеты и элайнеры' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Следующий плакат' })).toBeDisabled()
  for (const title of ['Как ставят коронку', 'Все зубы на имплантах: другие варианты', 'Все зубы на имплантах: All-on-4', 'Как ставят имплант', 'Зуб мудрости: когда он мешает']) {
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
  }
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  expect(screen.getByRole('heading', { name: 'Если зуба нет: чем заменить' })).toBeInTheDocument()
  expect(screen.getByText('Съёмный протез')).toBeInTheDocument()
  expect(screen.getByText('Кламмер (крючок)')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'KG' }))
  expect(screen.getByRole('heading', { name: 'Тиш жок болсо: эмне менен алмаштыруу' })).toBeInTheDocument()
  expect(screen.getByText('Кламмер (илмек)')).toBeInTheDocument()
  expect(screen.getByText('Бул жалпы маалымат. Сиздин дарылоо планыңыз — дарыгериңизде.')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Home' })
  expect(screen.getByRole('heading', { name: 'Тиштин түзүлүшү' })).toBeInTheDocument()

  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalled()
})

test('из презентации — «Плакат» в шапке: плакат по теме поверх слайдов, клавиши листают плакат; закрыли — тот же слайд', async () => {
  const onClose = vi.fn()
  render(<QueryClientProvider client={new QueryClient()}><LessonDialog topic="gums" onClose={onClose} /></QueryClientProvider>)
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByText('2 / 5')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Плакат' }))
  expect(await screen.findByRole('dialog', { name: 'Плакат: Дёсны: гингивит и пародонтит' })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(screen.getByRole('dialog', { name: 'Плакат: Если зуба нет: чем заменить' })).toBeInTheDocument()
  expect(screen.getByText('2 / 5')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: /^Плакат/ })).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByText('2 / 5')).toBeInTheDocument()
})

test('раздел «Для пациента»: «Плакаты» обложками — открыть во весь экран и закрыть', async () => {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', () => HttpResponse.json([appointment(34, 1, '12:00', 'Тест')])),
  )
  renderApp()
  const nav = await screen.findByRole('navigation', { name: 'Разделы' })
  await userEvent.click(within(nav).getByRole('button', { name: 'Для пациента' }))
  expect(await screen.findByRole('heading', { name: 'Плакаты' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /Строение зуба/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Плакат: Строение зуба' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }))
  expect(screen.queryByRole('dialog', { name: /^Плакат/ })).toBeNull()
})
