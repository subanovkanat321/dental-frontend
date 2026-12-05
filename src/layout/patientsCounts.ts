import type { Schemas } from '../api/client'
import { useWaitlist } from '../api/settings'
import { notGreeted, useBirthdays } from '../patients/birthdaysModel'
import { seesRatings } from '../lib/roles'
import { useRequestCount } from '../patients/requestCount'
import { useReviewAsks } from '../schedule/reviewLinks'
import { useFreeWindows } from '../schedule/windowsModel'
import { usePlanTotals } from '../patients/planWaiting'
import type { Counts } from './nav'
import { useWaitlistNewIds } from './waitlistSeen'

type Me = Schemas['BookingViewsMe']

/**
 * Числа «Пациентов» в меню, которые раньше были плашками над расписанием (2026-12-02, владелец: «покажем цифры, если
 * там что-то есть»). Число — только «что сделать сейчас», ноль — ничего:
 * - «Дни рождения» — именинники сегодня, кого ещё не поздравили; только тем, кто поздравляет (регистратура и
 *   руководитель — как была плашка в расписании): врачу красная точка каждый день ни к чему, список он видит и так.
 *   Красное — сегодня или никогда.
 * - «Оценки» — у скольких пациентов без Telegram можно попросить оценку (сегодня и вчера; кого — решает сервер, врач —
 *   только свои). Серое: не срочно. Только тем, у кого есть вкладка «Оценки».
 * - «Лист ожидания» — кого из листа пора позвать: новые с прошлого захода в лист и кто подходит в свободное окно сегодня
 *   или завтра (один пациент — один раз). Есть такие — красное число их; нет — серое «сколько ждут всего», и оно в
 *   сумму раздела не идёт (nav.ts, QUIET_TOTALS): число у «Пациентов» не горит неделями из-за давнего листа.
 * - «Записаны» (2026-12-03, владелец: «обращения легко забываются… пока вопрос не решён, красным») — заявки пациентов из
 *   бота и с сайта ждут «Подтвердить» (только к врачам, чьё расписание человек меняет, — считает сервер). Красное.
 * - В «Лист ожидания» с того же дня — и заявки «Подберите мне время» (бот, сайт), пока клиника не предложила окно и не
 *   записала: тоже «кого позвать», красным.
 * - «Позвать снова» (2026-12-05) — сколько пациентов с планом лечения не записались 30+ дней (/api/comebacks/plans, итоги):
 *   серое и в сумму раздела не идёт (nav.ts, QUIET_TOTALS) — «сколько всего», а не «срочно»; ассистенту нет (суммы).
 * Сумма у «Пациентов» в меню (компьютер и нижнее меню телефона) — sumOf из nav.ts по этим числам и вопросам, задачам,
 * запросам. Ассистенту списки (и числа) сервер отдаёт только по пациентам его врачей.
 */
export function usePatientsCounts(me: Me, waitlistOpen: boolean): { counts: Counts; loud: string[] } {
  const staff = Boolean(me.doctor)
  const greets = staff && Boolean(me.reception || me.admin)
  const birthdays = notGreeted(useBirthdays(greets).data?.items)
  const ratings = staff && seesRatings(me)
  const reviewAsks = useReviewAsks(ratings).data?.length ?? 0
  const list = useWaitlist(staff).data
  const fresh = useWaitlistNewIds(list, waitlistOpen)
  const windows = useFreeWindows(staff).data
  const action = waitlistAction(list, windows, fresh, waitlistOpen)
  const requests = useRequestCount(staff).data?.count ?? 0
  const plans = usePlanTotals(me).data?.allPatients ?? 0
  return {
    counts: {
      'patients/booked': requests,
      'patients/birthdays': greets ? birthdays : 0,
      'patients/ratings': ratings ? reviewAsks : 0,
      'patients/waitlist': action || (list?.length ?? 0),
      'patients/comeback': plans,
    },
    loud: [...(greets && birthdays > 0 ? ['patients/birthdays'] : []), ...(action > 0 ? ['patients/waitlist'] : [])],
  }
}

type Entry = { id: number; createdAt?: string; requestSource?: string | null; offeredAt?: string | null; upcoming?: { startAt?: string } | null }
type Window = { matches: { entryId: number; declined: boolean }[] }

/**
 * Кого из листа пора позвать: новые с прошлого захода (`fresh` — их id), кто подходит в свободное окно (не отказался) и
 * заявки пациентов «Подберите мне время» без ответа (окно не предложили, не записан). Открыт сам лист — новые уже
 * увидели, считаем окна и заявки: заявка гаснет, только когда на неё ответили.
 */
export function waitlistAction(list: readonly Entry[] | undefined, windows: readonly Window[] | undefined,
  fresh: readonly number[], open: boolean): number {
  const ids = new Set<number>()
  if (!open) for (const id of fresh) ids.add(id)
  for (const w of windows ?? []) for (const m of w.matches) if (!m.declined) ids.add(m.entryId)
  for (const e of list ?? []) if (waitingRequest(e)) ids.add(e.id)
  // Окно могло остаться у пациента, которого уже убрали из листа, — такого не считаем
  if (list) for (const id of [...ids]) if (!list.some((e) => e.id === id)) ids.delete(id)
  return ids.size
}

/** Заявка пациента «Подберите мне время» (V289), на которую клиника ещё не ответила: окна не предлагали, записи нет. */
export function waitingRequest(e: Entry): boolean {
  return Boolean(e.requestSource) && !e.offeredAt && !e.upcoming?.startAt
}
