import { screen, waitFor, within } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'

import { dayLong, type Lang } from '../patient/i18n'

type User = ReturnType<typeof userEvent.setup>

/** Пошаговая запись: день в календаре → время в сетке (шаги «Дата» и «Время»). */
export async function pickSlot(user: User, date: string, time: string, lang: Lang = 'ru') {
  await user.click(await screen.findByRole('button', { name: dayLong(lang, date) }))
  const grid = await screen.findByRole('group', { name: lang === 'ky' ? 'Бош убакыт' : 'Свободное время' })
  await user.click(within(grid).getByRole('button', { name: time }))
}

/** Текущий шаг мастера — «Шаг 2 из 4». */
export function stepText(): string {
  return screen.getByRole('navigation', { name: /^(Шаг|\d+ кадамдын)/ }).getAttribute('aria-label') ?? ''
}

/**
 * Шаг «Услуга»: услуга видна сразу (услуг мало — одним списком; раздел из одной услуги — сразу она) — выбрать её; иначе
 * раскрыть раздел (если ещё не раскрыт) и выбрать в нём.
 */
export async function pickService(user: User, group: string, name: RegExp) {
  const foldName = new RegExp(`^${group}`)
  const direct = () => screen.queryAllByRole('button', { name }).find((b) => b.classList.contains('service'))
  // Шаг «Причина визита» (есть, если в прайсе нашлись подходящие услуги) — «Другое — все услуги» к прайсу
  const other = await waitFor(() => {
    const o = screen.queryByRole('button', { name: /^(Другое — все услуги|Башка — бардык кызматтар)$/ })
    if (!o && !direct() && !screen.queryByRole('button', { name: foldName })) throw new Error('нет шага услуги')
    return o
  })
  if (other) await user.click(other)
  const card = await waitFor(() => {
    const d = direct()
    if (!d && !screen.queryByRole('button', { name: foldName })) throw new Error('нет шага услуги')
    return d
  })
  if (card) {
    await user.click(card)
    return
  }
  const fold = screen.getByRole('button', { name: foldName })
  if (fold.getAttribute('aria-expanded') === 'false') await user.click(fold)
  await user.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }))
}
