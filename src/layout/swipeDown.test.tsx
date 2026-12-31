import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'

import { AtlasMenu } from '../atlas/AtlasMenu'
import { ask } from '../lib/confirm'
import { MonthSheet } from '../schedule/month/MonthSheet'
import { PhotoLightbox } from '../site/PhotoLightbox'
import { ConfirmHost } from './Confirm'
import { DateInput } from './DateInput'
import { Select } from './Select'
import { useSwipeDown } from './useSwipeDown'

/**
 * Свайп вниз по нижнему листу (useSwipeDown): палец — touch-события, время — подменённый Date
 * (по нему считается скорость: медленный жест не должен сойти за быстрый флик).
 */
const ID = 7
const pt = (x: number, y: number) => [{ identifier: ID, clientX: x, clientY: y }]
function later(ms: number) {
  vi.setSystemTime(new Date(Date.now() + ms))
}
/** Палец лёг в (x, y0), медленно провели до (x + dx, y0 + dy), отпустили */
function drag(el: Element, { x = 100, y0 = 20, dx = 0, dy }: { x?: number; y0?: number; dx?: number; dy: number }) {
  fireEvent.touchStart(el, { touches: pt(x, y0), changedTouches: pt(x, y0) })
  const steps = 6
  for (let i = 1; i <= steps; i++) {
    later(100)
    fireEvent.touchMove(el, { touches: pt(x + (dx * i) / steps, y0 + (dy * i) / steps), changedTouches: pt(x + (dx * i) / steps, y0 + (dy * i) / steps) })
  }
  later(100)
  fireEvent.touchEnd(el, { touches: [], changedTouches: pt(x + dx, y0 + dy) })
}

