import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CANAL_STORIES } from './canal3d'
import { CanalStoryView } from './CanalStoryView'
import { rootLines } from '../atlas/engine/rootLines'

const show = vi.fn(), dispose = vi.fn()
vi.mock('./scene/canalScene', async (real) => ({ ...await real<object>(), createCanalView: vi.fn(async () => ({ show, dispose })) }))

afterEach(() => { vi.unstubAllGlobals(); show.mockClear(); dispose.mockClear() })

it('шаги рассказа листаются кнопкой, движения по зубу не листают слайды', async () => {
  vi.stubGlobal('WebGLRenderingContext', class {})
  const swipe = vi.fn()
  const { unmount } = render(<div onPointerDown={swipe}><CanalStoryView story="file" lang="ru" still={<i>рисунок</i>} /></div>)
  await waitFor(() => expect(show).toHaveBeenCalled())
  expect(screen.queryByText('рисунок')).toBeNull()
  fireEvent.pointerDown(screen.getByRole('img'))
  expect(swipe).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
  expect(screen.getByText('Кончик отломился и остался в канале.')).toBeInTheDocument()
  expect(show).toHaveBeenLastCalledWith({ open: true, tip: true }, 'tip')
  fireEvent.click(screen.getByRole('button', { name: 'Дальше' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сначала' }))
  expect(screen.getByRole('button', { name: 'Назад' })).toBeDisabled()
  unmount()
  expect(dispose).toHaveBeenCalled()
})

it('нет 3D на устройстве — обычный рисунок', () => {
  vi.stubGlobal('WebGLRenderingContext', undefined)
  render(<CanalStoryView story="old" lang="ky" still={<i>рисунок</i>} />)
  expect(screen.getByText('рисунок')).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})

it('у каждого шага есть русский и кыргызский текст', () => {
  for (const steps of Object.values(CANAL_STORIES)) for (const s of steps) for (const t of [s.text, s.label]) {
    expect(t.ru.trim()).not.toBe('')
    expect(t.ky.trim()).not.toBe('')
  }
})

it('каналы идут по середине двух корней, выше развилки не ищем', () => {
  const pos: number[] = []
  // Два «корня» — столбики вокруг x = ±0,3; выше −0,5 они срослись
  for (let y = -1; y <= 0; y += 0.02) for (let a = 0; a < 24; a++) for (const s of y < -0.5 ? [-0.3, 0.3] : [-0.3, 0, 0.3]) pos.push(s + Math.cos(a) * 0.15, y, Math.sin(a) * 0.15)
  const [front, back] = rootLines(pos, 1)
  expect(front.length).toBeGreaterThan(3)
  for (const p of front) expect(p.x).toBeCloseTo(0.3, 1)
  for (const p of back) expect(p.x).toBeCloseTo(-0.3, 1)
  expect(front[0]!.y).toBeLessThan(-0.45)
})
