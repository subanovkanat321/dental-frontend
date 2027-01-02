import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { parseTime, suggestTime, workHours } from '../lib/time'
import { TimeInput } from './TimeInput'
import { waitForSlow } from '../test/wait'

function Field({ initial = '', step, disabled, min, max, hours, free, onChange }: {
  initial?: string; step?: number; disabled?: boolean; min?: string; max?: string; hours?: { from: number; to: number }; free?: string[]; onChange?: (v: string) => void
}) {
  const [time, setTime] = useState(initial)
  return (
    <>
      <label className="field"><span>Начало</span>
        <TimeInput value={time} step={step} disabled={disabled} min={min} max={max} hours={hours} free={free} onChange={(v) => { setTime(v); onChange?.(v) }} /></label>
      <output>{time}</output>
    </>
  )
}

test('показывает значение «15:30» (секунды отбрасывает), пустое — подсказка «чч:мм»', () => {
  const { unmount } = render(<Field initial="15:30:00" />)
  expect(screen.getByLabelText('Начало')).toHaveValue('15:30')
  unmount()
  render(<Field />)
  expect(screen.getByLabelText('Начало')).toHaveValue('')
  expect(screen.getByLabelText('Начало')).toHaveAttribute('placeholder', 'чч:мм')
})

/** Барабан панели: «Час» или «Минуты». */
const wheel = (name: 'Час' | 'Минуты') => screen.getByRole('listbox', { name })
const values = (name: 'Час' | 'Минуты') => within(wheel(name)).getAllByRole('option').map((o) => o.textContent)
const selected = (name: 'Час' | 'Минуты') => within(wheel(name)).getByRole('option', { selected: true }).textContent
/** Нажать строку барабана (в jsdom прокрутки нет — выбор кликом). */
const pick = (user: ReturnType<typeof userEvent.setup>, name: 'Час' | 'Минуты', value: string) =>
  user.click(within(wheel(name)).getByRole('option', { name: value }))
const preview = () => screen.getByRole('dialog').querySelector('.ti-preview')!

