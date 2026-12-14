import { screen } from '@testing-library/react'
import { expect } from 'vitest'

/** /start: форма регистрации видна сразу, под поиском «Найдите свою клинику» — не нашли, заполняют вручную. */
export async function manualForm(): Promise<HTMLElement> {
  expect(await screen.findByText('Не нашли свою клинику? Заполните вручную ниже — это займёт минуту.')).toBeInTheDocument()
  return screen.findByRole('form', { name: 'Регистрация клиники' })
}
