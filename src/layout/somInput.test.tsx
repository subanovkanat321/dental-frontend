import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test } from 'vitest'

import { SomInput } from './SomInput'

const sent: string[] = []
function Field({ start = '' }: { start?: string }) {
  const [sum, setSum] = useState(start)
  return <label>Сумма<SomInput value={sum} onChange={(digits) => { sent.push(digits); setSum(digits) }} /></label>
}
const field = () => screen.getByLabelText<HTMLInputElement>('Сумма')
/** Разряды делит неразрывный пробел — в проверках пишем обычный. */
const shown = () => field().value.replace(/\s/g, ' ')

test('разряды делятся сами, наружу уходят одни цифры', async () => {
  render(<Field />)
  await userEvent.type(field(), '14000')
  expect(shown()).toBe('14 000')
  expect(sent.at(-1)).toBe('14000')
})

test('вставили «1 250 000 сом» — остаются цифры; буквы и ноль впереди не печатаются', async () => {
  render(<Field />)
  await userEvent.click(field())
  await userEvent.paste('1 250 000 сом')
  expect(shown()).toBe('1 250 000')
  await userEvent.clear(field())
  await userEvent.type(field(), '0а75')
  expect(shown()).toBe('75')
})

test('правка в середине не уносит каретку в конец', async () => {
  render(<Field start="14000" />)
  await userEvent.click(field())
  field().setSelectionRange(1, 1)
  await userEvent.keyboard('2')
  expect(shown()).toBe('124 000')
  expect(field().selectionStart).toBe(2)
})

test('Backspace сразу за пробелом стирает цифру перед ним', async () => {
  render(<Field start="14000" />)
  await userEvent.click(field())
  field().setSelectionRange(3, 3)
  await userEvent.keyboard('{Backspace}')
  expect(shown()).toBe('1 000')
  expect(field().selectionStart).toBe(1)
})
