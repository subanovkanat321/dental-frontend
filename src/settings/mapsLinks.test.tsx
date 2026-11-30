import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/** «Привлечение пациентов → Запись из 2ГИС и Google Карт» (п. 10): ссылки с меткой канала, «Скопировать», инструкция. */
afterEach(() => {
  window.location.hash = ''
})

test('ссылки записи для 2ГИС и Google Карт с меткой канала и инструкцией; «Скопировать» кладёт ссылку в буфер', async () => {
  window.location.hash = '/settings/maps'
  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, clinic: { ...me.clinic, code: 'abc123' } })))
  const user = userEvent.setup()
  renderApp()
  const twogis = await screen.findByRole('region', { name: '🗺 2ГИС' })
  const origin = window.location.origin
  expect(within(twogis).getByRole('link', { name: `${origin}/c/abc123?from=2gis` })).toBeInTheDocument()
  expect(twogis).toHaveTextContent('«Кнопки» → «Запись онлайн»')
  const gmaps = screen.getByRole('region', { name: '📍 Google Карты' })
  expect(within(gmaps).getByRole('link', { name: `${origin}/c/abc123?from=gmaps` })).toBeInTheDocument()
  expect(gmaps).toHaveTextContent('«Ссылка для записи»')
  await user.click(within(gmaps).getByRole('button', { name: 'Скопировать ссылку: 📍 Google Карты' }))
  expect(await within(gmaps).findByRole('status')).toHaveTextContent('Ссылка скопирована')
  await expect(navigator.clipboard.readText()).resolves.toBe(`${origin}/c/abc123?from=gmaps`)
})
