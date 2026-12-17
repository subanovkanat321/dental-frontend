import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { Schemas } from '../api/client'
import { BeforeAfterSlider } from './BeforeAfterSlider'

const FRAMES: Schemas['CompareFrames'] = {
  width: 1080, height: 1350, before: { x: 48, y: 120, w: 484, h: 1100 }, after: { x: 548, y: 120, w: 484, h: 1100 },
}

it('«до / после» ползунком: обе половины из одной картинки, стрелки двигают границу', () => {
  const { container } = render(<BeforeAfterSlider src="/web/works/x" frames={FRAMES} alt="Работа 1: до и после лечения" lang="ru" />)
  const img = screen.getByRole('img', { name: 'Работа 1: до и после лечения' })
  // Картинка в 1080/484 ≈ 223 % ширины окошка и сдвинута так, что видна только рамка «до»
  expect(img.style.width).toMatch(/^223\.14/)
  expect(img.style.left).toMatch(/^-9\.91/)
  const after = container.querySelector('.ba-after img') as HTMLImageElement
  expect(after.style.left).toMatch(/^-113\.2/)
  expect(screen.getByText('До')).toBeInTheDocument()
  expect(screen.getByText('После')).toBeInTheDocument()
  const range = screen.getByRole('slider', { name: 'Ползунок: сколько показать «после»' })
  expect(range).toHaveValue('50')
  fireEvent.change(range, { target: { value: '20' } })
  expect((container.firstChild as HTMLElement).style.getPropertyValue('--ba-pos')).toBe('20%')
})

it('по-кыргызски — подписи «Чейин» и «Кийин»', () => {
  render(<BeforeAfterSlider src="/x" frames={FRAMES} alt="1" lang="ky" />)
  expect(screen.getByText('Чейин')).toBeInTheDocument()
  expect(screen.getByText('Кийин')).toBeInTheDocument()
})
