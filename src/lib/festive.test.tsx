import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'

import { fixNow } from '../test/now'
import { Festive } from './Festive'
import { setFestiveHidden } from './season'

const SEASON = '2026-12-25T10:00:00+06:00'

afterEach(() => localStorage.clear())

test('в сезон — неподвижный узор, без снега; вне сезона и у выключившей клиники — ничего', () => {
  fixNow(SEASON)
  const { container, rerender } = render(<Festive clinicOff={false} />)
  expect(screen.getByTestId('festive')).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelector('.festive-pattern')).not.toBeNull()
  expect(container.querySelector('canvas')).toBeNull()
  rerender(<Festive clinicOff />)
  expect(screen.queryByTestId('festive')).toBeNull()
  fixNow('2026-11-30T12:00:00+06:00')
  rerender(<Festive />)
  expect(screen.queryByTestId('festive')).toBeNull()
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
