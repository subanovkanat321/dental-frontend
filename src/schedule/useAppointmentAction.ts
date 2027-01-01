import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { withChairConfirm } from './chairTime'

type Appointment = Schemas['AppointmentView']

/** Что сделать с приёмом: у каждого действия свой адрес и тело — как в AppointmentController. */
type Action =
  | { kind: 'status'; body: Schemas['AppointmentRequestsChangeStatus'] }
  | { kind: 'payment'; body: Schemas['AppointmentControllerPayment'] }
  | { kind: 'extra'; body: Schemas['AppointmentControllerExtra'] }
  // Доплата больше долга приёма — остаток в долги пациента по другим визитам (сервер раскладывает: этот приём, дальше старые)
  | { kind: 'payDebts'; patientId: number; body: Omit<Schemas['PatientMoneyControllerPay'], 'firstAppointmentId'> }
  | { kind: 'refund'; body: Schemas['AppointmentControllerRefundRequest'] }
  | { kind: 'bill'; body: Schemas['AppointmentControllerBill'] }
  | { kind: 'charge'; body: Schemas['AppointmentControllerBill'] }
  | { kind: 'reschedule'; body: Schemas['AppointmentRequestsReschedule'] }
  | { kind: 'transfer'; body: Schemas['AppointmentRequestsTransfer'] }
  | { kind: 'chair'; body: Schemas['AppointmentRequestsChair'] }
  | { kind: 'service'; body: Schemas['AppointmentRequestsService'] }
  | { kind: 'addLine'; body: Schemas['AppointmentRequestsAddLine'] }
  | { kind: 'continueLine'; body: Schemas['AppointmentRequestsContinueLine'] }
  | { kind: 'updateLine'; lineId: number; body: Schemas['AppointmentRequestsUpdateLine'] }
  | { kind: 'removeLine'; lineId: number }
  | { kind: 'comment'; body: Schemas['AppointmentRequestsComment'] }
  | { kind: 'promo'; body: Schemas['AppointmentRequestsPromoCode'] }
  | { kind: 'reply'; body: Schemas['AppointmentRequestsChangeReply'] }
  | { kind: 'arrived'; body: Schemas['AppointmentRequestsArrived'] }
  | { kind: 'inChair'; body: Schemas['AppointmentRequestsInChair'] }
  | { kind: 'late'; body: Schemas['AppointmentRequestsLate'] }
  | { kind: 'remindTelegram' }
  | { kind: 'deposit'; body: Schemas['DepositControllerAction'] }
  | { kind: 'undo'; body: Schemas['AppointmentRequestsUndo'] }

/** Отправить действие над приёмом — ответ сервера: свежий приём. */
export function sendAppointmentAction(id: number, action: Action): Promise<Appointment> {
  const path = { params: { path: { id } } }
  switch (action.kind) {
    case 'status':
      return unwrap(api.POST('/api/appointments/{id}/status', { ...path, body: action.body }))
    case 'payment':
      return unwrap(api.POST('/api/appointments/{id}/payment', { ...path, body: action.body }))
    case 'extra':
      return unwrap(api.POST('/api/appointments/{id}/payment/extra', { ...path, body: action.body }))
    case 'payDebts':
      // Ответ — куда легли деньги; карточке нужен свежий приём — перечитываем его
      return unwrap(api.POST('/api/patients/{patientId}/pay', {
        params: { path: { patientId: action.patientId } }, body: { ...action.body, firstAppointmentId: id },
      })).then(() => unwrap(api.GET('/api/appointments/{id}', path)))
    case 'refund':
      return unwrap(api.POST('/api/appointments/{id}/payment/refund', { ...path, body: action.body }))
    case 'bill':
      return unwrap(api.POST('/api/appointments/{id}/payment/bill', { ...path, body: action.body }))
    case 'charge':
      return unwrap(api.POST('/api/appointments/{id}/payment/charge', { ...path, body: action.body }))
    // В часы коллеги по креслу (V187) — вопрос «Коллега предупреждён?» и повтор с подтверждением; кресло занято, а другое
    // свободно (V210) — «записать туда?» и повтор с chairId (и при перетаскивании в «Неделе»)
    case 'reschedule':
      return withChairConfirm((confirm, chairId) => unwrap(api.POST('/api/appointments/{id}/reschedule',
        { ...path, body: { ...action.body, chairId: chairId ?? action.body.chairId, confirmChairTime: confirm || undefined } })))
    case 'transfer':
      return withChairConfirm((confirm, chairId) => unwrap(api.POST('/api/appointments/{id}/transfer',
        { ...path, body: { ...action.body, chairId: chairId ?? action.body.chairId, confirmChairTime: confirm || undefined } })))
    case 'chair':
      return withChairConfirm((confirm, chairId) => unwrap(api.PUT('/api/appointments/{id}/chair',
        { ...path, body: { ...action.body, chairId: chairId ?? action.body.chairId, confirmChairTime: confirm || undefined } })))
    case 'service':
      return unwrap(api.PUT('/api/appointments/{id}/service', { ...path, body: action.body }))
    // Услуги приёма строками (шаг 5А)
    case 'addLine':
      return unwrap(api.POST('/api/appointments/{id}/services', { ...path, body: action.body }))
    case 'continueLine':
      return unwrap(api.POST('/api/appointments/{id}/services/continue', { ...path, body: action.body }))
    case 'updateLine':
      return unwrap(api.PUT('/api/appointments/{id}/services/{lineId}', { params: { path: { id, lineId: action.lineId } }, body: action.body }))
    case 'removeLine':
      return unwrap(api.DELETE('/api/appointments/{id}/services/{lineId}', { params: { path: { id, lineId: action.lineId } } }))
    case 'comment':
      return unwrap(api.PUT('/api/appointments/{id}/comment', { ...path, body: action.body }))
    case 'promo':
      return unwrap(api.PUT('/api/appointments/{id}/promo-code', { ...path, body: action.body }))
    case 'reply':
      return unwrap(api.POST('/api/appointments/{id}/reply', { ...path, body: action.body }))
    case 'arrived':
      return unwrap(api.POST('/api/appointments/{id}/arrived', { ...path, body: action.body }))
    case 'inChair':
      return unwrap(api.POST('/api/appointments/{id}/in-chair', { ...path, body: action.body }))
    case 'late':
      return unwrap(api.POST('/api/appointments/{id}/late', { ...path, body: action.body }))
    case 'remindTelegram':
      return unwrap(api.POST('/api/appointments/{id}/remind-telegram', path))
    case 'undo':
      return unwrap(api.POST('/api/appointments/{id}/undo', { ...path, body: action.body }))
    case 'deposit':
      return unwrap(api.POST('/api/appointments/{id}/deposit', { ...path, body: action.body }))
  }
}