test('панель: два барабана — час и минута кликом, «Готово» применяет; системного поля времени нет', async () => {
  const user = userEvent.setup()
  const { container } = render(<Field initial="09:00" />)
  expect(container.querySelector('input[type=time]')).toBeNull()
  await user.click(screen.getByLabelText('Начало'))
  const panel = screen.getByRole('dialog', { name: 'Выбор времени' })
  // без часов работы — обычный день клиники 07…21, а не все 24
  expect(values('Час')).toEqual(['07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21'])
  expect(selected('Час')).toBe('09')
  // шаг 5 — все минуты сразу на барабане, без «Точнее…»
  expect(values('Минуты')).toEqual(['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'])
  expect(selected('Минуты')).toBe('00')
  expect(screen.queryByRole('button', { name: 'Точнее…' })).not.toBeInTheDocument()
  await pick(user, 'Час', '15')
  await pick(user, 'Минуты', '30')
  // барабаны меняют только шапку; значение — по «Готово»
  expect(preview()).toHaveTextContent('15:30')
  expect(within(wheel('Час')).getByRole('option', { name: '15' })).toHaveAttribute('aria-selected', 'true')
  expect(wheel('Час')).toHaveAttribute('aria-activedescendant', within(wheel('Час')).getByRole('option', { name: '15' }).id)
  expect(screen.getByRole('status')).toHaveTextContent('09:00')
  await user.click(within(panel).getByRole('button', { name: 'Готово' }))
  expect(screen.getByRole('status')).toHaveTextContent('15:30')
  expect(screen.getByLabelText('Начало')).toHaveValue('15:30')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('«✕» — закрыть без изменений; открыли снова — барабаны на прежнем времени', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<Field initial="09:30" onChange={onChange} />)
  await user.click(screen.getByLabelText('Начало'))
  await pick(user, 'Час', '14')
  await pick(user, 'Минуты', '45')
  await user.click(screen.getByRole('button', { name: 'Закрыть без изменений' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onChange).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Начало')).toHaveValue('09:30')
  await user.click(screen.getByLabelText('Начало'))
  expect(selected('Час')).toBe('09')
  expect(selected('Минуты')).toBe('30')
})

test('пустое поле: барабаны на первом доступном часе, «Готово» ставит его', async () => {
  const user = userEvent.setup()
  render(<Field min="08:10" />)
  await user.click(screen.getByLabelText('Начало'))
  expect(selected('Час')).toBe('08')
  expect(selected('Минуты')).toBe('10')
  await pick(user, 'Минуты', '15')
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  expect(screen.getByRole('status')).toHaveTextContent('08:15')
})

test('шаг 15 минут: только четверти', async () => {
  const user = userEvent.setup()
  render(<Field initial="10:00" step={15} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Минуты')).toEqual(['00', '15', '30', '45'])
  await pick(user, 'Минуты', '45')
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  expect(screen.getByRole('status')).toHaveTextContent('10:45')
})

test('шаг 10 минут: все по шагу', async () => {
  const user = userEvent.setup()
  render(<Field initial="10:00" step={10} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Минуты')).toEqual(['00', '10', '20', '30', '40', '50'])
})

test('минута не по шагу (набрали 12:47) — есть на барабане и выбрана', async () => {
  const user = userEvent.setup()
  render(<Field initial="12:47" step={15} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Минуты')).toEqual(['00', '15', '30', '45', '47'])
  expect(selected('Минуты')).toBe('47')
})

test('disabled: панель не открывается, набрать нельзя', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<Field initial="09:00" disabled onChange={onChange} />)
  const field = screen.getByLabelText('Начало')
  expect(field).toBeDisabled()
  await user.click(field)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onChange).not.toHaveBeenCalled()
})

test('компьютер: время можно набрать цифрами — «1630» и «9:05»; недописанное не уходит наверх', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<Field initial="09:00" onChange={onChange} />)
  const field = screen.getByLabelText('Начало')
  await user.clear(field)
  await user.type(field, '163')
  expect(onChange).toHaveBeenLastCalledWith('')
  await user.type(field, '0')
  expect(screen.getByRole('status')).toHaveTextContent('16:30')
  await user.clear(field)
  await user.type(field, '9:05')
  expect(screen.getByRole('status')).toHaveTextContent('09:05')
  // ушли с недописанным — в поле снова последнее верное
  await user.type(field, '{Backspace}')
  await user.tab()
  expect(field).toHaveValue('09:05')
})

test('клавиатура: ↓ открывает панель, ↑/↓ в барабане — на шаг, Tab — к минутам, Enter — «Готово», Esc — закрыть', async () => {
  const user = userEvent.setup()
  render(<Field initial="09:00" />)
  const field = screen.getByLabelText('Начало')
  field.focus()
  await user.keyboard('{ArrowDown}')
  await screen.findByRole('dialog', { name: 'Выбор времени' })
  await waitForSlow(() => expect(wheel('Час')).toHaveFocus())
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}')
  expect(selected('Час')).toBe('10')
  await user.tab()
  expect(wheel('Минуты')).toHaveFocus()
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
  expect(selected('Минуты')).toBe('15')
  await user.keyboard('{Home}')
  expect(selected('Минуты')).toBe('00')
  await user.keyboard('{End}{Enter}')
  expect(screen.getByRole('status')).toHaveTextContent('10:55')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.keyboard('{ArrowDown}')
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('10:55')
})

