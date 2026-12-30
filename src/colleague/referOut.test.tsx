import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'

import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const NOTE = { note: 'Лечение: Пройдены каналы', editable: true, sectionsOn: true, sections: { treatment: 'Пройдены каналы', diagnosisCodes: [{ code: 'K04.0', title: 'Пульпит', tooth: 36 }] } }

async function openCard() {
  const a = appointment(41, 1, '10:00', 'Нурлан Т.', { status: 'DONE', serviceName: 'Лечение каналов' })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [a] : [])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json([a])),
    http.get('*/api/appointments/41/note', () => HttpResponse.json(NOTE)),
    http.get('*/api/patients/:id/notes', () => HttpResponse.json([{ appointmentId: 41, startAt: a.startAt, ...NOTE }])),
    http.get('*/api/patients/:id/files', () => HttpResponse.json([{ id: 7, kind: 'XRAY', caption: '36 до лечения', takenOn: '2026-11-11', contentType: 'image/jpeg', createdAt: '2026-11-11T05:00:00Z' }])),
    http.get('*/api/patients/:id/files/7', () => new HttpResponse(new Uint8Array([1, 2, 3]).buffer, { headers: { 'Content-Type': 'image/jpeg' } })),
    http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({ items: [{ questionId: 1, code: 'ALLERGY', title: 'Аллергия?', label: 'Аллергия', kind: 'YES_NO', alert: true, yes: true, text: 'лидокаин' }] })),
  )
  vi.stubGlobal('print', vi.fn())
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Нурлан Т\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await within(panel).findByRole('form', { name: 'Заметка о приёме' })
  return panel
}

async function menu(panel: HTMLElement, item: RegExp) {
  await userEvent.click(within(panel).getByRole('button', { name: 'Ещё действия' }))
  await userEvent.click(screen.getByRole('menuitem', { name: item }))
}

test('«Направить к коллеге»: диагноз, лечение и снимок уже на месте; проверка сложности — причиной; лист с аллергией; строка — в заметку', async () => {
  const panel = await openCard()
  await menu(panel, /^Направить к коллеге/)
  await screen.findByRole('group', { name: 'К кому' })
  const form = screen.getByRole('dialog', { name: 'Направить к коллеге' })
  expect(within(form).getByLabelText('Диагноз')).toHaveValue('K04.0 Пульпит')
  expect(within(form).getByLabelText('Что уже сделано')).toHaveValue('Пройдены каналы')
  expect(within(form).getByRole('button', { name: /^Снимок: 36 до лечения/ })).toHaveAttribute('aria-pressed', 'true')
  const ready = within(form).getByRole('button', { name: 'Готово — открыть лист' })
  expect(ready).toBeDisabled()
  await userEvent.click(within(form).getByRole('button', { name: /^Лечить самому или направить/ }))
  await userEvent.click(within(form).getByRole('button', { name: 'не видны' }))
  expect(within(form).getByRole('status')).toHaveTextContent('Лучше направить')
  expect(within(form).getByLabelText('Почему направляете')).toHaveValue('каналы на снимке: не видны')
  await userEvent.click(within(form).getByRole('button', { name: 'Лечение каналов' }))
  await userEvent.click(ready)
  const paper = await screen.findByRole('dialog', { name: 'Печать: Направление' })
  expect(await within(paper).findByText('Аллергия: лидокаин')).toBeInTheDocument()
  expect(await within(paper).findByRole('img', { name: /36 до лечения/ })).toHaveAttribute('src', expect.stringMatching(/^data:/))
  await userEvent.click(within(paper).getByRole('button', { name: 'Добавить в заметку' }))
  expect(within(paper).getByRole('button', { name: /В заметке приёма/ })).toBeDisabled()
  expect(within(panel).getByDisplayValue(/^Направление: эндодонтист, зуб 36 — Лечение каналов$/)).toBeInTheDocument()
})

test('«Показать пациенту» → осложнение: слайды без имени, под последним — строка в черновик заметки, сама не сохраняется', async () => {
  const saved = vi.fn()
  server.use(http.put('*/api/appointments/41/note', () => { saved(); return HttpResponse.json(NOTE) }))
  const panel = await openCard()
  await menu(panel, /^Показать пациенту/)
  await userEvent.click(within(panel).getByRole('combobox', { name: 'Тема презентации' }))
  await userEvent.click(await screen.findByRole('option', { name: /Кончик инструмента остался в канале/ }))
  await userEvent.click(within(panel).getByRole('button', { name: 'Показать' }))
  const slides = await screen.findByRole('dialog', { name: 'Кончик инструмента остался в канале' })
  expect(within(slides).getByRole('img', { name: 'Кончик тонкого инструмента остался в канале зуба' })).toBeInTheDocument()
  expect(within(slides).queryByText(/Нурлан/)).toBeNull()
  await userEvent.keyboard('{End}')
  await userEvent.click(within(slides).getByRole('button', { name: 'Врачу: добавить в заметку' }))
  await userEvent.click(within(slides).getByRole('button', { name: 'Закрыть' }))
  expect(within(panel).getByDisplayValue(/^Пациенту объяснено: в канале остался фрагмент инструмента/)).toBeInTheDocument()
  expect(saved).not.toHaveBeenCalled()
})
