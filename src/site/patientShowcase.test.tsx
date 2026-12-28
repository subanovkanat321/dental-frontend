import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

const loaded = vi.hoisted(() => ({ only: null as readonly string[] | null | undefined }))
vi.mock('./Atlas3dShowcase', () => ({
  default: ({ only }: { only?: readonly string[] }) => { loaded.only = only; return <p>живое 3D</p> },
}))

import { PatientShowcase } from './PatientShowcase'

test('«Что видит пациент»: девять макетов с пометкой «Пример» — семья и приём первыми; 3D грузится только по «Посмотреть в 3D»', async () => {
  render(<PatientShowcase />)
  expect(screen.getByRole('heading', { name: 'Своё лечение — наглядно' })).toBeInTheDocument()
  expect(screen.getAllByText('Пример')).toHaveLength(9)
  expect(screen.getAllByRole('listitem').slice(0, 2).map((li) => li.querySelector('strong')?.textContent)).toEqual(['Вся семья — в одном кабинете', 'Приём — под рукой'])
  expect(screen.getByText('Отчёт о зубах (PDF)')).toBeInTheDocument()
  expect(screen.getByText('План лечения с ценами')).toBeInTheDocument()
  expect(screen.getByText('Документы листом')).toBeInTheDocument()
  expect(screen.getByText('Вся челюсть: что вылечено и что в плане')).toBeInTheDocument()
  expect(loaded.only).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /Посмотреть в 3D/ }))
  expect(await screen.findByText('живое 3D')).toBeInTheDocument()
  expect(loaded.only).toEqual(['implant', 'endo'])
})

test('по-кыргызски и без своего заголовка (bare) — подпись области для чтения с экрана', () => {
  render(<PatientShowcase lang="ky" bare />)
  expect(screen.queryByRole('heading')).toBeNull()
  expect(screen.getByRole('region', { name: 'Бейтап эмнени көрөт' })).toBeInTheDocument()
  expect(screen.getAllByText('Үлгү')).toHaveLength(9)
})