test('min/max: часы и минуты вне рамок бледные и не выбираются — ни кликом, ни стрелками', async () => {
  const user = userEvent.setup()
  render(<Field initial="09:30" min="09:15" max="18:00" step={15} />)
  await user.click(screen.getByLabelText('Начало'))
  const hour = (h: string) => within(wheel('Час')).getByRole('option', { name: h })
  expect(hour('08')).toHaveAttribute('aria-disabled', 'true')
  expect(hour('19')).toHaveAttribute('aria-disabled', 'true')
  expect(hour('09')).not.toHaveAttribute('aria-disabled')
  await pick(user, 'Час', '08')
  expect(selected('Час')).toBe('09')
  const minute = (m: string) => within(wheel('Минуты')).getByRole('option', { name: m })
  expect(minute('00')).toHaveAttribute('aria-disabled', 'true')
  expect(minute('15')).not.toHaveAttribute('aria-disabled')
  await pick(user, 'Минуты', '00')
  expect(selected('Минуты')).toBe('30')
  // стрелка вверх с 15 — на закрытое 00 не встаёт
  await pick(user, 'Минуты', '15')
  wheel('Минуты').focus()
  await user.keyboard('{ArrowUp}')
  expect(selected('Минуты')).toBe('15')
  // 18 ч: открыта только 18:00 — минута сама встала на ближайшую подходящую
  await pick(user, 'Час', '18')
  expect(selected('Минуты')).toBe('00')
  expect(preview()).toHaveTextContent('18:00')
  // стрелка вниз с 18 — 19 закрыт, остаёмся
  wheel('Час').focus()
  await user.keyboard('{ArrowDown}')
  expect(selected('Час')).toBe('18')
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  expect(screen.getByRole('status')).toHaveTextContent('18:00')
})

test('Telegram: пока панель открыта — свайпы окна выключены и подтверждение закрытия; закрыли — как было', async () => {
  const on = vi.fn()
  const off = vi.fn()
  const disableVerticalSwipes = vi.fn()
  const enableVerticalSwipes = vi.fn()
  window.Telegram = { WebApp: { initData: 'signed', ready() {}, expand() {}, isVersionAtLeast: () => true, isVerticalSwipesEnabled: true,
    disableVerticalSwipes, enableVerticalSwipes, enableClosingConfirmation: on, disableClosingConfirmation: off } }
  try {
    const user = userEvent.setup()
    render(<Field initial="09:00" />)
    await user.click(screen.getByLabelText('Начало'))
    expect(on).toHaveBeenCalledTimes(1)
    expect(disableVerticalSwipes).toHaveBeenCalledTimes(1)
    expect(enableVerticalSwipes).not.toHaveBeenCalled()
    await pick(user, 'Минуты', '15')
    await user.click(screen.getByRole('button', { name: 'Готово' }))
    expect(off).toHaveBeenCalled()
    expect(enableVerticalSwipes).toHaveBeenCalledTimes(1)
  } finally {
    delete window.Telegram
  }
})

test('Telegram: свайпы уже выключены (startTelegram) — после панели так и остаются выключенными', async () => {
  const enableVerticalSwipes = vi.fn()
  const disableVerticalSwipes = vi.fn()
  window.Telegram = { WebApp: { initData: 'signed', ready() {}, expand() {}, isVerticalSwipesEnabled: false, disableVerticalSwipes, enableVerticalSwipes } }
  try {
    const user = userEvent.setup()
    render(<Field initial="09:00" />)
    await user.click(screen.getByLabelText('Начало'))
    expect(disableVerticalSwipes).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(enableVerticalSwipes).not.toHaveBeenCalled()
  } finally {
    delete window.Telegram
  }
})

