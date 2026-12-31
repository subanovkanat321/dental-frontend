import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { askTelegram } from '../lib/telegramBridge'
import { addDays, slotInstant, todayIn } from '../lib/time'
import { withSheet } from './planSheet'
import { server } from './server'

/** Вымышленный пациент приложения: карточки в двух клиниках и дочь, которую он записывает. */
export type PatientMe = Schemas['BookingViewsMe']
export type PatientSmile = Schemas['MySmileView']

export const patientMe = (extra: Partial<PatientMe> = {}): PatientMe => ({
  doctor: false, platform: false, bookingEnabled: true, lang: 'ru', daysAhead: 14, fullName: 'Жылдыз Тестова', phone: '996700111222',
  doctors: [{ id: 1, fullName: 'Айгерим Садыкова', specialty: 'Терапевт', active: true, telegramLinked: false }],
  services: [{ id: 5, name: 'Лечение кариеса', durationMinutes: 60, priceSom: 2500, category: 'Терапия', active: true }],
  clinic: { brandName: 'Стоматология «Тест»', legalName: 'ИП Тест', address: 'Бишкек, Чуй 1', independentDoctors: false, listed: true, separateSupplies: false,
    settingUp: false, ownHours: false, recallMonths: 6, phones: ['996555123456'], whatsappPhone: '996555123456' },
  hasCard: true, maxRelatives: 6, platformPasswordShort: false, relatives: [{ id: 21, fullName: 'Айсулуу Тестова', relation: 'CHILD', birthDate: '2018-03-05' }],
  admin: false, reception: false, owner: false, canChangeClinic: true, waiting: false, hasReception: false,
  ...extra,
})

/** Приём впереди: через days дней в час:минуты (минуты от полуночи) у своего врача. */
export const patientBooking = (extra: Partial<Schemas['BookingViewsBooking']> = {}, days = 3, minutes = 600): Schemas['BookingViewsBooking'] => ({
  id: 30, startAt: slotInstant(addDays(todayIn(), days), minutes), status: 'SCHEDULED', doctorId: 1, serviceName: 'Осмотр', patientId: 5, self: true, waiting: false, ...extra,
})

/** История: своя пломба в другой клинике и лечение дочери в этой; дочери пора на осмотр. */
export const patientSmile = (): PatientSmile => ({
  reminders: false,
  clinics: [
    { clinicId: 1, name: 'Стоматология «Тест»', current: true, canBook: true, code: 'test01', phones: ['996555123456'], address: 'Бишкек, Чуй 1', upcoming: [],
      visits: [{ id: 21, canRate: false, startAt: '2026-09-30T06:00:00Z', serviceName: 'Лечение кариеса', serviceTypeId: 5, doctorId: 1, doctorName: 'Айгерим Садыкова',
        patientName: 'Айсулуу Тестова', self: false, teeth: [{ number: 75, state: 'FILLING' }] }] },
    { clinicId: 2, name: 'Улыбка Б', current: false, canBook: false, upcoming: [],
      visits: [{ id: 11, canRate: false, startAt: '2025-11-30T06:00:00Z', serviceName: 'Пломба', doctorName: 'Бакыт Б.', patientName: 'Жылдыз Тестова', self: true,
        report: 'Не ешьте 2 часа.', teeth: [{ number: 36, state: 'FILLING' }, { number: 16, state: 'CARIES' }] }] },
  ],
  checkups: [{ self: false, name: 'Айсулуу Тестова', lastVisit: '2026-03-30T06:00:00Z', clinicId: 1, clinicName: 'Стоматология «Тест»', months: 6, dueOn: '2026-09-30', state: 'DUE',
    canBook: true, current: true }],
})

export const patientPlan = (extra: Partial<Schemas['PlanOffersPatientPlan']> = {}): Schemas['PlanOffersPatientPlan'] => withSheet({
  id: 7, clinicName: 'Стоматология «Тест»', doctorName: 'Айгерим Садыкова', sentAt: '2026-11-10T06:00:00Z', totalSom: 18500,
  stages: [{ stage: 1, totalSom: 6500, items: [{ tooth: 16, title: 'Лечение кариеса', priceSom: 6500 }] },
    { stage: 2, totalSom: 12000, items: [{ tooth: 36, title: 'Коронка', priceSom: 12000 }] }], ...extra,
})

/** Настройки входа на сайт: бот вымышленный. */
export const WEB_CONFIG = { botUsername: 'tish_test_bot', passwordLogin: true, telegramCode: false, telegramLogin: true, mailCode: false }

/** Ответы сервера приложению; что не передали — пусто. */
export function patientServer({ me = patientMe(), smile = patientSmile(), plans = [], papers, bonuses = [] }: {
  me?: PatientMe | (() => PatientMe); smile?: PatientSmile; plans?: Schemas['PlanOffersPatientPlan'][]
  papers?: Partial<Schemas['PatientDocumentsView']>; bonuses?: Schemas['CashbackBalance'][]
} = {}) {
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(typeof me === 'function' ? me() : me)),
    http.get('*/api/patient/smile', () => HttpResponse.json(smile)),
    http.get('*/api/patient/plans', () => HttpResponse.json(plans)),
    http.get('*/api/patient/bonuses', () => HttpResponse.json(bonuses)),
    http.get('*/web/config', () => HttpResponse.json(WEB_CONFIG)),
    http.get('*/api/patient/documents', () => HttpResponse.json({ payments: [], contracts: [], prescriptions: [], images: [], works: [], ...papers })),
  )
}

/** Пациент внутри Telegram: подпись запуска; без неё — браузер. */
export function inTelegram(extra: Record<string, unknown> = {}) {
  window.Telegram = { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A222%7D&hash=abc', ready() {}, expand() {}, ...extra } }
}

/**
 * Окно бота, которое не слышит страницу (lib/telegramBridge): скрипт Telegram есть, ответов нет.
 * @return Telegram ответил — дальше снова слышит (звать в конце теста: состояние одно на файл)
 */
export function deafTelegram(extra: Record<string, unknown> = {}): () => void {
  inTelegram(extra)
  const waiting: (() => void)[] = []
  window.Telegram!.WebView = { onEvent: (_event, cb) => { waiting.push(cb) }, postEvent() {} }
  askTelegram()
  return () => waiting.forEach((heard) => heard())
}

/** Открыть приложение по адресу: «/me#/visits», «/?screen=cabinet». */
export const openAt = (url: string) => window.history.replaceState(null, '', url)

/** Компьютер: широкий экран, меню слева (иначе — телефон). Снять — vi.unstubAllGlobals(). */
export function onComputer() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /min-width/.test(query), media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
}
