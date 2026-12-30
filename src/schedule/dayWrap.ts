import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'

type Appointment = Schemas['AppointmentView']

/** Чего не хватает сегодняшним приёмам врача: приёмы по порядку дня. */
export type DayGaps = { noService: Appointment[]; unpaid: Appointment[]; open: Appointment[] }

/**
 * Рабочий день врача закончился — последний приём прошёл, а в карточках осталось пустое: не выбрана услуга, не записана
 * оплата, не отмечено, состоялся ли приём. Приёмы ещё впереди или всё заполнено — null.
 *
 * @param pays врач сам записывает оплату; нет (принимает регистратура) — про оплату не спрашиваем
 */
export function dayGaps(list: readonly Appointment[], now: number, pays: boolean): DayGaps | null {
  const day = list.filter((a) => a.status !== 'CANCELLED' && a.status !== 'NO_SHOW').sort((a, b) => a.startAt.localeCompare(b.startAt))
  if (day.length === 0 || day.some((a) => Date.parse(a.endAt) > now)) return null
  const done = day.filter((a) => a.status === 'DONE')
  const gaps = {
    noService: done.filter((a) => !a.services?.length && !a.serviceName),
    unpaid: pays ? done.filter((a) => a.paidSom == null && a.chargeSom == null && a.freeReason == null) : [],
    open: day.filter((a) => a.status === 'SCHEDULED'),
  }
  return gaps.noService.length + gaps.unpaid.length + gaps.open.length > 0 ? gaps : null
}

/** «2 приёма без услуги, 1 без оплаты» — только то, чего не хватает. */
export function gapsText({ noService, unpaid, open }: DayGaps): string {
  const parts: [number, string][] = [[noService.length, 'без услуги'], [unpaid.length, 'без оплаты'],
    [open.length, plural(open.length, 'не отмечен', 'не отмечены', 'не отмечены')]]
  return parts.filter(([n]) => n > 0)
    .map(([n, what], i) => `${n} ${i === 0 ? `${plural(n, 'приём', 'приёма', 'приёмов')} ` : ''}${what}`).join(', ')
}

/** Приём, с которого начать: первый по времени из всех, где чего-то не хватает. */
export function nextGap(gaps: DayGaps): Appointment {
  return [...gaps.noService, ...gaps.unpaid, ...gaps.open].reduce((x, a) => (a.startAt < x.startAt ? a : x))
}
