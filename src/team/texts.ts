import type { Schemas } from '../api/client'
import { formatPhone } from '../lib/phone'

/** Подписи «Клиника → Персонал» и «Рабочее время» — как в боте, чтобы клиника видела одно и то же. */

export const ROLE_TEXT: Record<string, string> = { ADMIN: 'Руководитель', RECEPTION: 'Регистратор', ASSISTANT: 'Ассистент' }

export type Weekday = NonNullable<Schemas['TimeOffView']['weekday']>

export const WEEK: [Weekday, string, string][] = [
  ['MONDAY', 'Понедельник', 'Пн'], ['TUESDAY', 'Вторник', 'Вт'], ['WEDNESDAY', 'Среда', 'Ср'], ['THURSDAY', 'Четверг', 'Чт'],
  ['FRIDAY', 'Пятница', 'Пт'], ['SATURDAY', 'Суббота', 'Сб'], ['SUNDAY', 'Воскресенье', 'Вс'],
]

/** Текст приглашения в боте: ссылка работает один раз и 24 часа. */
export function inviteText(name: string): string {
  return `${name}, приглашаю вас в приложение записи пациентов 🦷 Откройте ссылку и нажмите «Начать»:`
}

/** Текст приглашения ссылкой на сайт (/invite#…): там — Telegram или регистрация по номеру. */
export function siteInviteText(name: string): string {
  return `${name}, приглашаю вас в Tish — приложение записи пациентов 🦷 Откройте ссылку: войти можно через Telegram или по номеру телефона.`
}

/**
 * Сотрудник без Telegram (вход по номеру и паролю) — вместо Telegram id у него «синтетический»: отрицательное
 * число не больше −10^15 (бэкенд, shared.PhoneIds). Так же считает сервер.
 */
export function isPhoneLogin(id?: number | null): boolean {
  return id != null && id <= -1e15 && !isSeatLogin(id)
}

/**
 * Место врача из другой клиники (ADR 0017 бэкенда, id −(3·10¹⁵ + n)): врач входит своим общим входом Tish и работает
 * в нескольких клиниках. Номер, пароль и Telegram у такого входа меняет он сам, не руководитель.
 */
export function isSeatLogin(id?: number | null): boolean {
  return id != null && id <= -3e15 && id > -4e15
}

/** «+996700000011» → «+996 700 000 011» — номер виден только админу клиники. */
export function phoneText(e164?: string | null): string {
  return e164 ? formatPhone(e164.replace(/^\+/, '')) : ''
}
