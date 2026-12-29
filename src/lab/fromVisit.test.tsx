import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me } from '../test/fixtures'
import { server } from '../test/server'
import { toothWork, visitWorks } from './fromVisit'
import { SendToTechnician } from './LabSend'
import { telegramShareUrl } from './text'

type Step = Schemas['TreatmentStepView']
type Order = Schemas['LabOrderView']

// Пациенты, врачи и лаборатории — вымышленные
const step = (id: number, tooth: number, title: string, more: Partial<Step> = {}): Step => ({ id, tooth, title, stage: 1, ...more })

test('наряд из приёма: этапы плана с работой техника на зубах приёма — по виду, зубы по порядку', () => {
  const plan = [step(1, 36, 'Коронка металлокерамика'), step(2, 35, 'Коронка цирконий'), step(3, 11, 'Винир E-max'),
    step(4, 16, 'Пломба'), step(5, 46, 'Коронка', { doneAt: '2026-01-01T00:00:00Z', doneAppointmentId: 99 })]
  // Отмечены 36, 35 и 16 — коронки 35, 36; винир 11 не на этом приёме; пломба — не работа техника
  expect(visitWorks(7, [{ number: 36 }, { number: 35 }, { number: 16 }], plan, 'Препарирование')).toEqual([{ kind: 'CROWN', teeth: '35, 36' }])
  // Ничего не отмечено — все такие этапы плана; сделанный на другом приёме — нет
  expect(visitWorks(7, [], plan)).toEqual([{ kind: 'CROWN', teeth: '35, 36' }, { kind: 'VENEER', teeth: '11' }])
  // Этап сделан на этом приёме — тоже в наряд
  expect(visitWorks(99, [{ number: 46 }], plan)).toEqual([{ kind: 'CROWN', teeth: '46' }])
})

test('наряд из приёма без этапов: вид по услуге, зубы — отмеченные; ничего — коронка без зубов', () => {
  expect(visitWorks(7, [{ number: 21 }, { number: 11 }], [], 'Снятие слепков под мост')).toEqual([{ kind: 'BRIDGE', teeth: '11, 21' }])
  expect(visitWorks(7, [], [], null)).toEqual([{ kind: 'CROWN', teeth: '' }])
  expect(toothWork(11, [step(3, 11, 'Винир E-max')])).toEqual({ kind: 'VENEER', teeth: '11' })
  expect(toothWork(26, [])).toEqual({ kind: 'CROWN', teeth: '26' })
})

test('«✈️ В Telegram»: ссылка наряда — параметром url, текст без неё; без ссылки — весь текст', () => {
  const href = telegramShareUrl('Заказ-наряд № 3\nПациент: П-0003\n\nНаряд № 3 — посмотреть и отметить: https://tish.kg/l#x', 'https://tish.kg/l#x')
  const url = new URL(href)
  expect(url.origin + url.pathname).toBe('https://t.me/share/url')
  expect(url.searchParams.get('url')).toBe('https://tish.kg/l#x')
  expect(url.searchParams.get('text')).toBe('Заказ-наряд № 3\nПациент: П-0003')
  expect(new URL(telegramShareUrl('Заказ-наряд № 3')).searchParams.get('url')).toBe('Заказ-наряд № 3')
})

test('заказ-наряд технику: «✈️ В Telegram» и «📄 PDF наряда» — без имени пациента', async () => {
  if (!('createObjectURL' in URL)) Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  let asked = 0
  server.use(http.get('*/api/lab-orders/:id/pdf', () => {
    asked++
    return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'Content-Type': 'application/pdf' } })
  }))
  const order: Order = {
    id: 3, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', labId: 5, labName: 'Дент-Лаб',
    labPhone: '996555111222', kind: 'CROWN', teeth: '36', work: 'Коронка 36', sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'SENT',
    reworkCount: 0, unread: 0, overdue: false, canMoney: true, canDelete: true, createdAt: '2026-11-04T05:00:00Z', number: 3, patientCode: 'П-0003', works: [],
  }
  const client = createQueryClient({ queries: { retry: false } })
  render(<QueryClientProvider client={client}><SendToTechnician order={order} me={me} url="https://tish.kg/l#x" /></QueryClientProvider>)
  const tg = screen.getByRole('link', { name: '✈️ В Telegram' })
  expect(decodeURIComponent(tg.getAttribute('href')!)).toContain('Пациент: П-0003')
  expect(decodeURIComponent(tg.getAttribute('href')!)).not.toContain('Бакыт')
  expect(await screen.findByRole('button', { name: '📄 PDF наряда' })).toBeInTheDocument()
  expect(asked).toBe(1)
})
