import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { fixNow } from '../test/now'
import { Festive } from './Festive'
import { FLAKES, setFestiveHidden } from './season'

const SEASON = '2026-12-25T10:00:00+06:00'

/** matchMedia: какие запросы «совпадают» — телефон, prefers-reduced-motion. */
function media(on: string[] = []) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: on.some((q) => query.includes(q)), media: query, addEventListener: () => {}, removeEventListener: () => {},
  }))
}

// Фальшивый 2D-контекст: в jsdom canvas не рисует
const ctx = { setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillStyle: '' }

beforeEach(() => {
  media()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

test('в сезон — гирлянда и снег; вне сезона и у выключившей клиники — ничего', () => {
  fixNow(SEASON)
  const { container, rerender } = render(<Festive clinicOff={false} />)
  expect(screen.getByTestId('festive')).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelector('.festive-garland')).not.toBeNull()
  expect(container.querySelector('canvas')).toHaveAttribute('data-flakes', String(FLAKES.desktop))
  rerender(<Festive clinicOff />)
  expect(screen.queryByTestId('festive')).toBeNull()
  fixNow('2026-12-19T12:00:00+06:00')
  rerender(<Festive />)
  expect(screen.queryByTestId('festive')).toBeNull()
})

test('на телефоне снежинок меньше; prefers-reduced-motion — без снега, гирлянда остаётся', () => {
  fixNow(SEASON)
  media(['max-width'])
  const { container, unmount } = render(<Festive />)
  expect(container.querySelector('canvas')).toHaveAttribute('data-flakes', String(FLAKES.phone))
  unmount()
  media(['prefers-reduced-motion'])
  const reduced = render(<Festive />)
  expect(reduced.container.querySelector('.festive-garland')).not.toBeNull()
  expect(reduced.container.querySelector('canvas')).toBeNull()
})

test('скрыл у себя — пропадает сразу и не возвращается после перезагрузки; вернул — снова', () => {
  fixNow(SEASON)
  render(<Festive />)
  expect(screen.getByTestId('festive')).toBeInTheDocument()
  act(() => setFestiveHidden(true))
  expect(screen.queryByTestId('festive')).toBeNull()
  expect(localStorage.getItem('dental.festiveHidden')).toBe('1')
  act(() => setFestiveHidden(false))
  expect(screen.getByTestId('festive')).toBeInTheDocument()
})

test('вкладка скрыта — снег не рисует ни одного кадра', () => {
  fixNow(SEASON)
  const raf = vi.fn(() => 7)
  const cancel = vi.fn()
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const hidden = vi.spyOn(document, 'hidden', 'get')
  hidden.mockReturnValue(false)
  const { unmount } = render(<Festive />)
  expect(raf).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(cancel).toHaveBeenCalledWith(7)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(raf).toHaveBeenCalledTimes(2)
  unmount()
})
