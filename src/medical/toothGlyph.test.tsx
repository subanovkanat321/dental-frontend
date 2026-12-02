import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { ToothFormula } from './ToothFormula'
import { ToothFigure, ToothGlyph, ToothPreview } from './ToothGlyph'
import type { ToothState } from './toothStates'
import { setSpriteStatusForTest } from './toothSprites'

// Карта вымышленного пациента: состояние — прямо на рисунке зуба
const chart: Record<number, ToothState> = { 16: 'CARIES', 36: 'FILLING', 11: 'CROWN', 46: 'IMPLANT', 48: 'MISSING', 14: 'TREATING' }

function Chart() {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <>
      <ToothFormula render={(n) => (
        <button key={n} type="button" className={`tooth${open === n ? ' active' : ''}`} aria-pressed={open === n}
          aria-label={`Зуб ${n}: ${chart[n] ?? 'HEALTHY'}`} onClick={() => setOpen(n)}>
          <ToothFigure number={n} state={chart[n]} />
        </button>
      )} />
      <p>Выбран: {open ?? '—'}</p>
    </>
  )
}

const glyph = (name: string) => screen.getByRole('button', { name }).querySelector('svg.tooth-glyph')!

test('формула: 32 зуба рисунками, состояние — на рисунке, выбор нажатием и с клавиатуры', async () => {
  render(<Chart />)
  expect(screen.getAllByRole('button', { name: /^Зуб \d\d:/ })).toHaveLength(32)
  expect(document.querySelectorAll('svg.tooth-glyph')).toHaveLength(32)

  expect(glyph('Зуб 16: CARIES').querySelector('[data-part=caries]')).not.toBeNull()
  expect(glyph('Зуб 36: FILLING').querySelector('[data-part=filling]')).not.toBeNull()
  expect(glyph('Зуб 11: CROWN').querySelector('[data-part=crown-cap]')).not.toBeNull()
  expect(glyph('Зуб 14: TREATING').querySelector('[data-part=treating]')).not.toBeNull()
  // Имплант — винт, а от картинки зуба — только коронка (обрезана по шейке)
  const implant = glyph('Зуб 46: IMPLANT')
  expect(implant.querySelector('[data-part=implant]')).not.toBeNull()
  expect(implant.querySelector('[data-part=tooth]')).toHaveAttribute('clip-path')
  expect(glyph('Зуб 48: MISSING')).toHaveAttribute('data-state', 'MISSING')
  // Здоровый зуб — картинка без пометок
  const healthy = glyph('Зуб 21: HEALTHY')
  expect(healthy.querySelector('[data-part=tooth] image')).not.toBeNull()
  expect(healthy.querySelector('[data-part=caries], [data-part=filling], mask')).toBeNull()

  await userEvent.click(screen.getByRole('button', { name: 'Зуб 36: FILLING' }))
  expect(screen.getByRole('button', { name: 'Зуб 36: FILLING' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('Выбран: 36')).toBeInTheDocument()
  // Клавиатура: зуб — обычная кнопка, Tab до неё и Enter
  screen.getByRole('button', { name: 'Зуб 37: HEALTHY' }).focus()
  await userEvent.keyboard('{Enter}')
  expect(screen.getByText('Выбран: 37')).toBeInTheDocument()
})

test('картинка по типу зуба: форма, верх/низ и зеркало для левой и правой стороны; рисунок скрыт от диктора', () => {
  const look = (n: number) => {
    const { container, unmount } = render(<ToothGlyph number={n} />)
    const svg = container.querySelector('svg')!
    const r = { shape: svg.dataset.shape, mirrored: svg.querySelector('svg > g')!.getAttribute('transform')!.includes('scale(-1'), hidden: svg.getAttribute('aria-hidden') }
    unmount()
    return r
  }
  expect(look(16)).toEqual({ shape: 'molarUpper', mirrored: false, hidden: 'true' })
  expect(look(26)).toMatchObject({ shape: 'molarUpper', mirrored: true })
  expect(look(36)).toMatchObject({ shape: 'molarLower', mirrored: false })
  expect(look(46)).toMatchObject({ shape: 'molarLower', mirrored: true })
  expect(look(14).shape).toBe('premolarUpper')
  expect(look(45).shape).toBe('premolarLower')
  expect(look(13).shape).toBe('canineUpper')
  expect(look(11).shape).toBe('incisorUpperCentral')
  expect(look(12).shape).toBe('incisorUpperLateral')
  expect(look(31).shape).toBe('incisorLower')
})

test('пометки обрезаны по силуэту картинки; картинки не загрузились — схематичный зуб', () => {
  const { container, unmount } = render(<ToothGlyph number={36} state="CARIES" surfaces={['M', 'O']} />)
  const marks = container.querySelector('.rt-marks')!
  expect(marks.getAttribute('mask')).toMatch(/^url\(#m/)
  expect([...marks.querySelectorAll('[data-surface]')].map((x) => x.getAttribute('data-surface'))).toEqual(['O', 'M'])
  unmount()
  act(() => setSpriteStatusForTest('failed'))
  try {
    const fallback = render(<ToothGlyph number={16} />)
    expect(fallback.container.querySelectorAll('.tg-root')).toHaveLength(3)
    expect(fallback.container.querySelector('image')).toBeNull()
  } finally {
    act(() => setSpriteStatusForTest('loading'))
  }
})

test('номер у линии смыкания: у верхнего зуба под рисунком, у нижнего — над', () => {
  const { container } = render(<><div><ToothFigure number={26} /></div><div><ToothFigure number={36} /></div></>)
  const [u, l] = [container.children[0]!, container.children[1]!]
  expect(u.firstElementChild!.tagName.toLowerCase()).toBe('svg')
  expect(l.firstElementChild).toHaveClass('tooth-number')
})

test('«Схема зуба» в редакторе: крупный рисунок с тем же состоянием и поверхностями', () => {
  render(<ToothPreview number={26} state="FILLING" surfaces={['O']} />)
  const figure = screen.getByText('Схема зуба').closest('figure')!
  expect(figure.querySelector('svg.tooth-glyph')).toHaveAttribute('data-state', 'FILLING')
  expect(figure.querySelector('[data-surface=O]')).not.toBeNull()
})