function Sheet({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useSwipeDown(ref, onClose)
  return (
    <div className="backdrop" style={{ backgroundColor: 'rgba(10, 25, 30, 0.4)' }}>
      <div ref={ref} data-testid="sheet" style={{ overflowY: 'auto' }}>
        <div data-testid="list" style={{ overflowY: 'auto' }}>
          <p>Пункт</p>
          <input aria-label="Поле" />
        </div>
      </div>
    </div>
  )
}

// В jsdom у листа нет размеров: высота — окно (768), порог — min(25%, 160px) = 160px.
// Палец по умолчанию кладём ниже шапки (GRIP 56px от верха листа = 0)
describe('useSwipeDown', () => {
  test('тянем вниз дальше порога — закрыть; лист едет за пальцем, фон тускнеет', () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    const sheet = screen.getByTestId('sheet')
    const item = screen.getByText('Пункт')
    fireEvent.touchStart(item, { touches: pt(100, 100), changedTouches: pt(100, 100) })
    later(100)
    fireEvent.touchMove(item, { touches: pt(100, 200), changedTouches: pt(100, 200) })
    expect(sheet.style.transform).toBe('translateY(100px)')
    expect(sheet.parentElement!.style.backgroundColor).toMatch(/rgba\(10, 25, 30, 0\.3/)
    later(100)
    fireEvent.touchMove(item, { touches: pt(100, 300), changedTouches: pt(100, 300) })
    later(100)
    fireEvent.touchEnd(item, { touches: [], changedTouches: pt(100, 300) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('короткий медленный жест — лист возвращается на место', () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    drag(screen.getByText('Пункт'), { y0: 100, dy: 80 })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('sheet').style.transform).toBe('')
  })

  test('быстрый флик закрывает и с коротким ходом', () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    const item = screen.getByText('Пункт')
    fireEvent.touchStart(item, { touches: pt(100, 100), changedTouches: pt(100, 100) })
    later(20)
    fireEvent.touchMove(item, { touches: pt(100, 130), changedTouches: pt(100, 130) })
    later(20)
    fireEvent.touchMove(item, { touches: pt(100, 170), changedTouches: pt(100, 170) })
    later(10)
    fireEvent.touchEnd(item, { touches: [], changedTouches: pt(100, 170) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('список внутри прокручен — вниз это прокрутка, лист не закрываем; за шапку — закрываем', () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    const list = screen.getByTestId('list')
    Object.defineProperty(list, 'scrollTop', { value: 120, configurable: true })
    drag(screen.getByText('Пункт'), { y0: 100, dy: 300 })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('sheet').style.transform).toBe('')
    // Верх листа (ручка, шапка) — тянуть можно всегда
    drag(screen.getByTestId('sheet'), { y0: 20, dy: 300 })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('вбок и вверх — не наш жест', () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    const item = screen.getByText('Пункт')
    drag(item, { y0: 100, dx: 300, dy: 120 })
    drag(item, { y0: 400, dy: -300 })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('sheet').style.transform).toBe('')
  })

  test('палец лёг на поле ввода: пустое — закрываем, печатают — это курсор, лист на месте', async () => {
    const onClose = vi.fn()
    render(<Sheet onClose={onClose} />)
    const field = screen.getByLabelText('Поле')
    drag(field, { y0: 30, dy: 300 })
    expect(onClose).toHaveBeenCalledTimes(1)
    await userEvent.type(field, '12')
    expect(field).toHaveFocus()
    drag(field, { y0: 30, dy: 300 })
    expect(onClose).toHaveBeenCalledTimes(1)
    // Ушли с поля — снова можно тянуть и за него
    field.blur()
    drag(field, { y0: 30, dy: 300 })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  test('в Telegram, пока лист открыт, свайп вниз — листу, а не окну приложения', () => {
    const disableVerticalSwipes = vi.fn()
    const enableVerticalSwipes = vi.fn()
    window.Telegram = { WebApp: { initData: 'signed', ready() {}, expand() {}, isVerticalSwipesEnabled: true, disableVerticalSwipes, enableVerticalSwipes } } as unknown as typeof window.Telegram
    try {
      const { unmount } = render(<Sheet onClose={() => {}} />)
      expect(disableVerticalSwipes).toHaveBeenCalledTimes(1)
      expect(enableVerticalSwipes).not.toHaveBeenCalled()
      unmount()
      expect(enableVerticalSwipes).toHaveBeenCalledTimes(1)
    } finally {
      delete window.Telegram
    }
  })
})

const phone = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} }))

describe('подключено в листах', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('календарь месяца в расписании: потянули вниз — закрыт', () => {
    const onClose = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MonthSheet date="2026-11-11" today="2026-11-11" doctorIds={[]} onPick={() => {}} onClose={onClose} />
      </QueryClientProvider>,
    )
    drag(screen.getByRole('dialog', { name: 'Выбрать день' }), { dy: 300 })
    expect(onClose).toHaveBeenCalled()
  })

  test('Select на телефоне: лист закрывается свайпом вниз, выбор не меняется', async () => {
    phone()
    const onChange = vi.fn()
    render(<Select aria-label="Врач" value="1" onChange={onChange}><option value="1">Асанов</option><option value="2">Бекова</option></Select>)
    await userEvent.click(screen.getByRole('combobox'))
    const sheet = screen.getByRole('listbox').closest('.ui-select-pop')!
    expect(sheet).toHaveClass('sheet')
    drag(sheet, { dy: 300 })
    // Без «Уменьшения движения» лист сперва уезжает вниз (180 мс), потом закрывается
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    expect(onChange).not.toHaveBeenCalled()
  })

  test('подтверждение на телефоне: свайп вниз — как «Отмена»', async () => {
    phone()
    const answers: boolean[] = []
    render(<><ConfirmHost /><button type="button" onClick={() => void ask('Удалить запись?').then((ok) => answers.push(ok))}>Действие</button></>)
    await userEvent.click(screen.getByRole('button', { name: 'Действие' }))
    drag(screen.getByRole('alertdialog'), { dy: 300 })
    await waitFor(() => expect(answers).toEqual([false]))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  function Due() {
    const [value, setValue] = useState('2026-11-20')
    return <><label className="field"><span>Срок</span><DateInput value={value} onChange={(e) => setValue(e.target.value)} /></label><output>{value}</output></>
  }

  test('календарь: за поле «ДД.ММ.ГГГГ» тоже тянут вниз; сверху — подпись поля и «✕»', async () => {
    phone()
    render(<Due />)
    await userEvent.click(screen.getByRole('button', { name: /Срок/ }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByText('Срок')).toBeInTheDocument()
    drag(within(sheet).getByRole('textbox'), { y0: 90, dy: 300 })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent('2026-11-20')
    await userEvent.click(screen.getByRole('button', { name: /Срок/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('календарь: месяц листают пальцем — влево следующий, вправо предыдущий', async () => {
    phone()
    render(<Due />)
    await userEvent.click(screen.getByRole('button', { name: /Срок/ }))
    const day = () => screen.getByRole('button', { name: /^вс, 15|^пт, 15|^вт, 15/ })
    drag(day(), { x: 300, y0: 200, dx: -120, dy: 10 })
    expect(screen.getByRole('button', { name: /^Декабрь 2026/ })).toBeInTheDocument()
    drag(day(), { x: 100, y0: 200, dx: 120, dy: 0 })
    expect(screen.getByRole('button', { name: /^Ноябрь 2026/ })).toBeInTheDocument()
    // Чуть вбок, но больше вниз — месяц не листаем
    drag(day(), { x: 100, y0: 200, dx: 60, dy: 60 })
    expect(screen.getByRole('button', { name: /^Ноябрь 2026/ })).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  test('список в атласе на телефоне — тоже лист: потянули вниз — закрыт, выбор прежний', async () => {
    phone()
    const onChange = vi.fn()
    render(<AtlasMenu label="Схема" value="a" onChange={onChange} options={[{ id: 'a', text: 'Прикус' }, { id: 'b', text: 'Каналы' }]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Схема: Прикус' }))
    drag(screen.getByRole('option', { name: 'Каналы' }), { y0: 100, dy: 300 })
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    expect(onChange).not.toHaveBeenCalled()
  })

  test('фото на весь экран: вниз — закрыть, вбок — следующее', async () => {
    const onClose = vi.fn()
    const onIndex = vi.fn()
    render(<PhotoLightbox photos={[{ id: 1, url: '/1.jpg' }, { id: 2, url: '/2.jpg' }]} index={0} onIndex={onIndex} onClose={onClose} lang="ru" />)
    drag(screen.getByRole('img'), { x: 300, y0: 300, dx: -120, dy: 20 })
    expect(onIndex).toHaveBeenCalledWith(1)
    onIndex.mockClear()
    drag(screen.getByRole('img'), { x: 200, y0: 200, dx: 60, dy: 300 })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onIndex).not.toHaveBeenCalled()
  })
})
