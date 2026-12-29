import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { BirthInput } from './BirthInput'

// Сегодня в тестах — 11 ноября 2026
function Holder({ start = '', locale, onSubmit }: { start?: string; locale?: 'ru' | 'ky'; onSubmit?: () => void }) {
  const [birth, setBirth] = useState(start)
  const [unfinished, setUnfinished] = useState(false)
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit?.() }}>
      <label className="field"><span>Дата рождения</span>
        <BirthInput label="Дата рождения" locale={locale} value={birth} onChange={(e) => { setBirth(e.target.value); setUnfinished(e.unfinished) }} /></label>
      <output>{birth || 'пусто'}{unfinished ? ', не дописана' : ''}</output>
      <button type="button" onClick={() => setBirth('')}>Очистить</button>
      <button>Сохранить</button>
    </form>
  )
}
const field = () => screen.getByRole('textbox', { name: 'Дата рождения' })
const value = () => screen.getByRole('status')

test('цифры подряд: точки ставятся сами, рядом возраст, форма получает дату', async () => {
  render(<Holder />)
  expect(field()).toHaveAttribute('inputmode', 'numeric')
  await userEvent.type(field(), '15')
  // Недописанное форма не примет за пустое
  expect(value()).toHaveTextContent('пусто, не дописана')
  await userEvent.type(field(), '031990')
  expect(field()).toHaveValue('15.03.1990')
  expect(screen.getByText('36 лет')).toBeInTheDocument()
  expect(value()).toHaveTextContent('1990-03-15')
  expect(value()).not.toHaveTextContent('не дописана')
})

test('«5» — это «05»: лишний ноль набирать не нужно', async () => {
  render(<Holder />)
  await userEvent.type(field(), '532015')
  expect(field()).toHaveValue('05.03.2015')
  expect(value()).toHaveTextContent('2015-03-05')
})

test('нет такого дня или день ещё не наступил — говорим сразу, дата не уходит', async () => {
  render(<Holder />)
  await userEvent.type(field(), '3102')
  expect(screen.getByRole('alert')).toHaveTextContent('Такой даты нет')
  expect(field()).toHaveAttribute('aria-invalid', 'true')
  await userEvent.clear(field())
  expect(screen.queryByRole('alert')).toBeNull()
  await userEvent.type(field(), '01012030')
  expect(screen.getByRole('alert')).toHaveTextContent('Эта дата ещё не наступила')
  expect(value()).toHaveTextContent('пусто, не дописана')
})

test('ушли с поля: год из двух цифр дописывается, недописанная дата — ошибка, пока не исправят', async () => {
  render(<Holder />)
  await userEvent.type(field(), '150390')
  expect(screen.queryByRole('alert')).toBeNull()
  await userEvent.tab()
  expect(field()).toHaveValue('15.03.1990')
  expect(value()).toHaveTextContent('1990-03-15')

  await userEvent.clear(field())
  await userEvent.type(field(), '1503')
  await userEvent.tab()
  expect(screen.getByRole('alert')).toHaveTextContent('Допишите дату: ДД.ММ.ГГГГ')
  await userEvent.type(field(), '1990')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('недописанная дата не даёт отправить форму — иначе она молча сохранилась бы пустой', async () => {
  const onSubmit = vi.fn()
  render(<Holder onSubmit={onSubmit} />)
  await userEvent.type(field(), '1503')
  expect(field()).toBeInvalid()
  // Enter («Готово» на клавиатуре) — остаёмся в поле и видим, что не так
  await userEvent.type(field(), '{Enter}')
  expect(onSubmit).not.toHaveBeenCalled()
  expect(field()).toHaveFocus()
  expect(screen.getByRole('alert')).toBeInTheDocument()

  await userEvent.type(field(), '1990')
  expect(field()).toBeValid()
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(onSubmit).toHaveBeenCalledTimes(1)
})

test('форму очистили или пришла дата с сервера — поле показывает её', async () => {
  render(<Holder start="1990-03-15" />)
  expect(field()).toHaveValue('15.03.1990')
  await userEvent.click(screen.getByRole('button', { name: 'Очистить' }))
  expect(field()).toHaveValue('')
  expect(screen.queryByText('36 лет')).toBeNull()
})

test('исправить одну цифру в середине — она встаёт вместо следующей, курсор не прыгает в конец', () => {
  render(<Holder start="1990-03-15" />)
  const input = field() as HTMLInputElement
  input.focus()
  fireEvent.change(input, { target: { value: '15.043.1990', selectionStart: 5, selectionEnd: 5 } })
  expect(input).toHaveValue('15.04.1990')
  expect(input.selectionStart).toBe(5)
  expect(value()).toHaveTextContent('1990-04-15')
})

test('по значку — календарь: год, месяц, день; поля ввода в нём больше нет', async () => {
  render(<Holder />)
  await userEvent.click(screen.getByRole('button', { name: 'Выбрать в календаре' }))
  const calendar = await screen.findByRole('dialog')
  expect(within(calendar).queryByRole('textbox')).toBeNull()
  await userEvent.click(within(calendar).getByRole('button', { name: '1990' }))
  await userEvent.click(within(calendar).getByRole('button', { name: /^мар/i }))
  await userEvent.click(calendar.querySelector<HTMLButtonElement>('[data-date="1990-03-15"]')!)
  expect(field()).toHaveValue('15.03.1990')
  expect(value()).toHaveTextContent('1990-03-15')
})

test('по-кыргызски: возраст, ошибка и подсказка', async () => {
  render(<Holder locale="ky" />)
  expect(field()).toHaveAttribute('placeholder', 'КК.АА.ЖЖЖЖ')
  await userEvent.type(field(), '15031990')
  expect(screen.getByText('36 жаш')).toBeInTheDocument()
  await userEvent.clear(field())
  await userEvent.type(field(), '3102')
  expect(screen.getByRole('alert')).toHaveTextContent('Мындай дата жок')
})
