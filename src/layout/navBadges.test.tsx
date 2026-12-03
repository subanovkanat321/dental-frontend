import { act, render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { warmSections } from '../test/wait'
import { NavCount } from './NavCount'
import { WAITLIST_SEEN_KEY } from './waitlistSeen'

/**
 * Красные точки-счётчики в меню (шаг 6А): один компонент NavCount на все места; «Вопросы пациентов» и просроченные
 * «Задачи» — всегда красные, «Лист ожидания» — красный, пока в нём есть новые с прошлого захода. Данные вымышленные.
 */

beforeAll(warmSections, 60_000)

const nav = () => screen.getByRole('navigation', { name: 'Разделы' })
const tabs = (title: string) => screen.findByRole('navigation', { name: `Подразделы: ${title}` })
const go = (hash: string) => act(() => {
  window.location.hash = hash
  window.dispatchEvent(new HashChangeEvent('hashchange'))
})

beforeEach(() => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
})

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('NavCount', () => {
  test('ноль — ничего; заметное — красное (без quiet), тихое — серое; больше 99 — «99+»', () => {
    const { container, rerender } = render(<NavCount n={0} loud />)
    expect(container).toBeEmptyDOMElement()
    rerender(<NavCount n={3} loud />)
    expect(container.firstChild).toHaveClass('nav-count')
    expect(container.firstChild).not.toHaveClass('quiet')
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    rerender(<NavCount n={3} loud={false} />)
    expect(container.firstChild).toHaveClass('nav-count', 'quiet')
    rerender(<NavCount badge n={120} loud label="Пациенты: новое — 120" />)
    expect(screen.getByLabelText('Пациенты: новое — 120')).toHaveClass('nav-badge')
    expect(screen.getByLabelText('Пациенты: новое — 120')).toHaveTextContent('99+')
  })
})

test('вопросы и просроченные задачи — красные; лист ожидания без новых — серым числом всех', async () => {
  localStorage.setItem(WAITLIST_SEEN_KEY, '2026-11-11T00:00:00Z')
  const waiting: Schemas['WaitlistView'][] = [1, 2].map((id) => ({ id, doctorId: 1, patient: { id, fullName: `Ожидает ${id}`, telegram: false },
    durationMinutes: 30, createdAt: '2026-11-01T08:00:00Z' }))
  server.use(
    http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 3 })),
    http.get('*/api/tasks/summary', () => HttpResponse.json({ overdue: 1 })),
    http.get('*/api/waitlist', () => HttpResponse.json(waiting)),
  )
  window.location.hash = '/patients/all'
  renderApp()
  const row = await tabs('Пациенты')
  const badge = async (name: string) => within(await within(row).findByRole('link', { name })).getByText(/^\d+$/)
  expect(await badge('Вопросы: 3 без ответа')).not.toHaveClass('quiet')
  expect(await badge('Задачи: просрочено — 1')).not.toHaveClass('quiet')
  expect(await badge('Лист ожидания · 2')).toHaveClass('quiet')
  // В меню у раздела — сумма того, что ждёт действия, красная; серое «сколько ждут всего» в лист ожидания в неё не идёт
  expect(within(nav()).getByLabelText('Пациенты: новое — 4')).not.toHaveClass('quiet')
})

test('лист ожидания: новые с прошлого захода — красным числом новых; открыли лист — снова серым числом всех', async () => {
  localStorage.setItem(WAITLIST_SEEN_KEY, '2026-11-10T00:00:00Z')
  const waiting: Schemas['WaitlistView'][] = [
    { id: 1, doctorId: 1, patient: { id: 1, fullName: 'Давний Тестов', telegram: false }, durationMinutes: 30, createdAt: '2026-11-01T08:00:00Z' },
    { id: 2, doctorId: 1, patient: { id: 2, fullName: 'Новая Тестова', telegram: false }, durationMinutes: 30, createdAt: '2026-11-11T05:00:00Z' },
  ]
  server.use(http.get('*/api/waitlist', () => HttpResponse.json(waiting)))
  window.location.hash = '/patients/all'
  renderApp()
  const row = await tabs('Пациенты')
  const link = await within(row).findByRole('link', { name: 'Лист ожидания · 1' })
  expect(within(link).getByText('1')).not.toHaveClass('quiet')

  go('/patients/waitlist')
  await screen.findByRole('heading', { name: 'Лист ожидания' })
  go('/patients/all')
  const again = await within(await tabs('Пациенты')).findByRole('link', { name: 'Лист ожидания · 2' })
  expect(within(again).getByText('2')).toHaveClass('quiet')
  expect(Date.parse(localStorage.getItem(WAITLIST_SEEN_KEY)!)).toBeGreaterThanOrEqual(Date.parse('2026-11-11T05:00:00Z'))
})

