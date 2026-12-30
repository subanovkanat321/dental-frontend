import { launchSearch } from './deepLink'
import { nav } from './outLinks'

/**
 * «Войти как» (V547 бэкенда + LabDoor): у одного Telegram и кабинет лаборатории, и запись к врачу. Что открывали последним,
 * помнит само устройство: сервер о выборе не знает, и на другом телефоне он свой.
 */
type Door = 'lab' | 'patient'
const KEY = 'tish.door'

export function rememberDoor(door: Door): void {
  try { localStorage.setItem(KEY, door) } catch { /* хранилище закрыто — откроется пациентом */ }
}

/** Нажали кнопку меню бота (?door=1), а в прошлый раз здесь была лаборатория. Кнопки «Записаться», «Моя запись» — без метки. */
export function doorToLab(): boolean {
  if (!new URLSearchParams(launchSearch()).has('door')) return false
  try { return localStorage.getItem(KEY) === 'lab' } catch { return false }
}

/** Из кабинета лаборатории — в приложение пациента. */
export function enterAsPatient(): void {
  rememberDoor('patient')
  nav.go('/')
}
