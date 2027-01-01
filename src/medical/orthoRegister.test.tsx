import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { OrthoRegister } from './OrthoRegister'

type Registry = Schemas['OrthoRegisterRegistry']
type Row = Schemas['OrthoRegisterRow']

// Пациенты вымышленные. «Сейчас» в тестах — 2026-11-11 по Бишкеку (test/now.ts)
const row = (patientId: number, patientName: string, extra: Partial<Row>): Row => ({ patientId, patientName, kind: 'BRACES', wires: [], ...extra })

const REGISTRY: Registry = {
  patients: [
    row(1, 'Вымышленный Эрлан', { startedOn: '2026-05-11', monthsIn: 6, plannedMonths: 18, lastVisitOn: '2026-09-02', late: 'VISIT', lateDays: 70 }),
    row(2, 'Вымышленная Венера', {
      birthDate: '2010-03-04', startedOn: '2026-01-11', monthsIn: 10, plannedMonths: 18, percent: 40, checkedOn: '2026-09-22',
      wires: [{ jaw: 'UPPER', label: '16', material: 'NITI', placedOn: '2026-09-22' }, { jaw: 'LOWER', label: '19×25', material: 'SS', placedOn: '2026-08-23' }],
      late: 'WIRE', lateDays: 50,
    }),
    row(3, 'Вымышленная Алина', {
      kind: 'ALIGNERS', startedOn: '2026-06-11', monthsIn: 5, plannedMonths: 12, trays: 24, tray: 8, trayChangedOn: '2026-10-17', late: 'TRAY', lateDays: 25,
    }),
    row(4, 'Вымышленная Динара', { kind: 'RETENTION', removedOn: '2026-10-02', checkOn: '2026-11-02', late: 'CHECK', lateDays: 9 }),
    row(5, 'Вымышленный Газиз', {
      startedOn: '2026-09-22', monthsIn: 1, wires: [{ jaw: 'UPPER', label: '14', material: 'NITI', placedOn: '2026-09-22' }], nextVisitAt: '2026-11-14T05:00:00Z',
    }),
    row(6, 'Вымышленный Бакыт', { kind: 'ALIGNERS', startedOn: '2026-05-11', monthsIn: 6, plannedMonths: 12, trays: 24, tray: 12, trayChangedOn: '2026-11-08' }),
    row(7, 'Вымышленный Нурлан', {
      startedOn: '2026-01-15', monthsIn: 9, wires: [{ jaw: 'UPPER', label: '14', material: 'NITI', placedOn: '2026-01-15' }], late: 'LOST', lateDays: 300,
    }),
  ],
}

function show(onOpen: (id: number) => void = () => undefined, picked: number | null = null) {
  const client = createQueryClient()
  return render(<QueryClientProvider client={client}><OrthoRegister picked={picked} onOpen={onOpen} /></QueryClientProvider>)
}

const names = () => [...document.querySelectorAll('.ortho-row .row-link')].map((b) => b.textContent)
const rowOf = (name: string) => screen.getByRole('button', { name }).closest('li')!

test('один список: ход лечения полосой, что стоит, когда визит и кого пора позвать', async () => {
  server.use(http.get('*/api/ortho/patients', () => HttpResponse.json(REGISTRY)))
  show()
  const views = await screen.findByRole('group', { name: 'Кого показать' })
  // Пропавший больше чем на полгода — не «пора позвать»: в числе его нет
  expect(within(views).getAllByRole('button').map((b) => b.textContent)).toEqual(['4Пора позвать', '4Брекеты', '2Элайнеры', '1Ретенция'])
  expect(within(views).getAllByRole('button').every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true)
  expect(names()).toEqual(['Вымышленный Эрлан', 'Вымышленная Венера', 'Вымышленная Алина', 'Вымышленная Динара', 'Вымышленный Газиз', 'Вымышленный Бакыт', 'Вымышленный Нурлан'])

  const aligners = rowOf('Вымышленная Алина')
  expect(aligners).toHaveTextContent('Элайнеры · 5 мес. из 12')
  expect(within(aligners).getByRole('progressbar', { name: 'Элайнеры: капа 8 из 24' })).toHaveAttribute('aria-valuenow', '8')
  expect(aligners).toHaveTextContent('смена капы отмечена 17 окт')
  expect(aligners).toHaveTextContent('смену капы не отмечает 25 дней')

  const braces = rowOf('Вымышленная Венера')
  expect(braces).toHaveTextContent('Брекеты · 16 лет · 10 мес. из 18')
  expect(within(braces).getByRole('progressbar', { name: 'Выровнено на 40%' })).toHaveAttribute('aria-valuenow', '40')
  expect(braces).toHaveTextContent('Верх 16 NiTi · Низ 19×25 сталь')
  expect(braces).toHaveTextContent('дуга с 22 сент')
  expect(braces).toHaveTextContent('дуга стоит 7 недель')
  expect(braces).toHaveTextContent('не записан')

  // Отметки врача нет — полоса по сроку из плана
  const plain = rowOf('Вымышленный Эрлан')
  expect(within(plain).getByRole('progressbar', { name: 'Срок лечения: 6 мес. из 18' })).toHaveAttribute('aria-valuenow', '6')
  expect(plain).toHaveTextContent('без визита 10 недель')
  expect(plain).toHaveTextContent('дуги в журнале не записаны')

  const retention = rowOf('Вымышленная Динара')
  expect(retention).toHaveTextContent('Брекеты сняты 02.10.2026')
  expect(retention).toHaveTextContent('контроль 02.11.2026')
  expect(retention).toHaveTextContent('контроль ждёт 9 дней')

  const booked = rowOf('Вымышленный Газиз')
  expect(booked).toHaveTextContent('записан 14 нояб, 11:00')
  expect(booked.querySelector('.ortho-late')).toBeNull()
  expect(rowOf('Вымышленный Нурлан')).toHaveTextContent('нет визитов больше полугода')
})