test('первый заход: отметки нет — прежний лист не загорается красным, в хранилище ничего не пишем', async () => {
  const waiting: Schemas['WaitlistView'][] = [
    { id: 1, doctorId: 1, patient: { id: 1, fullName: 'Давний Тестов', telegram: false }, durationMinutes: 30, createdAt: '2026-11-01T05:00:00Z' },
  ]
  server.use(http.get('*/api/waitlist', () => HttpResponse.json(waiting)))
  window.location.hash = '/patients/all'
  renderApp()
  const link = await within(await tabs('Пациенты')).findByRole('link', { name: 'Лист ожидания · 1' })
  expect(within(link).getByText('1')).toHaveClass('quiet')
  expect(localStorage.getItem(WAITLIST_SEEN_KEY)).toBeNull()
})

test('«Пациенты» в меню: сумма = не поздравленные именинники + «Попросите оценку» + кого из листа позвать в окно (2026-12-02)', async () => {
  localStorage.setItem(WAITLIST_SEEN_KEY, new Date().toISOString())
  const waiting: Schemas['WaitlistView'][] = [1, 2, 3].map((id) => ({ id, doctorId: 1, patient: { id, fullName: `Ожидает ${id}`, telegram: false },
    durationMinutes: 30, createdAt: '2026-11-01T08:00:00Z' }))
  const match = (entryId: number, declined = false): Schemas['WaitlistWindowsMatch'] => ({ entryId, patient: waiting[entryId - 1]!.patient!,
    startAt: '2026-12-02T05:00:00Z', durationMinutes: 30, declined })
  server.use(
    http.get('*/api/waitlist', () => HttpResponse.json(waiting)),
    // Пациент 1 подходит в два окна — считается один раз; пациент 3 отказался — не считается
    http.get('*/api/waitlist/windows', () => HttpResponse.json([
      { doctorId: 1, start: '2026-12-02T05:00:00Z', end: '2026-12-02T06:00:00Z', freed: true, matches: [match(1), match(3, true)] },
      { doctorId: 2, start: '2026-12-02T08:00:00Z', end: '2026-12-02T09:00:00Z', freed: false, matches: [match(1)] },
    ] satisfies Schemas['WaitlistWindowsFreeWindow'][])),
    http.get('*/api/birthdays/today', () => HttpResponse.json({ date: '2026-12-02', items: [
      { patient: { id: 7, fullName: 'Именинник Тестов', telegram: false }, age: 30, giftUsed: false },
      { patient: { id: 8, fullName: 'Поздравлен Тестов', telegram: false }, age: 40, giftUsed: false, greetedAt: '2026-12-02T03:00:00Z', greetedVia: 'WHATSAPP' },
    ] } satisfies Schemas['BirthdaysToday'])),
    http.get('*/api/appointments/review-asks', () => HttpResponse.json([1, 2].map((id) => ({ appointmentId: id, startAt: '2026-12-02T03:00:00Z', doctorId: 1,
      patient: { id: 20 + id, fullName: `Без бота ${id}`, telegram: false } })) satisfies Schemas['ReviewLinksCandidate'][])),
  )
  window.location.hash = '/patients/all'
  renderApp()
  const row = await tabs('Пациенты')
  const badge = async (name: string) => within(await within(row).findByRole('link', { name })).getByText(/^\d+$/)
  expect(await badge('Дни рождения · 1')).not.toHaveClass('quiet')
  expect(await badge('Оценки · 2')).toHaveClass('quiet')
  expect(await badge('Лист ожидания · 1')).not.toHaveClass('quiet')
  // 1 + 2 + 1
  expect(await within(nav()).findByLabelText('Пациенты: новое — 4')).not.toHaveClass('quiet')
})

test('нечего делать — у «Пациентов» числа нет, у подразделов тоже (кроме серого «сколько ждут»)', async () => {
  localStorage.setItem(WAITLIST_SEEN_KEY, new Date().toISOString())
  server.use(http.get('*/api/waitlist', () => HttpResponse.json([{ id: 1, doctorId: 1, patient: { id: 1, fullName: 'Ожидает Тестов', telegram: false },
    durationMinutes: 30, createdAt: '2026-11-01T08:00:00Z' }] satisfies Schemas['WaitlistView'][])))
  window.location.hash = '/patients/all'
  renderApp()
  const row = await tabs('Пациенты')
  expect(within(await within(row).findByRole('link', { name: 'Лист ожидания · 1' })).getByText('1')).toHaveClass('quiet')
  expect(within(row).getByRole('link', { name: 'Дни рождения' })).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: 'Оценки' })).toBeInTheDocument()
  expect(within(nav()).queryByLabelText(/Пациенты: новое/)).toBeNull()
})
