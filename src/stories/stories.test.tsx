import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { me } from '../test/fixtures'
import { howtoSets } from './howto'
import { STORIES_SEEN_KEY } from './seen'
import { StoriesRow } from './StoriesRow'
import { StoryViewer } from './StoryViewer'
import type { StorySet } from './types'

/**
 * Истории (stories/): ряд кружков, просмотр на весь экран, «просмотрено» на устройстве, наборы «Как сделать» по ролям.
 * Тексты — Tish, данных пациентов нет.
 */

const run = vi.fn()
const SETS: StorySet[] = [
  { id: 'news', title: 'Что нового', icon: '📢', version: 'n2', slides: [
    { key: 'a', title: 'Новость один', meta: '10 дек' },
    { key: 'b', title: 'Новость два', text: 'Коротко', action: { label: 'Открыть', run } },
  ] },
  { id: 'howto-x', title: 'Склад', icon: '📦', slides: [{ key: 'c', title: 'Остатки' }] },
]

afterEach(() => {
  localStorage.clear()
  run.mockReset()
})

test('ряд: цветное кольцо у нового; просмотр — полоски, дальше/назад, следующий набор, «Открыть»; потом кольцо серое', async () => {
  render(<StoriesRow sets={SETS} />)
  const news = screen.getByRole('button', { name: 'Что нового · новое' })
  await userEvent.click(news)
  const dialog = screen.getByRole('dialog', { name: 'Что нового' })
  expect(dialog).toHaveTextContent('Новость один')
  expect(dialog).toHaveTextContent('1 из 2')
  expect(dialog.querySelectorAll('.story-bar')).toHaveLength(2)

  await userEvent.click(screen.getByRole('button', { name: 'Следующая история' }))
  expect(dialog).toHaveTextContent('Новость два')
  // Последний слайд набора — набор просмотрен (только id и версия)
  expect(JSON.parse(localStorage.getItem(STORIES_SEEN_KEY)!)).toEqual({ news: 'n2' })
  await userEvent.click(screen.getByRole('button', { name: 'Предыдущая история' }))
  expect(dialog).toHaveTextContent('Новость один')
  await userEvent.keyboard('{ArrowRight}{ArrowRight}')
  // После последнего слайда — следующий набор
  expect(screen.getByRole('dialog', { name: 'Склад' })).toHaveTextContent('Остатки')
  await userEvent.keyboard('{ArrowLeft}')
  expect(screen.getByRole('dialog', { name: 'Что нового' })).toHaveTextContent('Новость один')
  await userEvent.keyboard('{ArrowRight}')
  await userEvent.click(screen.getByRole('button', { name: 'Открыть' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(run).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Что нового' })).toBeInTheDocument()
  // «Склад» показан до последнего (единственного) слайда — тоже просмотрен
  expect(screen.getByRole('button', { name: 'Склад' })).toBeInTheDocument()
})

test('новая версия набора — кольцо снова цветное; пустые наборы не показываются', () => {
  localStorage.setItem(STORIES_SEEN_KEY, JSON.stringify({ news: 'n1' }))
  render(<StoriesRow sets={[...SETS, { id: 'empty', title: 'Пусто', icon: '·', slides: [] }]} />)
  expect(screen.getByRole('button', { name: 'Что нового · новое' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Пусто/ })).not.toBeInTheDocument()
})

test('закрыть: ✕, Esc, свайп вниз; после последнего слайда последнего набора — само', async () => {
  const onClose = vi.fn()
  const { unmount } = render(<StoryViewer sets={SETS} start={1} onClose={onClose} autoMs={0} />)
  await userEvent.click(screen.getByRole('button', { name: 'Закрыть истории' }))
  await userEvent.keyboard('{Escape}')
  const dialog = screen.getByRole('dialog')
  fireEvent.touchStart(dialog, { touches: [{ clientX: 100, clientY: 100 }] })
  fireEvent.touchMove(dialog, { touches: [{ clientX: 104, clientY: 220 }] })
  fireEvent.touchEnd(dialog)
  expect(onClose).toHaveBeenCalledTimes(3)
  await userEvent.click(screen.getByRole('button', { name: 'Следующая история' }))
  await act(() => Promise.resolve())
  expect(onClose).toHaveBeenCalledTimes(4)
  unmount()
})

test('автолистание: слайд сменяется сам через заданное время', () => {
  vi.useFakeTimers()
  try {
    render(<StoryViewer sets={SETS} start={0} onClose={() => {}} autoMs={5000} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('Новость один')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByRole('dialog')).toHaveTextContent('Новость два')
  } finally {
    vi.useRealTimers()
  }
})

test('«Как сделать»: ассистенту — без кассы, руководителю — касса, план и склад; у каждого слайда снимок руководства', () => {
  const admin = howtoSets(me).map((s) => s.id)
  expect(admin).toEqual(expect.arrayContaining(['howto-zapis', 'howto-napominaniya', 'howto-kassa', 'howto-plan', 'howto-sklad']))
  const assistant = howtoSets({ ...me, admin: false, reception: false, doctorId: undefined, assistantOf: [1] }).map((s) => s.id)
  expect(assistant).not.toContain('howto-kassa')
  expect(assistant).toContain('howto-plan')
  const reception = howtoSets({ ...me, admin: false, reception: true, doctorId: undefined }).map((s) => s.id)
  expect(reception).not.toContain('howto-plan')
  for (const s of howtoSets(me)) for (const slide of s.slides) expect(slide.image).toMatch(/guide\/[a-z-]+\.webp$/)
})
