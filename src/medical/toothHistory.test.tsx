import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { ToothPage } from '../site/ToothPage'
import { server } from '../test/server'
import { ToothHistoryButton } from './ToothHistory'
import { historyLine } from './toothHistoryText'

/** «История зуба» (V340 бэкенда): хронология, доказательства, «Показать пациенту», страница /t. Пациенты и врачи вымышленные. */
const CARD: Schemas['ToothHistoryCard'] = {
  number: 36,
  firstVisit: { appointmentId: 8, startAt: '2026-01-12T04:00:00Z', doctorName: 'Иванова', marked: true },
  events: [
    {
      kind: 'VISIT', at: '2026-01-12T04:00:00Z', appointmentId: 8, firstVisit: true, doctorName: 'Иванова', authorName: 'Иванова',
      state: 'FILLING', surfaces: ['O'], endo: 'NONE', canals: [], note: 'край подтекает', services: [],
      money: { chargeSom: 1500, paidSom: 1500, debtSom: 0, receiptNumber: 12 },
      files: [{ id: 41, kind: 'XRAY', caption: '36 до лечения', day: '2026-01-12' }],
    },
    {
      kind: 'CHART', at: '2026-02-01T06:00:00Z', firstVisit: false, authorName: 'Руководитель', state: 'FILLING', surfaces: ['M', 'O'],
      endo: 'NONE', canals: [], services: [], files: [],
    },
    {
      kind: 'VISIT', at: '2026-03-02T05:00:00Z', appointmentId: 9, firstVisit: false, doctorName: 'Петров', authorName: 'Петров',
      state: 'TREATING', surfaces: [], endo: 'PULP_REMOVED', canals: [], services: ['Лечение пульпита'], files: [],
      money: { chargeSom: 3500, paidSom: 2000, debtSom: 1500 },
    },
  ],
  files: [{ id: 42, kind: 'XRAY', caption: 'Контроль 36', day: '2026-05-20' }],
}

const VIEW: Schemas['ToothHistoryPatientView'] = {
  clinic: 'Стоматология «Тест»', number: 36,
  items: [
    { kind: 'VISIT', at: '2026-01-12T04:00:00Z', firstVisit: true, doctorName: 'Иванова', state: 'FILLING', surfaces: ['O'], endo: 'NONE', services: [] },
    { kind: 'VISIT', at: '2026-03-02T05:00:00Z', firstVisit: false, doctorName: 'Петров', state: 'TREATING', surfaces: [], endo: 'PULP_REMOVED', services: ['Лечение пульпита'], paidSom: 2000 },
  ],
}

