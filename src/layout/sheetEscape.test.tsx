import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'

import { Sheet } from './Sheet'

/** Кнопка в окне сменяется другой (как «Собрать PDF» → «Скачать PDF»): фокус уходит на body. */
function Swap({ onClose }: { onClose: () => void }) {
  const [built, setBuilt] = useState(false)
  return (
    <Sheet label="Отчёт" title="Отчёт" onClose={onClose}>
      {built ? <button type="button">Скачать</button> : <button type="button" onClick={() => setBuilt(true)}>Собрать</button>}
    </Sheet>
  )
}

test('Esc закрывает окно и когда фокус ушёл на body (кнопку под фокусом сменила другая)', () => {
  const onClose = vi.fn()
  render(<Swap onClose={onClose} />)
  const build = screen.getByRole('button', { name: 'Собрать' })
  build.focus()
  fireEvent.click(build)
  expect(screen.getByRole('button', { name: 'Скачать' })).toBeInTheDocument()
  // В «Отчёте о зубах» кнопку под фокусом React убирает, и браузер отдаёт фокус body — здесь снимаем фокус сами
  ;(document.activeElement as HTMLElement).blur()
  expect(document.activeElement).toBe(document.body)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)
})

test('два окна одно над другим: Esc без фокуса закрывает только верхнее', () => {
  const lower = vi.fn()
  const upper = vi.fn()
  render(<><Sheet label="Нижнее" onClose={lower}><p>1</p></Sheet><Sheet label="Верхнее" onClose={upper}><p>2</p></Sheet></>)
  ;(document.activeElement as HTMLElement | null)?.blur()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(upper).toHaveBeenCalledTimes(1)
  expect(lower).not.toHaveBeenCalled()
})

test('в окне есть введённое (dirty): Esc и ✕ сначала спрашивают; без правок закрывают сразу', () => {
  const onClose = vi.fn()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const { rerender } = render(<Sheet label="Форма" title="Форма" dirty onClose={onClose}><p>1</p></Sheet>)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
  expect(ask).toHaveBeenCalledTimes(2)
  expect(onClose).not.toHaveBeenCalled()

  ask.mockReturnValue(true)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)

  ask.mockClear()
  rerender(<Sheet label="Форма" title="Форма" onClose={onClose}><p>1</p></Sheet>)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(ask).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledTimes(2)
  ask.mockRestore()
})