test('плитка — отбор, ещё раз — снова все; поиск по имени; строка открывает карточку пациента', async () => {
  server.use(http.get('*/api/ortho/patients', () => HttpResponse.json(REGISTRY)))
  const opened: number[] = []
  const user = userEvent.setup()
  show((id) => opened.push(id))
  const views = await screen.findByRole('group', { name: 'Кого показать' })
  await user.click(within(views).getByRole('button', { name: /Пора позвать/ }))
  expect(names()).toEqual(['Вымышленный Эрлан', 'Вымышленная Венера', 'Вымышленная Алина', 'Вымышленная Динара'])
  expect(screen.getByRole('list', { name: 'Пора позвать: 4' })).toBeInTheDocument()
  await user.click(within(views).getByRole('button', { name: /Элайнеры/ }))
  expect(names()).toEqual(['Вымышленная Алина', 'Вымышленный Бакыт'])
  await user.click(within(views).getByRole('button', { name: /Элайнеры/ }))
  expect(names()).toHaveLength(7)

  await user.type(screen.getByRole('searchbox', { name: 'Поиск пациента' }), 'венер')
  expect(names()).toEqual(['Вымышленная Венера'])
  await user.click(screen.getByRole('button', { name: 'Вымышленная Венера' }))
  expect(opened).toEqual([2])
  await user.clear(screen.getByRole('searchbox', { name: 'Поиск пациента' }))
  await user.type(screen.getByRole('searchbox', { name: 'Поиск пациента' }), 'нетакого')
  expect(screen.getByText('Никого не нашли. Попробуйте часть фамилии.')).toBeInTheDocument()
})

test('звать некого — так и сказано; список пуст — откуда появятся пациенты', async () => {
  server.use(http.get('*/api/ortho/patients', () => HttpResponse.json({ patients: [REGISTRY.patients[4]!] } satisfies Registry)))
  const user = userEvent.setup()
  const first = show()
  await user.click(await screen.findByRole('button', { name: /Пора позвать/ }))
  expect(screen.getByText('Сейчас звать некого: все записаны или были недавно.')).toBeInTheDocument()
  first.unmount()

  server.use(http.get('*/api/ortho/patients', () => HttpResponse.json({ patients: [] } satisfies Registry)))
  show()
  expect(await screen.findByText('Ортодонтических пациентов пока нет')).toBeInTheDocument()
})

describe('«Пациенты → Ортодонтия» в приложении', () => {
  beforeAll(warmSections, 60_000)

  const ORTHODONTIST: Schemas['BookingViewsMe'] = { ...me, ortho: true }

  test('пункт есть у клиники с ортодонтией; строка открывает карточку пациента', async () => {
    const card: Schemas['PatientCard'] = {
      patient: { id: 3, fullName: 'Вымышленная Алина', telegram: false }, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [],
      metrics: { visits: 0, counted: 0, oftenCancels: false }, access: { medical: true, money: true },
    }
    server.use(
      http.get('*/api/patient/me', () => HttpResponse.json(ORTHODONTIST)),
      http.get('*/api/ortho/patients', () => HttpResponse.json(REGISTRY)),
      http.get('*/api/appointments/by-patient/3', () => HttpResponse.json(card)),
    )
    window.location.hash = '/patients/ortho'
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByRole('button', { name: 'Вымышленная Алина' }))
    const panel = await screen.findByRole('complementary', { name: 'Карточка пациента' })
    expect(await within(panel).findByRole('heading', { name: /Вымышленная Алина/ })).toBeInTheDocument()
    // Строка выбранного пациента подсвечена
    expect(screen.getAllByRole('button', { name: 'Вымышленная Алина' })[0]!.closest('li')).toHaveClass('active')
  })

  test('ортодонтии в клинике нет — пункта в меню нет', async () => {
    server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...ORTHODONTIST, ortho: undefined })))
    window.location.hash = '/patients'
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Подразделы: Пациенты' })
    expect(await within(nav).findByRole('link', { name: 'Рентген' })).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Ортодонтия' })).toBeNull()
  })
})
