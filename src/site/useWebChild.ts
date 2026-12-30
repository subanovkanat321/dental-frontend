import { useRef, useState } from 'react'

import { hasDigits } from '../lib/personName'
import type { WebBookingInfo } from './web'

/** Ребёнок в форме сайта — что уходит на сервер (имя и телефон в форме — родителя). */
export type ChildBody = { childName: string; childBirthDate?: string; childAge?: number }

/**
 * Ребёнок в форме сайта (V310 бэкенда) — общий для записи и заявки «Подберите время» (2026-12-17): детская клиника
 * записывает только детей; смешанная — по галочке «Записываю ребёнка»; взрослая — без ребёнка. Поля — без React-состояния
 * (читаются при отправке): во встроенном браузере Instagram перерисовки закрывали клавиатуру.
 */
export function useWebChild(audience: WebBookingInfo['audience']) {
  const kidsOnly = audience === 'KIDS'
  const [childOn, setChildOn] = useState(false)
  const child = kidsOnly || childOn
  const nameRef = useRef<HTMLInputElement>(null)
  const ageRef = useRef<HTMLInputElement>(null)
  const birthRef = useRef<HTMLInputElement>(null)
  /** Проверить и собрать поля: ошибка — [поле, ключ текста]; не ребёнок — пустой объект. */
  const read = (): { error: [string, string] } | { body: ChildBody | Record<string, never> } => {
    if (!child) return { body: {} }
    const childName = nameRef.current?.value.trim() ?? ''
    const ageText = ageRef.current?.value.trim() ?? ''
    const birth = birthRef.current?.value ?? ''
    if (!childName) return { error: ['childName', 'childNameRequired'] }
    if (hasDigits(childName)) return { error: ['childName', 'nameDigits'] }
    if (!ageText && !birth) return { error: ['childAge', 'childAgeRequired'] }
    if (!birth && !(Number(ageText) >= 0 && Number(ageText) <= 17)) return { error: ['childAge', 'childAgeInvalid'] }
    // Дата рождения главнее возраста
    return { body: { childName, ...(birth ? { childBirthDate: birth } : { childAge: Number(ageText) }) } }
  }
  return { audience, child, childOn, setChildOn, nameRef, ageRef, birthRef, read }
}
