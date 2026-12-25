import { render, screen } from '@testing-library/react'
import { useRef } from 'react'

import { useBarFit } from './useToolbarFit'

/** Строка врачей: раскладки в jsdom нет — размеры задаём сами. Ряд чипов прокручивается, поэтому сам по себе «не переносится». */
function Bar({ full, short, room }: { full: number; short: number; room: number }) {
  const bar = useRef<HTMLDivElement>(null)
  useBarFit(bar, 'врачи')
  const box = (el: HTMLElement | null) => {
    if (!el) return
    el.getBoundingClientRect = () => ({ top: 10, bottom: 46, height: 36, left: 0, right: room, width: room, x: 0, y: 10, toJSON: () => ({}) })
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: room })
    Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => Math.max(room, el.parentElement!.dataset.fit === '0' ? full : short) })
  }
  return <div ref={bar} aria-label="строка"><div className="doctor-chips" ref={box} /></div>
}

test('последнего врача срезает край — на чипах остаются только имена; помещаются — полные', () => {
  // Четыре врача на ноутбуке 1280: полные имена — 876 px, места — 836 («Ортодонтова Салтан…», 2026-12-25)
  const { unmount } = render(<Bar full={876} short={686} room={836} />)
  expect(screen.getByLabelText('строка')).toHaveAttribute('data-fit', '1')
  unmount()
  render(<Bar full={820} short={600} room={836} />)
  expect(screen.getByLabelText('строка')).toHaveAttribute('data-fit', '0')
})
