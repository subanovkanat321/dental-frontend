import { act, render, screen, waitFor } from '@testing-library/react'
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
      setXray: fn(), replay: fn(), resetView: fn(), setCameraPose: fn(), setCustom: fn(), setRunning: fn(), dispose: fn(),
    } as unknown as AtlasEngine
    return engine.api
  },
}))

import Atlas3dShowcase from './Atlas3dShowcase'

let seen: ((e: { isIntersecting: boolean }[]) => void) | null = null
beforeEach(() => {
  gl.on = true
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (e: { isIntersecting: boolean }[]) => void) { seen = cb }
    observe() { /* вызывает тест */ }
    disconnect() { /* нечего */ }
  })
})
afterEach(() => { vi.unstubAllGlobals(); seen = null })

test('3D грузится, когда блок на экране: зуб в разрезе, вращение само; сцена по кнопке; ушёл с экрана — пауза', async () => {
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  expect(engine.api).toBeNull()
  act(() => seen!([{ isIntersecting: true }]))
  await screen.findByRole('img', { name: '3D-модель: Зуб в разрезе' })
  expect(engine.opts).toEqual({ showcase: true, transparent: true })
  expect(engine.api!.setAnatomy).toHaveBeenCalledWith(true)
  await waitFor(() => expect(engine.api!.setMode).toHaveBeenCalledWith('healthy'))
  expect(engine.api!.setAnchors).toHaveBeenCalled()
  expect(screen.getByText(/пациент видит, что у него внутри зуба/)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Импланты на всю челюсть' }))
  expect(engine.api!.setArch).toHaveBeenCalledWith('all4-lower')
  expect(engine.api!.setView).toHaveBeenLastCalledWith('arch')
  expect(screen.getByRole('button', { name: 'Импланты на всю челюсть' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText(/1\. Зубов нет/)).toBeInTheDocument()

  act(() => seen!([{ isIntersecting: false }]))
  expect(engine.api!.setRunning).toHaveBeenCalledWith(false)
})

test('нет WebGL — скриншоты вместо 3D, движок не грузится', () => {
  gl.on = false
  engine.api = null
  render(<Atlas3dShowcase fallback={<p>скриншоты</p>} />)
  expect(screen.getByText('скриншоты')).toBeInTheDocument()
  expect(engine.api).toBeNull()
})
