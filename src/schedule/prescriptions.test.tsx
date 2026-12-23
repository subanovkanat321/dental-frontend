import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment } from '../test/fixtures'
import { server } from '../test/server'
import { VisitPrescriptions } from './VisitPrescriptions'

type Read = Schemas['VisitPrescriptionsRead']

const visit = appointment(10, 2, '10:00', 'Вымышленный П.', { status: 'DONE', patient: { id: 10, fullName: 'Вымышленный П.', phone: '996555000111', telegram: false } })

function renderRx(read: Read | 403) {
  let saved: unknown = null
  server.use(
    http.get('*/api/appointments/:id/prescriptions', () => read === 403
      ? HttpResponse.json({ detail: 'Нет доступа' }, { status: 403 })
      : HttpResponse.json(read)),
    http.put('*/api/appointments/:id/prescriptions', async ({ request }) => {
      saved = await request.json()
      const body = saved as Schemas['VisitPrescriptionControllerSave']
      return HttpResponse.json({ items: body.items, updatedBy: 'Врач Тестов', editable: true } satisfies Read)
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><VisitPrescriptions appointment={visit} /></QueryClientProvider>)
  return () => saved
}

test('врач добавляет назначения шаблоном и вручную — на сервер уходит список без пустых строк', async () => {
  const saved = renderRx({ items: [], editable: true })
  await userEvent.click(await screen.findByRole('button', { name: /Назначения/ }))
  await userEvent.click(screen.getByRole('button', { name: '＋ Добавить назначение' }))
  const form = screen.getByRole('form', { name: 'Назначения к приёму' })
  await userEvent.click(within(form).getByRole('button', { name: '＋ Обезболивающее' }))
  await userEvent.click(within(form).getByRole('button', { name: '＋ Ещё строка' }))
  const rows = within(form).getAllByRole('group', { name: /^Назначение \d/ })
  expect(rows).toHaveLength(2)
  await userEvent.type(within(rows[1]!).getByLabelText('Препарат'), 'Тестомицин')
  await userEvent.type(within(rows[1]!).getByLabelText('Дней'), '5д')
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText(/Тестомицин — 5 дн\./)).toBeInTheDocument()
  expect(saved()).toEqual({ items: [
    { drug: 'Ибупрофен', dose: '400 мг', how: 'при боли, после еды, не чаще 3 раз в день', days: 3 },
    { drug: 'Тестомицин', days: 5 },
  ] })
  expect(screen.getByRole('button', { name: '🖨 Распечатать назначения' })).toBeInTheDocument()
})

test('другой врач — только читает и печатает лист; регистратуре (403) блока нет', async () => {
  renderRx({ items: [{ drug: 'Тестомицин', dose: '500 мг', how: 'после еды', days: 5 }], updatedBy: 'Врач Тестов', editable: false })
  await userEvent.click(await screen.findByRole('button', { name: /Назначения/ }))
  expect(screen.getByText('Тестомицин 500 мг — после еды · 5 дн.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '🖨 Распечатать назначения' }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: Назначения' })
  expect(within(sheet).getByRole('table')).toHaveTextContent('Тестомицин500 мгпосле еды5')
  expect(sheet).toHaveTextContent('Врач: Врач Тестов')
})

test('регистратура: сервер ответил 403 — блока назначений нет', async () => {
  renderRx(403)
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('region', { name: 'Назначения' })).not.toBeInTheDocument()
})

test('аллергия пациента на пенициллин: «＋ Антибиотик» (амоксициллин) — красная строка до «Сохранить»', async () => {
  server.use(http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({
    items: [{ questionId: 1, code: 'ALLERGY', title: 'Аллергия', alert: true, yes: true, text: 'пенициллин' }],
  } as Schemas['AnamnesisView'])))
  renderRx({ items: [], editable: true })
  await userEvent.click(await screen.findByRole('button', { name: /Назначения/ }))
  await userEvent.click(screen.getByRole('button', { name: '＋ Добавить назначение' }))
  const form = screen.getByRole('form', { name: 'Назначения к приёму' })
  expect(within(form).queryByText(/У пациента аллергия/)).not.toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: '＋ Антибиотик' }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('⚠ У пациента аллергия: пенициллин — проверьте препарат: Амоксициллин')
})

test('«📤 Отправить пациенту»: открывается окно отправки назначений листом', async () => {
  renderRx({ items: [{ drug: 'Ибупрофен', dose: '400 мг', days: 3 }], updatedBy: 'Врач Тестов', editable: true })
  // С назначениями раскрывашка уже открыта
  await userEvent.click(await screen.findByRole('button', { name: '📤 Отправить пациенту' }))
  expect(await screen.findByRole('dialog', { name: 'Отправить назначения пациенту' })).toBeInTheDocument()
  expect(screen.getByRole('document', { name: 'Лист: назначения' })).toHaveTextContent('Ибупрофен')
  // Сообщения у назначений нет — и вкладки «Сообщение» нет
  expect(screen.queryByRole('button', { name: '💬 Сообщение' })).not.toBeInTheDocument()
})
