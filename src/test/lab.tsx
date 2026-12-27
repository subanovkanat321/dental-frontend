import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { LabOrderPage } from '../site/lab/LabOrderPage'
import { server } from './server'

/**
 * Кабинет лаборатории (/l) для тестов: фальшивый сервер и записи. Лаборатории, клиники, техники и номера — вымышленные,
 * пациентов там нет вовсе. «Сейчас» в тестах — 11 ноября 2026 (test/now.ts).
 */
type Cabinet = Schemas['LabLinkViewsCabinet']
type Own = Schemas['LabClientViewsOwn']
type Task = Schemas['LabTeamViewsTask']
type Tech = Schemas['LabTeamViewsTech']
type Item = Schemas['LabLinkViewsItem']

/** Секрет ссылки: 43 символа, как у настоящей. */
export const LAB_TOKEN = 'a'.repeat(43)

export const labClient = (over: Partial<Schemas['LabClientViewsClient']> = {}): Schemas['LabClientViewsClient'] => ({
  id: 3, name: 'Улыбка', phone: '996700000973', url: `https://tish.test/l#c.${LAB_TOKEN}`, open: 1, dueSom: 0, inTish: false, ...over,
})

export const labOrder = (over: Partial<Schemas['LabClientViewsOrder']> = {}): Schemas['LabClientViewsOrder'] => ({
  id: 9, clientId: 3, number: 4, work: 'Коронка', teeth: '36', shade: 'A2', mark: 'К-12', dueOn: '2099-02-10', priceSom: 6000, status: 'ACCEPTED',
  paidSom: 0, rework: false, createdAt: '2026-11-10T05:00:00Z', ...over,
})

/** Клиника Tish, которая шлёт лаборатории наряды. */
export const tishClinic = (labId: number, clinicName: string, orders: (Partial<Item> & { number: number })[]): Schemas['LabLinkViewsCabinetClinic'] => ({
  labId, board: { clinicName, clinicPhone: '996312000111', labName: 'Проба-Лаб', orders: orders.map((o) => ({ work: 'Коронка 36', received: false, rework: false, ...o })) },
})

/** Наряд клиники Tish целиком — страница наряда. */
export const tishOrder = (over: Partial<Schemas['LabLinkViewsPage']> = {}): Schemas['LabLinkViewsPage'] => ({
  state: 'OPEN', clinicName: 'Клиника-А', number: 12, sentOn: '2026-11-01', patientCode: 'П-0012', work: 'Коронка', teeth: '36, 37', fittings: [],
  works: [], rework: false, expiresAt: '2099-01-01T00:00:00Z', ...over,
})

export const labTech = (over: Partial<Tech> = {}): Tech => ({ id: 7, name: 'Азамат', phone: '996700000982', notified: false, open: 1, overdue: 0, dueSom: 0, noRate: 0, proposed: 0, done: 0, inTime: 0, ...over })

export const labTask = (over: Partial<Task> = {}): Task => ({
  id: 1, techId: 7, techName: 'Азамат', labId: 5, number: 12, clinicName: 'Клиника-А', work: 'Коронка 36', operation: 'Каркас', units: 3,
  rateSom: 400, amountSom: 1200, dueOn: '2099-02-10', status: 'NEW', urgent: false, proposed: false, live: true, ...over,
})

/** Статистика техника: units — сдано в последнем месяце, в предпоследнем — вдвое больше. */
export const labStats = (units = 0): Schemas['LabTeamViewsStats'] => ({
  done: units ? 15 : 0, inTime: units ? 14 : 0,
  months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, units: i === 10 ? units * 2 : i === 11 ? units : 0, som: i === 11 && units ? 5600 : 0 })),
})

export type FakeLab = {
  cabinet: Cabinet; own: Own; techs: Tech[]
  /** null — вошёл не техник: своих заданий нет */
  mine: Schemas['LabTeamViewsMyTasks'] | null
  /** «Кто делает» в любом заказе */
  team: Schemas['LabTeamViewsOrderTasks']
  money: Schemas['LabClientViewsMoneyPage']
}

/**
 * Вошедшая лаборатория. Ответы берутся из возвращённого состояния при каждом запросе: тест меняет его, как меняется база, —
 * и кабинет увидит новое, когда перечитает данные.
 */
export function fakeLab(over: { cabinet?: Partial<Cabinet>; own?: Partial<Own>; techs?: Tech[]; mine?: Partial<Schemas['LabTeamViewsMyTasks']>
  team?: Partial<Schemas['LabTeamViewsOrderTasks']>; money?: Schemas['LabClientViewsMoneyPage'] } = {}): FakeLab {
  const state: FakeLab = {
    cabinet: { labPhone: '996700000971', notified: true, technician: false, team: true, clinics: [], ...over.cabinet },
    own: { labName: 'Проба-Лаб', clients: [], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [], ...over.own },
    techs: over.techs ?? [],
    mine: over.mine ? { labs: ['Проба-Лаб'], tasks: [], earnedSom: 0, payouts: [], stats: labStats(), ...over.mine } : null,
    team: { tasks: [], techs: [], rates: [], ...over.team },
    money: over.money ?? { months: [], receipts: [] },
  }
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: 'done' } satisfies Schemas['LabLinkViewsLogin'])),
    http.get('*/web/l/my', () => HttpResponse.json(state.cabinet)),
    http.get('*/web/l/own', () => HttpResponse.json(state.own)),
    http.get('*/web/l/team', () => HttpResponse.json({ techs: state.techs } satisfies Schemas['LabTeamViewsTeam'])),
    http.get('*/web/l/tasks', () => state.mine ? HttpResponse.json(state.mine) : HttpResponse.json({ status: 404 }, { status: 404 })),
    http.get('*/web/l/money', () => HttpResponse.json(state.money)),
    http.get('*/web/l/own/orders/:id/tasks', () => HttpResponse.json(state.team)),
    http.get('*/web/l/my/:lab/:number/tasks', () => HttpResponse.json(state.team)),
  )
  return state
}

/** Кабинет — отдельный кусок (lazy): загрузить заранее, чтобы первый тест файла не ждал сборку модулей. */
export const warmLab = () => import('../site/lab/LabCabinet').then(() => undefined)

/** Чистая вкладка на /l; hash — «#/orders» или «#<секрет>». */
export function openLab(hash = '', search = '') {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', `/l${search}${hash}`)
  return { user: userEvent.setup(), view: render(<LabOrderPage />) }
}

/** Меню слева (компьютер): в jsdom видны оба меню, нижнее — второе. */
export const labMenu = () => within(screen.getAllByRole('navigation', { name: 'Разделы' })[0]!)

/** Кабинет открылся: данные загружены, меню на месте. */
export const labReady = async () => { await screen.findAllByRole('navigation', { name: 'Разделы' }) }

/** Пункт меню: рядом с названием может стоять число. */
export const menuItem = (name: string) => labMenu().getByRole('link', { name: new RegExp(`^${name}( \\d+)?$`) })

/** Строка работы: ссылка начинается с номера; кнопка следующего шага рядом — «№ 4: Готово — написать». */
export const workRow = (number: number) => screen.findByRole('link', { name: new RegExp(`^№ ${number}(?![\\d:])`) })

/** Неразрывные пробелы в суммах — обычными: «6 000 сом» в тесте набирают с клавиатуры. */
export const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
