import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'

import { createQueryClient } from '../api/queryClient'
import { SterilizationLabels } from './SterilizationLabels'

const cycle = { id: 41, doneAt: '2026-12-22T08:30:00Z', device: 'Автоклав 1', kit: 'Набор для осмотра, 2 шт.', temperatureC: 134, minutes: 20, passed: true }

function show() {
  render(<QueryClientProvider client={createQueryClient()}><SterilizationLabels cycle={cycle} onClose={() => {}} /></QueryClientProvider>)
}

test('наклейки: набор, дата, «Годен до» = цикл + срок, режим и номер цикла; копий столько, сколько просили', async () => {
  localStorage.removeItem('tish.sterilization.shelfDays')
  show()
  expect(screen.getAllByText('Набор для осмотра, 2 шт.')).toHaveLength(6)
  // 22.12.2026 14:30 по Бишкеку; срок по умолчанию 3 суток
  expect(screen.getAllByText('Стерилизовано: 22.12.2026 14:30')).toHaveLength(6)
  expect(screen.getAllByText('Годен до: 25.12.2026')).toHaveLength(6)
  expect(screen.getAllByText('Автоклав 1 · 134 °C · 20 мин · цикл № 41')).toHaveLength(6)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '20' }))
  expect(screen.getAllByText('Годен до: 11.01.2027')).toHaveLength(6)
  const copies = screen.getByRole('textbox', { name: 'Копий' })
  fireEvent.change(copies, { target: { value: '2' } })
  expect(screen.getAllByText('Набор для осмотра, 2 шт.')).toHaveLength(2)
})
