import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { hooksText, parseHooks, toggleHook, usualHooks } from './elasticHooks'
import { ElasticMap } from './ElasticMap'

test('обычная схема по тяге и стороне', () => {
  expect(hooksText(usualHooks('CLASS_II', 'BOTH'))).toBe('13-46,23-36')
  expect(hooksText(usualHooks('CLASS_III', 'LEFT'))).toBe('26-33')
  expect(hooksText(usualHooks('TRIANGLE', 'RIGHT'))).toBe('13-44-43')
  expect(hooksText(usualHooks('CROSS', ''))).toBe('')
})

test('правка: один зуб на стороне не пишем, больше четырёх не добавить, текст читается обратно', () => {
  const one = toggleHook(parseHooks('13-46,23-36'), 46)
  expect(hooksText(one)).toBe('23-36')
  expect(hooksText(toggleHook(one, 45))).toBe('13-45,23-36')
  const four = parseHooks('13-15-46-43')
  expect(toggleHook(four, 14)).toBe(four)
})

function Editor() {
  const [hooks, setHooks] = useState(usualHooks('CLASS_II', 'RIGHT'))
  return <ElasticMap hooks={hooks} onToggle={(t) => setHooks(toggleHook(hooks, t))} />
}

test('врач нажимает зуб, схема меняется', async () => {
  render(<Editor />)
  expect(screen.getByRole('button', { name: 'Зуб 46' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 46' }))
  await userEvent.click(screen.getByRole('button', { name: 'Зуб 45' }))
  expect(screen.getByText(/13 → 45/)).toBeInTheDocument()
})

test('пациенту: только свои стороны, словами, без кнопок', () => {
  render(<ElasticMap hooks={parseHooks('23-36')} mirror />)
  expect(screen.getByRole('img', { name: 'Слева: верхний 3-й → нижний 6-й' })).toBeInTheDocument()
  expect(screen.getAllByRole('img')).toHaveLength(1)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