/**
 * Что зависит от приёмов: день и окна врачей, счётчики дней, «Касса» (к оплате, долги, выручка,
 * отчёт, статистика, источники, зарплата, «Мой заработок») и карточка пациента. После записи, действия и удаления
 * приёма перечитываем всё это — открытые экраны покажут свежее без F5.
 */
const APPOINTMENT_DATA = ['appointments', 'slots', 'counts', 'to-pay', 'debts', 'revenue', 'report', 'stats', 'sources', 'cancel-reasons', 'promo-report', 'salaries', 'earnings', 'patient-card', 'advance',
  // «Продолжение» (V551): услуги прошлых приёмов, которые можно продолжить
  'continuations',
  // «Касса дня», чистая прибыль месяца и долги семьи считаются по тем же оплатам
  'cash-day', 'cash-entries', 'net-month', 'family', 'families',
  'waitlist-windows', 'waitlist-fits',
  // Красное число у «Пациенты → Записаны»: заявки к подтверждению (patients/requestCount.ts)
  'appointment-requests',
  // «Что дальше» при отмене (2026-12-07): задача «Перезвонить» и строка листа ожидания
  'tasks', 'waitlist',
  // «Гарантии на работы»: приём отметили «Состоялся», вернули или поменяли его услуги — сервер сверил гарантии (warranty/api.ts)
  'warranty',
  // Деньги и документы этого приёма. Версия приёма от оплаты и правки услуг не растёт (они лежат отдельно), поэтому
  // ключ с ней ничего не обновит — только этот список (2027-01-01: QR показывал прежнюю сумму)
  'payments', 'refunds', 'receipt', 'receipt-view', 'document-pack', 'patient-timeline', 'installments',
  'month-report', 'clinic-profit',
  // Материалы: «Обычно уходит» — по услугам приёма, списанное само — по «Состоялся»
  'appointment-supplies', 'appointment-supplies-suggested']

export function refreshAppointmentData(client: QueryClient, extra: string[] = []): void {
  for (const key of [...APPOINTMENT_DATA, ...extra]) void client.invalidateQueries({ queryKey: [key] })
}

/**
 * Действие над приёмом и обновление расписания. Ответ сервера — свежий приём: кладём его в кэш
 * дня, чтобы карточка и колонка сразу показали новое, и перечитываем день на всякий случай.
 * 409 «stale» — приём успели изменить с другого устройства: перечитываем и просим повторить.
 */
export function useAppointmentAction(a: Appointment) {
  const client = useQueryClient()
  return useMutation<Appointment, ApiError, Action>({
    mutationFn: (action) => sendAppointmentAction(a.id, action),
    onSuccess: (updated) => applyUpdatedAppointment(client, updated),
    onError: (error) => rereadOnConflict(client, error),
  })
}

/**
 * Свежий приём из ответа — в кэш дней и недель (карточка и колонка сразу показывают новое) и в
 * ['appointment', id]. Оплата и статус меняют и «Кассу» с отчётом, и карточку пациента — перечитать
 * всё, что на экране; перенос и отмена освобождают и занимают время — свободные окна и счётчики тоже.
 */
export function applyUpdatedAppointment(client: QueryClient, updated: Appointment): void {
  client.setQueriesData<Appointment[]>({ queryKey: ['appointments'] }, (day) =>
    // Под тем же ключом лежат и не списки (календарь приёмов «Аналитики») — их только перечитываем
    Array.isArray(day) ? day.map((x) => (x.id === updated.id ? updated : x)) : day)
  client.setQueryData(['appointment', updated.id], updated)
  refreshAppointmentData(client)
}

/** 409: время заняли или приём успели изменить с другого устройства — перечитать расписание. */
export function rereadOnConflict(client: QueryClient, error: ApiError): void {
  if (error.status === 409) {
    void client.invalidateQueries({ queryKey: ['appointments'] })
    void client.invalidateQueries({ queryKey: ['slots'] })
  }
}
