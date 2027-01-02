import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'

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

describe('телефон и планшет (палец): дату выбирают барабанами «день · месяц · год»', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('pointer: coarse'), addEventListener() {}, removeEventListener() {} }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const wheel = (name: string) => screen.getByRole('listbox', { name })
  const selected = (name: string) => within(wheel(name)).getByRole('option', { selected: true }).textContent
  const values = (name: string) => within(wheel(name)).getAllByRole('option').map((o) => o.textContent)
  /** Нажать строку барабана (в jsdom прокрутки нет — выбор кликом). */
  const pick = (user: ReturnType<typeof userEvent.setup>, name: string, row: string) => user.click(within(wheel(name)).getByRole('option', { name: row }))
  const shown = () => `${selected('День')} ${selected('Месяц')} ${selected('Год')}`
  const sheet = () => screen.getByRole('dialog', { name: 'Дата рождения' })

  test('нажали на поле — лист с тремя барабанами, клавиатуры нет; «Готово» ставит дату', async () => {
    const user = userEvent.setup()
    render(<Holder />)
    expect(field()).toHaveAttribute('readonly')
    expect(field()).toHaveAttribute('placeholder', 'Выберите дату')
    // Календаря по значку на телефоне нет: значок — только знак, что дату выбирают
    expect(screen.queryByRole('button', { name: 'Выбрать в календаре' })).toBeNull()
    await user.click(field())
    expect(sheet()).toHaveClass('sheet')
    // Пусто — с 1 января 1990: до своего года большинству взрослых отсюда ближе всего
    expect(shown()).toBe('1 января 1990')
    await pick(user, 'День', '15')
    await pick(user, 'Месяц', 'марта')
    await pick(user, 'Год', '1985')
    // Возраст в шапке: по нему видно, что год не тот. В форме пока пусто — дату ставит «Готово»
    expect(within(sheet()).getByText('41 год')).toBeInTheDocument()
    expect(value()).toHaveTextContent('пусто')
    await user.click(within(sheet()).getByRole('button', { name: 'Готово' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field()).toHaveValue('15.03.1985')
    expect(screen.getByText('41 год')).toBeInTheDocument()
    expect(value()).toHaveTextContent('1985-03-15')
    expect(value()).not.toHaveTextContent('не дописана')
  })

  test('планшет с клавиатурой: «вниз» и пробел на поле открывают барабаны', async () => {
    const user = userEvent.setup()
    render(<Holder start="1990-03-15" />)
    field().focus()
    await user.keyboard('{ArrowDown}')
    expect(shown()).toBe('15 марта 1990')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    field().focus()
    await user.keyboard(' ')
    expect(sheet()).toBeInTheDocument()
    expect(value()).toHaveTextContent('1990-03-15')
  })

  test('дней — сколько в месяце: «31» в феврале — последний день, вернули длинный месяц — снова «31»', async () => {
    const user = userEvent.setup()
    render(<Holder start="1990-01-31" />)
    await user.click(field())
    expect(shown()).toBe('31 января 1990')
    await pick(user, 'Месяц', 'февраля')
    expect(values('День')).toHaveLength(28)
    expect(shown()).toBe('28 февраля 1990')
    // Високосный год
    await pick(user, 'Год', '1992')
    expect(values('День')).toHaveLength(29)
    expect(shown()).toBe('29 февраля 1992')
    await pick(user, 'Месяц', 'марта')
    expect(shown()).toBe('31 марта 1992')
    await user.click(within(sheet()).getByRole('button', { name: 'Готово' }))
    expect(value()).toHaveTextContent('1992-03-31')
  })

  test('будущего нет: год — не позже нынешнего, в нынешнем лишние месяцы и дни закрыты', async () => {
    const user = userEvent.setup()
    render(<Holder start="2020-12-25" />)
    await user.click(field())
    expect(values('Год')[0]).toBe('1900')
    expect(values('Год').at(-1)).toBe('2026')
    await pick(user, 'Год', '2026')
    // Сегодня 11 ноября 2026: декабря ещё не было — встал ноябрь, в нём последний наступивший день
    expect(shown()).toBe('11 ноября 2026')
    expect(within(wheel('Месяц')).getByRole('option', { name: 'декабря' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(wheel('День')).getByRole('option', { name: '12' })).toHaveAttribute('aria-disabled', 'true')
    await pick(user, 'День', '12')
    expect(shown()).toBe('11 ноября 2026')
    // Вернули прошлый год — снова то, что выбирали: 25 декабря
    await pick(user, 'Год', '2025')
    expect(shown()).toBe('25 декабря 2025')
    await pick(user, 'Год', '2026')
    await user.click(within(sheet()).getByRole('button', { name: 'Готово' }))
    expect(value()).toHaveTextContent('2026-11-11')
  })

  test('дата уже есть — барабаны на ней; «Очистить» убирает дату', async () => {
    const user = userEvent.setup()
    render(<Holder start="1990-03-15" />)
    expect(field()).toHaveValue('15.03.1990')
    await user.click(field())
    expect(shown()).toBe('15 марта 1990')
    expect(within(sheet()).getByText('36 лет')).toBeInTheDocument()
    await user.click(within(sheet()).getByRole('button', { name: 'Очистить' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field()).toHaveValue('')
    expect(value()).toHaveTextContent('пусто')
    // Пустую дату очищать нечем
    await user.click(field())
    expect(within(sheet()).queryByRole('button', { name: 'Очистить' })).toBeNull()
  })

  test('«✕», Esc, нажатие мимо и шапка вниз — закрыть без изменений; палец по барабану лист не тянет', async () => {
    const user = userEvent.setup()
    render(<Holder start="1990-03-15" />)
    await user.click(field())
    await pick(user, 'Год', '1970')
    await user.click(screen.getByRole('button', { name: 'Закрыть без изменений' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(value()).toHaveTextContent('1990-03-15')
    // Открыли снова — прежняя дата, а не брошенный выбор
    await user.click(field())
    expect(shown()).toBe('15 марта 1990')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(field())
    await user.click(document.querySelector('.ui-select-backdrop')!)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Палец вниз по барабану — это прокрутка: лист на месте (на «1» и «январе» выше уже некуда, но закрывать нельзя)
    await user.click(field())
    const day = within(wheel('День')).getByRole('option', { name: '15' })
    fireEvent.touchStart(day, { touches: [{ identifier: 1, clientX: 50, clientY: 100 }] })
    fireEvent.touchMove(day, { touches: [{ identifier: 1, clientX: 50, clientY: 400 }] })
    fireEvent.touchEnd(day, { touches: [], changedTouches: [{ identifier: 1, clientX: 50, clientY: 400 }] })
    await new Promise((done) => setTimeout(done, 250))
    expect(sheet()).toBeInTheDocument()
    // А шапку вниз — закрывает (layout/useSwipeDown.ts)
    const head = sheet().querySelector('.ui-select-head')!
    fireEvent.touchStart(head, { touches: [{ identifier: 1, clientX: 50, clientY: 0 }] })
    fireEvent.touchMove(head, { touches: [{ identifier: 1, clientX: 50, clientY: 300 }] })
    fireEvent.touchEnd(head, { touches: [], changedTouches: [{ identifier: 1, clientX: 50, clientY: 300 }] })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(value()).toHaveTextContent('1990-03-15')
  })

  test('день и месяц — по кругу: за «31» снова «1», за декабрём — январь; год — не по кругу', async () => {
    const user = userEvent.setup()
    render(<Holder start="1990-12-31" />)
    await user.click(field())
    // Фокус сразу на первом барабане: стрелки работают без нажатия
    expect(wheel('День')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(selected('День')).toBe('1')
    await user.keyboard('{ArrowUp}')
    expect(selected('День')).toBe('31')
    wheel('Месяц').focus()
    await user.keyboard('{ArrowDown}')
    expect(selected('Месяц')).toBe('января')
    // В январе тоже 31 день — выбранный день на месте
    expect(selected('День')).toBe('31')
    wheel('Год').focus()
    await user.keyboard('{End}{ArrowDown}')
    expect(selected('Год')).toBe('2026')
    // Повторы списка для прокрутки читалке экрана не видны: строк у барабана — сколько дней в месяце
    expect(values('День')).toHaveLength(31)
    expect(wheel('День').querySelectorAll('.ti-opt').length).toBeGreaterThan(31 * 3)
    expect(wheel('Год').querySelectorAll('.ti-opt')).toHaveLength(127)
  })

  test('Enter на барабане — «Готово»; в форме с data-advance фокус уходит в следующее поле', async () => {
    const user = userEvent.setup()
    function Form() {
      const [birth, setBirth] = useState('')
      return (
        <form data-advance>
          <label className="field"><span>Дата рождения</span><BirthInput label="Дата рождения" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
          <label className="field"><span>Место работы</span><input /></label>
          <output>{birth || 'пусто'}</output>
        </form>
      )
    }
    render(<Form />)
    await user.click(field())
    await pick(user, 'Год', '2000')
    wheel('Год').focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(value()).toHaveTextContent('2000-01-01')
    expect(screen.getByRole('textbox', { name: 'Место работы' })).toHaveFocus()
  })

  test('autoFocus («＋ Дата рождения» в карточке): лист открыт сразу, после «Готово» — onDone, когда дата уже в форме', async () => {
    const user = userEvent.setup()
    // Как строка даты в карточке (patients/BirthLine): «Сохранить» выключена, пока даты нет, — фокус на неё встанет,
    // только если onDone зовут после того, как форма получила дату
    function Line() {
      const [birth, setBirth] = useState('')
      const save = useRef<HTMLButtonElement>(null)
      return (
        <>
          <label className="field"><span>Дата рождения</span>
            <BirthInput label="Дата рождения" autoFocus value={birth} onChange={(e) => setBirth(e.target.value)} onDone={() => save.current?.focus()} /></label>
          <button ref={save} type="button" disabled={!birth}>Сохранить</button>
          <output>{birth || 'пусто'}</output>
        </>
      )
    }
    render(<Line />)
    expect(sheet()).toBeInTheDocument()
    await user.click(within(sheet()).getByRole('button', { name: 'Готово' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(value()).toHaveTextContent('1990-01-01')
    expect(screen.getByRole('button', { name: 'Сохранить' })).toHaveFocus()
  })

  test('«Очистить» и закрытие без выбора фокус дальше не ведут', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const onChange = vi.fn()
    render(<BirthInput label="Дата рождения" value="1990-03-15" onChange={onChange} onDone={onDone} />)
    await user.click(field())
    await user.click(screen.getByRole('button', { name: 'Закрыть без изменений' }))
    await user.click(field())
    await user.click(within(sheet()).getByRole('button', { name: 'Очистить' }))
    expect(onChange).toHaveBeenCalledWith({ target: { value: '' }, unfinished: false })
    expect(onDone).not.toHaveBeenCalled()
    // Ту же дату подтвердили «Готово» — форму не дёргаем, но дальше идём
    onChange.mockClear()
    await user.click(field())
    await user.click(within(sheet()).getByRole('button', { name: 'Готово' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  test('по-кыргызски: барабаны, месяцы, возраст и «Даяр»', async () => {
    const user = userEvent.setup()
    render(<Holder locale="ky" />)
    expect(field()).toHaveAttribute('placeholder', 'Күндү тандаңыз')
    await user.click(field())
    expect(wheel('Күн')).toBeInTheDocument()
    expect(wheel('Жыл')).toBeInTheDocument()
    await user.click(within(wheel('Ай')).getByRole('option', { name: 'март' }))
    expect(within(sheet()).getByText('36 жаш')).toBeInTheDocument()
    expect(values('Ай').slice(0, 3)).toEqual(['январь', 'февраль', 'март'])
    expect(sheet()).not.toHaveTextContent(/Готово|Очистить|февраля/)
    await user.click(within(sheet()).getByRole('button', { name: 'Даяр' }))
    expect(value()).toHaveTextContent('1990-03-01')
  })
})
