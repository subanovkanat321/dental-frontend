import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// Пациенты, работы и лаборатории вымышленные
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

/** Приём состоялся: есть прошлая заметка и план (продолжение лечения), на этот приём пришла работа техника, а расход на неё — отдельно. */
function backend(status: Schemas['AppointmentView']['status'] = 'DONE', doctorId = 1) {
  const done = appointment(10, doctorId, '00:05', 'Бакыт М.', { status, version: 1 })
  const crown: Schemas['LabOrderView'] = {
    id: 1, patientId: 10, patientName: 'Бакыт М.', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Лаб',
    kind: 'CROWN', teeth: '36', work: 'Коронка 36', sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'READY', reworkCount: 0, unread: 0, overdue: false,
    paid: false, canMoney: true, canDelete: true, createdAt: '2026-11-04T05:00:00Z', fittingAppointmentId: 10,
    number: 1, patientCode: 'П-0001', works: [],
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === String(doctorId) ? [done] : [])),
    http.get('*/api/patients/:id/notes', () => HttpResponse.json([{ appointmentId: 7, startAt: ago(7), note: 'Удалили нерв 36', doctorName: 'Айгерим', editable: true }])),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json([{ id: 2, tooth: 36, title: 'Коронка', stage: 1 }])),
    http.get('*/api/patients/:id/expenses', () => HttpResponse.json([{ id: 3, spentOn: '2026-11-04', amountSom: 4500, category: 'Зуботехническая лаборатория', doctorId: 1, patientId: 10 }])),
    http.get('*/api/lab-orders', () => HttpResponse.json([crown])),
  )
}

async function visitSection() {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const visit = within(panel).getByRole('region', { name: 'Приём' })
  // Ждём блоки, что приходят с сервера позже остальных
  await within(visit).findByRole('region', { name: 'Продолжение лечения' })
  await within(within(visit).getByRole('region', { name: 'Лаборатория' })).findByText(/Коронка 36 — пришла/)
  return { panel, visit }
}

test('карточка приёма (состоялся): «Приём» по частоте — продолжение, заметка, «Зубы и медкарта» (план и снимки — внутри), материалы, техник', async () => {
  backend()
  const { visit } = await visitSection()
  const order = ['Продолжение лечения', 'Заметка о приёме', 'Зубы этого приёма',
    'Материалы на приёме', 'Лаборатория']
  const blocks = Array.from(visit.querySelectorAll<HTMLElement>('[aria-label]'))
    .map((el) => el.getAttribute('aria-label')!)
    .filter((name, i, all) => order.includes(name) && all.indexOf(name) === i)
  expect(blocks).toEqual(order)
})

test('«Лаборатория» — в «Приёме», без «Ещё»: заказы приёма, одна кнопка «＋ Заказ в лабораторию», прежний расход — строкой', async () => {
  backend()
  const { panel, visit } = await visitSection()
  const fold = within(visit).getByRole('region', { name: 'Лаборатория' })
  expect(await within(fold).findByText(/без заказа 4\s500 сом/)).toBeInTheDocument()
  await userEvent.click(within(fold).getByRole('button', { name: /^Лаборатория/ }))
  expect(within(within(fold).getByRole('list', { name: 'Заказы в лабораторию' })).getByRole('button', { name: 'Открыть заказ: Коронка 36' })).toHaveTextContent('Коронка 36Готово Дент-Лаб')
  expect(within(fold).getByRole('list', { name: 'Расходы, записанные раньше' })).toHaveTextContent(/4 500 сом Зуботехническая лаборатория\s*4 нояб/)
  expect(within(panel).queryByRole('button', { name: /^Ещё$|^Ещё ·/ })).toBeNull()
  expect(within(panel).getAllByRole('button', { name: /аказ в лабораторию/ }).map((b) => b.textContent)).toEqual(['＋ Заказ в лабораторию'])
  // Расход со статьями — только в «Кассе»; второго входа в «⋯» нет
  expect(within(panel).queryByRole('button', { name: /расход/i })).toBeNull()
  await userEvent.click(within(panel).getAllByRole('button', { name: 'Ещё действия' })[0]!)
  expect(await screen.findByRole('menuitem', { name: /^Новая задача/ })).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: /лабораторию/ })).toBeNull()
})

test('расход техника виден уже во время приёма, не только после «состоялся»', async () => {
  backend('SCHEDULED')
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const visit = within(panel).getByRole('region', { name: 'Приём' })
  expect(within(visit).getByRole('region', { name: 'Материалы на приёме' })).toBeInTheDocument()
  const fold = within(visit).getByRole('region', { name: 'Лаборатория' })
  expect(await within(fold).findByText(/4\s500 сом/)).toBeInTheDocument()
})

test('руководитель на чужом приёме: «Приём» свёрнут в одну строку, раскрывается по нажатию (2026-12-11)', async () => {
  // Руководитель Айгерим (сама врач, id 1) открывает приём Дастана (id 2)
  backend('DONE', 2)
  localStorage.setItem('crm.schedule.view.v2', 'all')
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const visit = within(panel).getByRole('region', { name: 'Приём' })
  const head = within(visit).getByRole('button', { name: /^Приём/ })
  expect(head).toHaveTextContent(/ведёт/)
  expect(within(visit).queryByRole('region', { name: 'Заметка о приёме' })).toBeNull()
  expect(within(visit).queryByRole('region', { name: 'Материалы на приёме' })).toBeNull()
  await userEvent.click(head)
  expect(await within(visit).findByRole('region', { name: 'Материалы на приёме' })).toBeInTheDocument()
  expect(await within(visit).findByRole('region', { name: 'Продолжение лечения' })).toBeInTheDocument()
})

test('врач этого приёма (и руководитель) — «Приём» не свёрнут', async () => {
  backend('DONE')
  const { visit } = await visitSection()
  expect(within(visit).queryByRole('button', { name: /^Приём/ })).toBeNull()
  expect(within(visit).getByRole('region', { name: 'Материалы на приёме' })).toBeInTheDocument()
})

test('руководитель на чужом приёме, который ещё не начался: в «Приёме» — строка «Медкарта», не пусто (2026-12-15)', async () => {
  // Заявка к Дастану (id 2): заметки и зубов приёма ещё нет, прошлых заметок и плана тоже — раньше блок раскрывался пустым
  backend('REQUESTED', 2)
  server.use(
    http.get('*/api/patients/:id/notes', () => HttpResponse.json([])),
    http.get('*/api/patients/:id/plan', () => HttpResponse.json([])),
  )
  localStorage.setItem('crm.schedule.view.v2', 'all')
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  const visit = within(panel).getByRole('region', { name: 'Приём' })
  await userEvent.click(within(visit).getByRole('button', { name: /^Приём/ }))
  await userEvent.click(within(visit).getByRole('button', { name: /Медкарта: зубы, план, снимки/ }))
  expect(await screen.findByRole('heading', { name: /Медкарта · Бакыт М\./ })).toBeInTheDocument()
})