test('часы работы: сначала только они, «Другие часы» — все 24', async () => {
  const user = userEvent.setup()
  render(<Field initial="10:00" hours={{ from: 8, to: 19 }} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Час')).toEqual(['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19'])
  await user.click(screen.getByRole('button', { name: 'Другие часы' }))
  expect(values('Час')).toHaveLength(24)
  expect(selected('Час')).toBe('10')
  expect(screen.queryByRole('button', { name: 'Другие часы' })).not.toBeInTheDocument()
  await pick(user, 'Час', '22')
  await pick(user, 'Минуты', '30')
  await user.click(screen.getByRole('button', { name: 'Готово' }))
  expect(screen.getByRole('status')).toHaveTextContent('22:30')
})

test('время вне часов работы — все 24 часа раскрыты сразу', async () => {
  const user = userEvent.setup()
  render(<Field initial="22:20" hours={{ from: 8, to: 19 }} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Час')).toHaveLength(24)
  expect(selected('Час')).toBe('22')
  expect(selected('Минуты')).toBe('20')
})

test('ночная смена 18–7: часы по порядку смены — 18…23, потом 00…07', async () => {
  const user = userEvent.setup()
  render(<Field initial="23:00" hours={{ from: 18, to: 7 }} />)
  await user.click(screen.getByLabelText('Начало'))
  expect(values('Час')).toEqual(['18', '19', '20', '21', '22', '23', '00', '01', '02', '03', '04', '05', '06', '07'])
  // ↓ с 23 — следующий по смене 00, а не конец списка
  wheel('Час').focus()
  await user.keyboard('{ArrowDown}')
  expect(selected('Час')).toBe('00')
  await pick(user, 'Час', '02')
  await pick(user, 'Минуты', '45')
  await user.keyboard('{Enter}')
  expect(screen.getByRole('status')).toHaveTextContent('02:45')
})

test('workHours: часы врача → диапазон листа, ночная смена — from > to', () => {
  expect(workHours('08:00:00', '20:00:00')).toEqual({ from: 8, to: 19 })
  expect(workHours('08:30', '20:30')).toEqual({ from: 8, to: 20 })
  expect(workHours('09:00', '00:00')).toEqual({ from: 9, to: 23 })
  expect(workHours('18:00:00', '08:00:00')).toEqual({ from: 18, to: 7 })
  expect(workHours(null, '18:00')).toBeUndefined()
})

describe('телефон: лист снизу', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('pointer: coarse'), addEventListener() {}, removeEventListener() {} }))
  })
  afterEach(() => vi.unstubAllGlobals())

  test('поле без клавиатуры; сменили час — время в шапке, поле прежнее; «Готово» применяет с прежней минутой', async () => {
    const user = userEvent.setup()
    render(<Field initial="09:30" />)
    const field = screen.getByLabelText('Начало')
    expect(field).toHaveAttribute('readonly')
    await user.click(field)
    const sheet = screen.getByRole('dialog', { name: 'Выбор времени' })
    expect(sheet).toHaveClass('sheet')
    await pick(user, 'Час', '14')
    expect(within(sheet).getByText('14:30')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('09:30')
    await user.click(within(sheet).getByRole('button', { name: 'Готово' }))
    expect(screen.getByRole('status')).toHaveTextContent('14:30')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('«✕», потянуть шапку вниз и фон — закрыть без изменений; палец по барабану лист не тянет', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Field initial="09:30" onChange={onChange} />)
    const field = screen.getByLabelText('Начало')
    await user.click(field)
    await pick(user, 'Час', '14')
    await user.click(screen.getByRole('button', { name: 'Закрыть без изменений' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(field).toHaveValue('09:30')
    // открыли снова — в шапке снова прежнее время, а не брошенный выбор
    await user.click(field)
    expect(within(screen.getByRole('dialog')).getByText('09:30')).toBeInTheDocument()
    expect(selected('Час')).toBe('09')
    // Палец вниз по барабану — прокрутка, а не «закрыть»: на первой строке («00» минут) выше некуда, но лист на месте
    const row = within(wheel('Минуты')).getByRole('option', { name: '30' })
    fireEvent.touchStart(row, { touches: [{ identifier: 1, clientX: 50, clientY: 100 }] })
    fireEvent.touchMove(row, { touches: [{ identifier: 1, clientX: 50, clientY: 400 }] })
    fireEvent.touchEnd(row, { touches: [], changedTouches: [{ identifier: 1, clientX: 50, clientY: 400 }] })
    await new Promise((done) => setTimeout(done, 250))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const head = screen.getByRole('dialog').querySelector('.ui-select-head')!
    // Ручка и шапка: тянем вниз дальше четверти высоты листа (layout/useSwipeDown.ts)
    fireEvent.touchStart(head, { touches: [{ identifier: 1, clientX: 50, clientY: 0 }] })
    fireEvent.touchMove(head, { touches: [{ identifier: 1, clientX: 50, clientY: 300 }] })
    fireEvent.touchEnd(head, { touches: [], changedTouches: [{ identifier: 1, clientX: 50, clientY: 300 }] })
    // Лист сперва уезжает вниз (180 мс), потом закрывается
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(field)
    await pick(user, 'Час', '15')
    await user.click(document.querySelector('.ui-select-backdrop')!)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  test('«Свободно»: чип — выбрать и закрыть; время вне min/max не показываем; пусто — барабаны на первом свободном', async () => {
    const user = userEvent.setup()
    render(<Field initial="" free={['09:00', '09:30:00', '20:00']} max="19:00" />)
    await user.click(screen.getByLabelText('Начало'))
    const free = screen.getByRole('group', { name: 'Свободно' })
    expect(within(free).getAllByRole('button').map((b) => b.textContent)).toEqual(['09:00', '09:30'])
    expect(preview()).toHaveTextContent('09:00')
    // 20 ч позже max — закрыт
    expect(within(wheel('Час')).getByRole('option', { name: '20' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(within(free).getByRole('button', { name: '09:30' }))
    expect(screen.getByRole('status')).toHaveTextContent('09:30')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

test('parseTime: полное время — да, недописанное и неверное — нет', () => {
  expect(parseTime('9:30')).toBe('09:30')
  expect(parseTime('0930')).toBe('09:30')
  expect(parseTime('16:3')).toBeNull()
  expect(parseTime('24:00')).toBeNull()
  expect(parseTime('12:60')).toBeNull()
})

test('suggestTime: сегодня — вверх до 5 минут (22:43 → 22:45), не раньше начала работы; другой день — начало работы или 09:00', () => {
  const now = new Date('2026-11-02T22:43:00+06:00')
  expect(suggestTime('2026-11-02', '09:00:00', 5, now)).toBe('22:45')
  expect(suggestTime('2026-11-02', null, 5, new Date('2026-11-02T10:50:00+06:00'))).toBe('10:50')
  expect(suggestTime('2026-11-02', '09:00:00', 5, new Date('2026-11-02T07:12:00+06:00'))).toBe('09:00')
  expect(suggestTime('2026-11-02', null, 5, new Date('2026-11-02T23:58:00+06:00'))).toBe('23:55')
  expect(suggestTime('2026-11-03', '08:30:00', 5, now)).toBe('08:30')
  expect(suggestTime('2026-11-03', undefined, 5, now)).toBe('09:00')
})

test('clearable: выбранное время убирают кнопкой «Очистить»; пусто или поле обязательное — кнопки нет', async () => {
  const user = userEvent.setup()
  const Due = ({ clearable = true }: { clearable?: boolean }) => {
    const [time, setTime] = useState('15:00')
    return <><TimeInput clearable={clearable} aria-label="К какому часу" value={time} onChange={setTime} /><output>{time}</output></>
  }
  const { unmount } = render(<Due />)
  await user.click(screen.getByLabelText('К какому часу'))
  await user.click(screen.getByRole('button', { name: 'Очистить' }))
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  // пустое убирать незачем
  await user.click(screen.getByLabelText('К какому часу'))
  expect(screen.queryByRole('button', { name: 'Очистить' })).not.toBeInTheDocument()
  unmount()
  render(<Due clearable={false} />)
  await user.click(screen.getByLabelText('К какому часу'))
  expect(screen.queryByRole('button', { name: 'Очистить' })).not.toBeInTheDocument()
})

test('на кыргызском: подсказка, барабаны и кнопки — кыргызча', async () => {
  const user = userEvent.setup()
  render(<TimeInput clearable locale="ky" aria-label="Саат канчага" value="" onChange={() => {}} />)
  const field = screen.getByLabelText('Саат канчага')
  expect(field).toHaveAttribute('placeholder', 'сс:мм')
  await user.click(field)
  const panel = screen.getByRole('dialog', { name: 'Саат канчага: убакыт тандоо' })
  expect(within(panel).getByRole('listbox', { name: 'Саат' })).toBeInTheDocument()
  expect(within(panel).getByRole('listbox', { name: 'Мүнөт' })).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Даяр' })).toBeInTheDocument()
  expect(panel).not.toHaveTextContent(/Время|Другие часы|Готово/)
})
