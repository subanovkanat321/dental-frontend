import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { useMe } from '../api/me'
import { isAssistant, seesAllMoney } from './roles'
import { dateOf, shortDate, somText, todayIn } from './time'

type Me = Schemas['BookingViewsMe']
type Debt = Schemas['PaymentQueryDebt']

/**
 * «К оплате на кассе» и «Долги» — без пересечений (2026-12-05, владелец). Сервер отдаёт два непересекающихся списка:
 * «к оплате» (GET /api/appointments/to-pay) — состоялся, врач передал сумму на кассу, оплаты нет (paid_som пуст); долги
 * (GET /api/appointments/debts) — оплата отмечена, но меньше стоимости (частично или «в долг»). Только у «к оплате» нет
 * границы по дате: передали на кассу вчера и не оплатили — он висел в «К оплате» вечно, хотя пациент давно ушёл.
 * Правило экрана: atDesk — приём СЕГОДНЯ (по Бишкеку), пациент ещё у стойки; missed — прошлые дни: это уже долг, его
 * показываем в «Долгах» (и в «Должниках»), а в «К оплате» и в числе «к оплате» расписания — нет.
 */
export function splitToPay(rows: Debt[] | undefined, today = todayIn()): { atDesk: Debt[]; missed: Debt[] } {
  const atDesk: Debt[] = []
  const missed: Debt[] = []
  for (const d of rows ?? []) (d.startAt && dateOf(d.startAt) < today ? missed : atDesk).push(d)
  return { atDesk, missed }
}

/** Строка долга: срок «доплатит до», просрочен — красным. */
export function debtLine(a: { debtSom?: number; dueOn?: string }, today = todayIn()): { text: string; tone: 'wait' | 'bad' } | null {
  if (!a.debtSom || a.debtSom <= 0) return null
  const sum = `Долг ${somText(a.debtSom)}`
  if (!a.dueOn) return { text: sum, tone: 'wait' }
  const due = shortDate(`${a.dueOn}T12:00:00Z`)
  if (a.dueOn < today) return { text: `${sum} · просрочен с ${due}`, tone: 'bad' }
  if (a.dueOn === today) return { text: `${sum} · доплатит сегодня`, tone: 'wait' }
  return { text: `${sum} · доплатит до ${due}`, tone: 'wait' }
}

/**
 * Кто видит долги пациентов («Должники», GET /api/appointments/debts): руководитель, который видит всех, и
 * врач (за свои приёмы). Регистратуре и ассистенту сервер отвечает 403 — им ни меток, ни «Напомнить».
 */
export function seesDebts(me: Me | undefined): boolean {
  if (!me) return false
  return seesAllMoney(me) || (me.doctorId != null && !isAssistant(me))
}

/**
 * Долг одного пациента (карточки приёма и пациента, GET /api/appointments/debts?patientId=…): кто видит «Должников» и
 * регистратура — она принимает оплату, сервер отдаёт ей долги пациента по всей клинике (как долги семьи). Общий список
 * «Должники» и «Напомнить о долге» регистратуре по-прежнему закрыты ({@link seesDebts}).
 */
export function seesPatientDebts(me: Me | undefined): boolean {
  if (!me) return false
  return seesDebts(me) || (Boolean(me.reception) && !isAssistant(me))
}

/** «напомнили 15.11» — у строки должника и в карточке пациента. */
export function remindedText(remindedAt: string | undefined): string | null {
  return remindedAt ? `напомнили ${dayMonth(remindedAt)}` : null
}

/** '2026-11-15T04:00:00Z' или '2026-11-25' → «15.11» (по Бишкеку) — коротко, для строки должника. */
export function dayMonth(value: string): string {
  const instant = value.length === 10 ? `${value}T12:00:00Z` : value
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', day: '2-digit', month: '2-digit' }).format(new Date(instant))
}

/**
 * Долги клиники по пациентам — метка «Долг 5 000» в расписании и карточке приёма. Один запрос на экран (тот же
 * список, что «Должники», сервер сам режет по правам: врачу — его приёмы); нет прав — запроса нет.
 */
export function useDebtsByPatient(): Map<number, number> {
  const me = useMe()
  const debts = useQuery({
    queryKey: ['debts', 'all'],
    queryFn: () => unwrap(api.GET('/api/appointments/debts')),
    enabled: seesDebts(me.data),
    staleTime: 60_000,
    retry: false,
  })
  const map = new Map<number, number>()
  for (const d of debts.data ?? []) if (d.debtSom > 0) map.set(d.patientId, (map.get(d.patientId) ?? 0) + d.debtSom)
  return map
}

/** Долги одного пациента — тот же ключ, что у карточки пациента (['debts', 'patient', id]). */
export function usePatientDebts(patientId: number | undefined, enabled = true) {
  return useQuery({
    queryKey: ['debts', 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/debts', { params: { query: { patientId: patientId! } } })),
    enabled: enabled && patientId != null,
    retry: false,
  })
}

/**
 * Стандартный текст — DebtReminders.STANDARD_RU бэкенда. Совпадает с ним — сохраняем пусто (стандартный). Название — без
 * кавычек и слова «стоматология»: они часто уже в названии («Стоматология «Улыбка»»).
 */
export const STANDARD_DEBT = [
  'Здравствуйте, {имя}!',
  'Напоминаем об оплате за лечение — {клиника}.',
  'Врач: {врач}',
  'К оплате: {сумма}.',
  '{оплата}',
  'Если вы уже оплатили — спасибо, просто не обращайте внимания 🙏',
].join('\n')

/**
 * «Оплатить можно в клинике.» и реквизиты — как DebtReminders.howToPay бэкенда: строки — через запятую, запятая или
 * двоеточие в конце убираются, точка не удваивается.
 */
export function howToPay(details: string | null | undefined): string {
  const clean = details?.trim().replace(/\s*\n\s*/g, ', ').replace(/[\s,;:]+$/, '')
  if (!clean) return 'Оплатить можно в клинике.'
  return `Оплатить можно в клинике или переводом: ${clean}${/[.!?)…]$/.test(clean) ? '' : '.'}`
}