function renderButton() {
  render(
    <QueryClientProvider client={createQueryClient({ queries: { retry: false } })}>
      <ToothHistoryButton patientId={5} number={36} phone="996555000001" />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

test('строка истории словами — как в задаче врача, без «было до нас»', () => {
  expect(historyLine(36, { ...VIEW.items[0]! })).toBe('12.01.2026 · Первичный осмотр — пломба (О) — д-р Иванова')
  expect(historyLine(36, { ...VIEW.items[1]! })).toBe('02.03.2026 · Лечение пульпита — д-р Петров')
  expect(historyLine(36, { kind: 'CHART', at: '2026-02-01T06:00:00Z', firstVisit: false, state: 'CROWN', surfaces: [], endo: 'NONE', doctorName: 'Руководитель' }))
    .toBe('01.02.2026 · В карте отмечено: коронка — отметил(а) Руководитель')
  expect(historyLine(36, { kind: 'VISIT', at: '2026-04-02T05:00:00Z', firstVisit: false, state: 'FILLING', surfaces: ['M', 'O'], endo: 'NONE' }))
    .toBe('02.04.2026 · Приём — пломба (МО)')
})

test('история зуба: крупная дата, чем занимались — жирно, ниже врач, оплата, квитанция и снимки', async () => {
  server.use(http.get('*/api/patients/5/teeth/36/history', () => HttpResponse.json(CARD)))
  renderButton()
  await userEvent.click(screen.getByRole('button', { name: /История зуба 36/ }))
  const block = await screen.findByRole('region', { name: 'История зуба 36' })
  const items = within(block).getAllByRole('listitem').filter((li) => li.parentElement?.classList.contains('tooth-history-list'))
  expect(items).toHaveLength(3)
  expect(items[0]!.querySelector('.th-date')).toHaveTextContent('12.01.2026')
  expect(items[0]!.querySelector('.th-what')).toHaveTextContent('Первичный осмотр — пломба (О)')
  expect(items[0]).toHaveTextContent('д-р Иванова')
  expect(items[0]).toHaveTextContent('Заметка врача: край подтекает')
  expect(items[0]).toHaveTextContent('Оплачено 1 500 сом')
  expect(items[0]).toHaveTextContent('Квитанция № 000012')
  expect(within(items[0]!).getByRole('button', { name: 'Открыть: 36 до лечения от 12.01.2026' })).toBeInTheDocument()
  expect(items[1]!.querySelector('.th-what')).toHaveTextContent('В карте отмечено: пломба (МО)')
  expect(items[1]).toHaveTextContent('отметил(а) Руководитель')
  expect(items[2]!.querySelector('.th-what')).toHaveTextContent('Лечение пульпита')
  expect(items[2]).toHaveTextContent('д-р Петров · зуб: лечится, пульпа удалена')
  expect(items[2]).toHaveTextContent('долг 1 500 сом')
  expect(block).not.toHaveTextContent(/до нас|не у нас|уже стоял/)
  expect(within(block).getByRole('button', { name: 'Открыть: Контроль 36 от 20.05.2026' })).toBeInTheDocument()
})

test('«Показать пациенту»: крупно, без заметок врача; ссылка QR и «Отозвать ссылки»', async () => {
  let linked = 0
  let revoked = 0
  server.use(
    http.get('*/api/patients/5/teeth/36/history', () => HttpResponse.json(CARD)),
    http.get('*/api/patients/5/teeth/36/history/patient', () => HttpResponse.json(VIEW)),
    http.post('*/api/patients/5/teeth/36/history/link', () => {
      linked++
      return HttpResponse.json({ url: `https://tish.kg/t#${'a'.repeat(43)}`, text: 'История зуба 36 — ссылка', expiresAt: '2027-01-06T10:00:00Z' } satisfies Schemas['ToothHistoryLink'])
    }),
    http.delete('*/api/patients/5/teeth/36/history/link', () => {
      revoked++
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderButton()
  await userEvent.click(screen.getByRole('button', { name: /История зуба 36/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Показать пациенту' }))
  const dialog = await screen.findByRole('dialog', { name: 'История зуба 36 — для пациента' })
  const story = await within(dialog).findByRole('article', { name: 'История зуба 36' })
  expect(story).toHaveTextContent('Стоматология «Тест»')
  expect(story).toHaveTextContent('Первичный осмотр — пломба (О)')
  expect(story).toHaveTextContent('Лечение пульпита')
  expect(story).not.toHaveTextContent(/до нас|не у нас/)
  expect(story).toHaveTextContent('Оплачено 2 000 сом')
  expect(dialog).not.toHaveTextContent('край подтекает')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Показать QR' }))
  expect(await within(dialog).findByText(/Ссылка действует до 06\.01\.2027/)).toBeInTheDocument()
  expect(linked).toBe(1)
  await userEvent.click(within(dialog).getByRole('button', { name: '← К истории' }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Отозвать ссылки' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Отозвать все ссылки'))
  await waitFor(() => expect(revoked).toBe(1))
  await userEvent.click(within(dialog).getByRole('button', { name: '✕ Закрыть' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('/t#<секрет>: история зуба без имени пациента; устаревшая ссылка — «Ссылка устарела»', async () => {
  const token = 't'.repeat(43)
  window.history.replaceState(null, '', `/t#${token}`)
  server.use(http.get(`*/web/t/${token}`, () => HttpResponse.json({ ...VIEW, expiresAt: '2027-01-06T10:00:00Z' })))
  render(<ToothPage />)
  const story = await screen.findByRole('article', { name: 'История зуба 36' })
  expect(story).toHaveTextContent('12.01.2026')
  expect(story).toHaveTextContent('д-р Иванова')
  expect(screen.getByText('Ссылка действует до 06.01.2027.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Распечатать или сохранить PDF' })).toBeInTheDocument()
})

test('/t: зуб «сейчас» — схема (в jsdom нет WebGL) и шаги «Как лечили» списком; без now — только история', async () => {
  const token = 'v'.repeat(43)
  window.history.replaceState(null, '', `/t#${token}`)
  const now: Schemas['ToothHistoryPatientNow'] = { state: 'CROWN', surfaces: [], endo: 'CANALS_FILLED' }
  server.use(http.get(`*/web/t/${token}`, () => HttpResponse.json({ ...VIEW, now })))
  render(<ToothPage />)
  const stage = await screen.findByRole('region', { name: 'Зуб 36 в 3D' })
  expect(within(stage).getByRole('heading', { name: 'Ваш зуб 36' })).toBeInTheDocument()
  expect(within(stage).getByRole('list', { name: 'Что на зубе' })).toHaveTextContent('Коронка')
  expect(screen.getByRole('heading', { name: 'Что делали' })).toBeInTheDocument()
  expect(screen.getAllByText(/Надели коронку/)).toHaveLength(1)
  expect(screen.queryByText(/Почему удаляют/)).not.toBeInTheDocument()
})

test('/t: зуб мудрости удалён — «Зуб удалили» и «Почему удаляют зуб мудрости»; у коронки такого блока нет', async () => {
  const token = 'w'.repeat(43)
  window.history.replaceState(null, '', `/t#${token}`)
  const now: Schemas['ToothHistoryPatientNow'] = { state: 'MISSING', surfaces: [], endo: 'NONE' }
  server.use(http.get(`*/web/t/${token}`, () => HttpResponse.json({ ...VIEW, number: 48, now })))
  render(<ToothPage />)
  await screen.findByRole('region', { name: 'Зуб 48 в 3D' })
  expect(screen.getByText('Зуб удалили — на его месте остался только контур')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Почему удаляют зуб мудрости' })).toHaveTextContent('Растёт криво')
})

test('/t: неизвестная ссылка', async () => {
  const token = 'u'.repeat(43)
  window.history.replaceState(null, '', `/t#${token}`)
  server.use(http.get(`*/web/t/${token}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<ToothPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела')
})
