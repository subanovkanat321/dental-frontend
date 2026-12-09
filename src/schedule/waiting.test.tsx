import { render, screen } from '@testing-library/react'

import { Waiting } from './Waiting'
import { waitingText } from './waiting'

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString()

test('«ждёт N мин»: пришёл, приём не начат; в кресле, не пришёл и не запланированный — ничего', () => {
  const now = Date.parse('2026-12-09T05:00:00Z')
  expect(waitingText({ status: 'SCHEDULED', arrivedAt: '2026-12-09T04:48:00Z' }, now)).toBe('ждёт 12 мин')
  expect(waitingText({ status: 'SCHEDULED', arrivedAt: '2026-12-09T04:59:40Z' }, now)).toBe('только пришёл')
  expect(waitingText({ status: 'SCHEDULED', arrivedAt: '2026-12-09T03:55:00Z' }, now)).toBe('ждёт 1 ч 05 мин')
  expect(waitingText({ status: 'SCHEDULED', arrivedAt: '2026-12-09T04:48:00Z', inChairAt: '2026-12-09T04:58:00Z' }, now)).toBeNull()
  expect(waitingText({ status: 'SCHEDULED' }, now)).toBeNull()
  expect(waitingText({ status: 'DONE', arrivedAt: '2026-12-09T04:48:00Z' }, now)).toBeNull()
})

test('долгое ожидание (15 мин и больше) выделено', () => {
  const { rerender } = render(<Waiting a={{ status: 'SCHEDULED', arrivedAt: at(5) }} />)
  expect(screen.getByText('ждёт 5 мин')).not.toHaveClass('long')
  rerender(<Waiting a={{ status: 'SCHEDULED', arrivedAt: at(20) }} />)
  expect(screen.getByText('ждёт 20 мин')).toHaveClass('long')
})
