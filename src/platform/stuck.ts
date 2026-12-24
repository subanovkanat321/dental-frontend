import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { agoText } from '../lib/texts'

export type Stuck = Schemas['PlatformAnalyticsStuck']
type FirstStep = NonNullable<Stuck['step']>

/** Где остановилась и что с этим делать — по порядку шагов; HABIT в список не попадает (клиника уже работает). */
export const STUCK_GROUPS: { step: FirstStep; title: string; hint: string }[] = [
  { step: 'CREATED', title: 'Не вошли ни разу', hint: 'Возможно, не получилось войти. Спросите и пришлите ссылку ещё раз.' },
  { step: 'ENTERED', title: 'Зашли и не вернулись', hint: 'Посмотрели один день. Предложите 10 минут показать на их же расписании.' },
  { step: 'RETURNED', title: 'Возвращались, но никого не записали', hint: 'Присматриваются. Предложите вместе внести записи на завтра или перенести базу.' },
  { step: 'RECORD', title: 'Записывают, но мало', hint: 'Начали и притормозили. Спросите, что мешает вести всю запись в Tish.' },
]

const FRESH_MS = 2 * 86_400_000

/** Появилась меньше двух суток назад: «не вернулись» про неё говорить рано. */
export function isFresh(c: Stuck, now = Date.now()): boolean {
  return now - Date.parse(c.createdAt ?? '') < FRESH_MS
}

const ASK: Partial<Record<FirstStep, string>> = {
  CREATED: 'но ещё не заходили. Получилось войти? Если нет — помогу, это пара минут.',
  ENTERED: 'спасибо, что заглянули! Давайте покажу за 10 минут, как вести в Tish вашу запись. Когда вам удобно?',
  RETURNED: 'но пока никого не записали. Помочь внести записи на завтра или перенести базу пациентов? Сделаем вместе.',
  RECORD: 'и уже начали записывать пациентов. Всё ли удобно? Если что-то мешает вести всю запись в Tish — напишите, поможем.',
}

/** Готовое сообщение руководителю — владелец отправляет сам, поправив, если нужно. */
export function stuckMessage(c: Stuck): string {
  const hello = c.contactName ? `Здравствуйте, ${c.contactName}!` : 'Здравствуйте!'
  return `${hello} Это Tish. Вы зарегистрировали клинику «${c.name}», ${(c.step && ASK[c.step]) ?? 'помочь вам начать?'}`
}

/** «заходили 2 дня, последний раз 5 дн. назад · пациентов: 3 · записей: 1» — нулей не пишем. */
export function stuckFacts(c: Stuck): string {
  const seen = c.staffSeenAt
    ? [c.daysSeen > 0 ? `заходили ${c.daysSeen} ${plural(c.daysSeen, 'день', 'дня', 'дней')}` : null, `последний раз ${agoText(c.staffSeenAt)}`].filter(Boolean).join(', ')
    : null
  return [seen, c.patients ? `пациентов: ${c.patients}` : null, c.records ? `записей: ${c.records}` : null].filter(Boolean).join(' · ')
}
