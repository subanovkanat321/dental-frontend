import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { DateInput } from './DateInput'

function Holder({ max }: { max?: string }) {
  const [v, setV] = useState('')
  return <><DateInput birth min="1900-01-01" max={max} value={v} placeholder="Не указана" onChange={(e) => setV(e.target.value)} /><output>{v}</output></>
}

test('дату можно набрать вручную: точки ставятся сами, выбор года по окнам не нужен', async () => {
  const user = userEvent.setup()
  render(<Holder />)
  await user.click(screen.getByRole('button', { name: /Не указана/ }))
  await user.type(screen.getByLabelText(/Или введите дату/), '15031990')
  expect(screen.getByRole('status')).toHaveTextContent('1990-03-15')
})

test('несуществующая дата и дата вне допустимых не принимаются', async () => {
  const user = userEvent.setup()
  render(<Holder max="2026-12-22" />)
  await user.click(screen.getByRole('button', { name: /Не указана/ }))
  const field = screen.getByLabelText(/Или введите дату/)
  await user.type(field, '31022000')
  expect(await screen.findByRole('alert')).toHaveTextContent(/Такой даты нет/)
  expect(screen.getByRole('status')).toHaveTextContent('')
  await user.clear(field)
  await user.type(field, '01012030')
  expect(await screen.findByRole('alert')).toBeInTheDocument()
})
