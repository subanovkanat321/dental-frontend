import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import type { AtlasEngine } from '../atlas/engine/engine'

const gl = vi.hoisted(() => ({ on: true }))
vi.mock('../atlas/webgl', () => ({ hasWebGL: () => gl.on }))
const engine = vi.hoisted(() => ({ api: null as AtlasEngine | null, opts: null as unknown }))
vi.mock('../atlas/engine/engine', () => ({
  createAtlasEngine: (_c: HTMLCanvasElement, _cb: unknown, opts: unknown) => {
    engine.opts = opts
    const fn = () => vi.fn()
    engine.api = {
      setView: fn(), setMode: fn(), setCariesStage: fn(), setPart: fn(), setTooth: fn(), setWisdom: fn(), setRoots: fn(),
      setAnatomy: fn(), setBite: fn(), setClosed: fn(), setAnchors: fn(), setArch: fn(), setOrtho: fn(), stepTo: fn(),
      setXray: fn(), replay: fn(), resetView: fn(), setCameraPose: fn(), setCustom: fn(), setRunning: fn(), setAutoRotate: fn(), dispose: fn(),
    } as unknown as AtlasEngine
    return engine.api
  },
}))

import Atlas3dShowcase from './Atlas3dShowcase'

let seen: ((e: { isIntersecting: boolean }[]) => void) | null = null
const motion = vi.hoisted(() => ({ reduce: false }))
beforeEach(() => {
  gl.on = true
  motion.reduce = false
  engine.api = null
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') && motion.reduce, media: q, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (e: { isIntersecting: boolean }[]) => void) { seen = cb }
    observe() { /* вызывает тест */ }
    disconnect() { /* нечего */ }
  })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); seen = null })

test('3D грузится, когда блок на экране: первой — вся челюсть (брекеты), вращение само; сцена по кнопке; ушёл с экрана — пауза', async () => {
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  expect(engine.api).toBeNull()
  act(() => seen!([{ isIntersecting: true }]))
  await screen.findByRole('img', { name: '3D-модель: Брекеты' })
  expect(engine.opts).toEqual({ showcase: true, transparent: true })
  expect(engine.api!.setAnatomy).toHaveBeenCalledWith(true)
  await waitFor(() => expect(engine.api!.setOrtho).toHaveBeenCalledWith('braces'))
  expect(engine.api!.setView).toHaveBeenLastCalledWith('braces')
  expect(engine.api!.setAutoRotate).toHaveBeenLastCalledWith(true)
  expect(screen.getByText(/1\. Зубы стоят тесно/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Импланты на всю челюсть' }))
  expect(engine.api!.setArch).toHaveBeenCalledWith('all4-lower')
  expect(engine.api!.setView).toHaveBeenLastCalledWith('arch')
  expect(screen.getByRole('button', { name: 'Импланты на всю челюсть' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText(/1\. Зубов нет/)).toBeInTheDocument()
  // Нажал сцену — автопоказ на паузе, модель не крутится
  expect(screen.getByRole('button', { name: 'Автопоказ' })).toHaveAttribute('aria-pressed', 'false')
  expect(engine.api!.setAutoRotate).toHaveBeenLastCalledWith(false)

  await userEvent.click(screen.getByRole('button', { name: 'Зуб в разрезе' }))
  await waitFor(() => expect(engine.api!.setMode).toHaveBeenCalledWith('healthy'))
  expect(screen.getByText(/пациент видит, что у него внутри зуба/)).toBeInTheDocument()

  act(() => seen!([{ isIntersecting: false }]))
  expect(engine.api!.setRunning).toHaveBeenCalledWith(false)
})

test('порядок сцен — от всей челюсти к одному зубу', () => {
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  const chips = screen.getAllByRole('button').map((b) => b.textContent)
  expect(chips).toEqual(['❚❚', 'Брекеты', 'Импланты на всю челюсть', 'Челюсть и нерв', 'Зуб мудрости', 'Имплант', 'Каналы', 'Кариес', 'Зуб в разрезе'])
})

test('автопоказ: сцены сменяются сами, пока блок на экране; касание модели — пауза, «▶» — снова', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  act(() => seen!([{ isIntersecting: true }]))
  await waitFor(() => expect(engine.api?.setOrtho).toHaveBeenCalledWith('braces'))
  act(() => { vi.advanceTimersByTime(12_000) })
  expect(screen.getByRole('img', { name: '3D-модель: Импланты на всю челюсть' })).toBeInTheDocument()
  // Ушёл с экрана — секунды не идут
  act(() => seen!([{ isIntersecting: false }]))
  act(() => { vi.advanceTimersByTime(30_000) })
  expect(screen.getByRole('img', { name: '3D-модель: Импланты на всю челюсть' })).toBeInTheDocument()
  act(() => seen!([{ isIntersecting: true }]))

  // Взял модель — пауза: сцена стоит
  fireEvent.pointerDown(screen.getByRole('img', { name: '3D-модель: Импланты на всю челюсть' }))
  const play = screen.getByRole('button', { name: 'Автопоказ' })
  expect(play).toHaveAttribute('aria-pressed', 'false')
  act(() => { vi.advanceTimersByTime(30_000) })
  expect(screen.getByRole('img', { name: '3D-модель: Импланты на всю челюсть' })).toBeInTheDocument()

  fireEvent.click(play)
  expect(play).toHaveAttribute('aria-pressed', 'true')
  expect(engine.api!.setAutoRotate).toHaveBeenLastCalledWith(true)
  act(() => { vi.advanceTimersByTime(12_000) })
  expect(screen.getByRole('img', { name: '3D-модель: Челюсть и нерв' })).toBeInTheDocument()
})

test('«Уменьшить движение» в системе — без автопоказа и вращения, пока посетитель не включит сам', async () => {
  motion.reduce = true
  vi.useFakeTimers({ shouldAdvanceTime: true })
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  act(() => seen!([{ isIntersecting: true }]))
  await waitFor(() => expect(engine.api?.setOrtho).toHaveBeenCalledWith('braces'))
  expect(screen.getByRole('button', { name: 'Автопоказ' })).toHaveAttribute('aria-pressed', 'false')
  await waitFor(() => expect(engine.api!.setAutoRotate).toHaveBeenCalledWith(false))
  act(() => { vi.advanceTimersByTime(60_000) })
  expect(screen.getByRole('img', { name: '3D-модель: Брекеты' })).toBeInTheDocument()
})

test('only — только выбранные сцены, без кнопки автопоказа для одной', () => {
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} only={['implant']} />)
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Имплант'])
})

test('нет WebGL — скриншоты вместо 3D, движок не грузится', () => {
  gl.on = false
  engine.api = null
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  expect(screen.getByText('скриншоты')).toBeInTheDocument()
  expect(engine.api).toBeNull()
})
