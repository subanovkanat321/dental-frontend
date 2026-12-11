import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

export type ClinicWhatsApp = Schemas['WhatsAppAdminClinicView']
type Mark = Schemas['MessengerMarksWhatsAppMark']

export const WHATSAPP_KEY = ['clinic-whatsapp']

/**
 * WhatsApp клиники через Tish (официальный Cloud API, V256 бэкенда): подключён ли, какие сообщения шлёт, шаблоны и
 * последние сообщения. Видят все сотрудники (без номеров и текстов); менять — руководитель («Настройки → Сообщения пациентам → WhatsApp»).
 */
export function useClinicWhatsApp(enabled = true) {
  return useQuery({
    queryKey: WHATSAPP_KEY,
    queryFn: () => unwrap(api.GET('/api/clinic/whatsapp')),
    staleTime: 5 * 60_000,
    enabled,
  })
}

/**
 * Шаблон этого вида утверждён Meta хотя бы на одном языке — сообщение может уйти. Режим «Свой номер у каждого врача» (V436
 * бэкенда): достаточно, что он утверждён у номера клиники или хоть одного работающего номера врача — с какого номера уйдёт,
 * решает сервер (не вышло — сотрудник напоминает вручную, как раньше).
 */
export function approved(wa: ClinicWhatsApp | undefined, kind: 'CONFIRMATION' | 'REMINDER' | 'SOON'): boolean {
  return Boolean(wa?.templates?.some((t) => t.kind === kind && t.status === 'APPROVED')
    || (wa?.mode === 'DOCTORS' && wa.doctors.some((d) => d.working && d.approvedKinds.includes(kind))))
}

/** Напоминание накануне можно отправить через WhatsApp Tish: подключён, включено и шаблон утверждён. */
export function canRemindViaWhatsApp(wa: ClinicWhatsApp | undefined): boolean {
  return Boolean(wa?.connected && wa.reminder && approved(wa, 'REMINDER'))
}

/** Виды этапа 3 (V323 бэкенда): Tish шлёт сам через WhatsApp клиники тем, кого нет в боте. */
export type AutoKind = NonNullable<ClinicWhatsApp['auto']>[number]

/**
 * Этот вид уходит сам через WhatsApp клиники (подключён и вид включён в «Настройках → WhatsApp»): CRM пишет «Tish отправит
 * сам», а не «откроется WhatsApp». Окно 24 ч и шаблоны проверяет сервер — его ответ `auto` окончательный.
 */
export function sendsItself(wa: ClinicWhatsApp | undefined, kind: AutoKind): boolean {
  return Boolean(wa?.connected && wa.auto?.includes(kind))
}

/** Статус сообщения словами (то, что приходит от Meta). */
export function statusText(status: string | undefined): string {
  switch (status) {
    case 'HELD': return 'ждёт «Показать»'
    case 'QUEUED': case 'SENDING': return 'отправляется'
    case 'SENT': return 'отправлено'
    case 'DELIVERED': return 'доставлено'
    case 'READ': return 'прочитано'
    case 'FAILED': return 'не доставлено'
    default: return status ?? '—'
  }
}

/** Тон статуса: доставлено и прочитано — зелёный, не доставлено — красный, остальное — ожидание. */
export function statusTone(status: string | undefined): 'ok' | 'bad' | 'wait' {
  if (status === 'DELIVERED' || status === 'READ') return 'ok'
  if (status === 'FAILED') return 'bad'
  return 'wait'
}

/** Вид сообщения словами. */
export function kindText(kind: string | undefined): string {
  switch (kind) {
    case 'CONFIRMATION': return 'Вы записаны'
    case 'REMINDER': return 'Напоминание накануне'
    case 'SOON': return 'За 2 часа'
    case 'REPLY': return 'Ответ в чате'
    case 'ANSWER': return 'Ответ на вопрос'
    case 'DEBT': return 'Напоминание о долге'
    case 'DOCUMENTS': return 'Документы после приёма'
    case 'MEMO': return 'Памятка, «Показать»'
    case 'PLAN': return 'План лечения'
    case 'WAITLIST': return 'Лист ожидания'
    case 'REVIEW': return 'Просьба об оценке'
    case 'RECALL': return 'Позвать снова'
    case 'GROUP': return 'Сообщение группе'
    case 'BIRTHDAY': return 'День рождения'
    default: return kind ?? ''
  }
}

/** «📲 WhatsApp: прочитано» — у приёма, о котором Tish писал в WhatsApp; нет сообщения — null. */
export function markText(mark: Mark | undefined | null, short = false): string | null {
  // short — строка «Дня» на телефоне: «📲 WA: доставлено» влезает в одну строку
  return mark ? `📲 ${short ? 'WA' : 'WhatsApp'}: ${statusText(mark.status)}` : null
}

/** Статус шаблона Meta словами. */
export function templateStatusText(status: string | undefined): string {
  switch (status) {
    case 'APPROVED': return 'утверждён'
    case 'PENDING': return 'на проверке'
    case 'REJECTED': return 'отклонён'
    case 'PAUSED': return 'приостановлен'
    case 'DISABLED': return 'отключён'
    case 'ERROR': return 'ошибка подачи'
    default: return 'не отправлен'
  }
}
