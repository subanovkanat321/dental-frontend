import { useQuery } from '@tanstack/react-query'
import { useContext } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { isAssistant, seesAllMoney } from '../lib/roles'
import { NavContext } from '../layout/useSection'
import { TodayBar, TodaySummary, TodayTop, type TodayCard, type TodayStat } from '../layout/TodayTop'
import { useReviewAsks } from '../schedule/reviewLinks'
import { setDoctorPreset } from './doctorPreset'
import { seesPlans, usePlanBoard } from './planWaiting'

/**
 * Что из «Пациентов» сделать сегодня — в порядке срочности: ключ подраздела, значок, текст, кнопка. Числа — те же, что в
 * меню (Shell → NavContext.counts: patientsCounts.ts, вопросы, задачи), значит и права те же: ассистенту сервер отдаёт
 * только пациентов его врачей, дни рождения — тем, кто поздравляет, «Позвать снова» — не ассистенту (суммы планов).
 * Карточка — только когда число больше нуля и подраздел есть у этой роли.
 */
const CARDS: { key: string; icon: string; text: string; action: string }[] = [
  { key: 'booked', icon: '📝', text: 'заявки ждут подтверждения', action: 'Подтвердить' },
  { key: 'birthdays', icon: '🎂', text: 'дни рождения сегодня', action: 'Поздравить' },
  { key: 'questions', icon: '❓', text: 'вопросы ждут ответа', action: 'Ответить' },
  { key: 'tasks', icon: '✅', text: 'задачи и перезвоны ждут', action: 'Открыть' },
  { key: 'waitlist', icon: '⏳', text: 'из листа ожидания пора позвать', action: 'Открыть' },
  { key: 'comeback', icon: '💎', text: 'с планом, не записались', action: 'Позвать' },
  { key: 'ratings', icon: '⭐', text: 'можно попросить оценку', action: 'Попросить' },
]

/** Карточки, которые считаются по выбранному врачу: подраздел откроется с ним же (doctorPreset). */
const DOCTOR_CARDS = new Set(['comeback', 'ratings'])

/**
 * Верх списка «Пациенты» (2026-12-10): сводка «Пациентов N · новых за месяц M · в боте X %» и ряд дел одним нажатием.
 * Сводка следует фильтру «Чьи пациенты» — числа на экране не спорят друг с другом:
 * - «пациентов» — /api/patients/recent/counts с тем же врачом, что и список (тот же счёт, что «Все N» над списком);
 * - «новых за месяц» — из прогноза месяца: он по всей клинике (сервер отдаёт только руководителю, видящему всех) —
 *   только когда врач не выбран;
 * - «в боте» — /api/patients/bot-coverage: сервер считает по всей клинике, ассистенту — по его врачам; врача в запросе
 *   нет, поэтому процент — только когда охват совпадает с фильтром (врач не выбран или единственный врач ассистента).
 *
 * @param all сколько пациентов при этом фильтре
 * @param doctorId выбранный врач (null — все)
 */
export function PatientsToday({ me, all, doctorId }: { me: Me; all: number | undefined; doctorId: number | null }) {
  const nav = useContext(NavContext)
  const assistant = isAssistant(me)
  const whole = doctorId == null
  const botFits = whole || (assistant && me.assistantOf?.length === 1 && me.assistantOf[0] === doctorId)
  const bot = useQuery({ queryKey: ['no-bot', 'tile'], queryFn: () => unwrap(api.GET('/api/patients/bot-coverage')), retry: false, enabled: botFits })
  const month = useQuery({ queryKey: ['month-forecast', 'patients-top'], queryFn: () => unwrap(api.GET('/api/appointments/month-forecast')), retry: false,
    enabled: seesAllMoney(me) && whole })

  const visible = new Set((nav?.subs('patients') ?? []).map((s) => s.key))
  // Выбран врач — «с планом, не записались» и «можно попросить оценку» по нему (2026-12-13, владелец: «эти данные не
  // относятся к врачу»): те же запросы, что числа в меню, но с врачом; остальные карточки — дела клиники, как в меню
  const plans = usePlanBoard({ doctorId, limit: 0 }, !whole && seesPlans(me) && visible.has('comeback'))
  const asks = useReviewAsks(!whole && visible.has('ratings'))
  const counts: Record<string, number | undefined> = { ...(nav?.counts ?? {}) }
  if (!whole) {
    counts['patients/comeback'] = plans.data?.allPatients ?? 0
    counts['patients/ratings'] = (asks.data ?? []).filter((a) => a.doctorId === doctorId).length
  }
  // «Лист ожидания» в меню серым — «сколько ждут всего»; карточка — только когда есть кого позвать (красное)
  const loud = (key: string) => nav?.loud?.has(`patients/${key}`) ?? false
  const cards: TodayCard[] = CARDS
    .filter((c) => visible.has(c.key) && (counts[`patients/${c.key}`] ?? 0) > 0 && (c.key !== 'waitlist' || loud(c.key)))
    .map((c) => ({ ...c, count: counts[`patients/${c.key}`]!, loud: loud(c.key) && c.key !== 'comeback',
      onClick: () => { setDoctorPreset(DOCTOR_CARDS.has(c.key) ? doctorId : null); nav?.go('patients', c.key) } }))

  const stats: TodayStat[] = []
  if (typeof all === 'number' && all > 0) stats.push({ label: 'пациентов', value: String(all) })
  if (whole && month.data) stats.push({ label: 'новых за месяц', value: String(month.data.newPatientsSoFar) })
  const coverage = botFits && bot.data && bot.data.total > 0 ? bot.data : null
  if (coverage) stats.push({ label: 'в боте', value: `${coverage.percent} %` })

  const summary = stats.length > 0 && (
    <TodaySummary title={titleOf(me, doctorId)} stats={stats}>
      {coverage && coverage.inBot < coverage.total && (
        <TodayBar label="Пациенты в боте" percent={coverage.percent} text={`В боте ${coverage.inBot} из ${coverage.total}`}
          note={<>Напоминания в бот — бесплатно.{visible.has('nobot') && <> <a href="#/patients/nobot">Без бота: {coverage.total - coverage.inBot} ›</a></>}</>} />
      )}
    </TodaySummary>
  )
  return <TodayTop label="Пациенты сегодня" summary={summary || undefined} cards={cards} />
}

type Me = Schemas['BookingViewsMe']

/** Чьи числа в сводке — словами, как фильтр над списком: клиника, врачи ассистента, свои или выбранного врача. */
function titleOf(me: Me, doctorId: number | null): string {
  if (doctorId == null) return isAssistant(me) ? 'Пациенты ваших врачей' : 'Пациенты клиники'
  if (doctorId === me.doctorId) return 'Ваши пациенты'
  const name = (me.doctors ?? []).find((d) => d.id === doctorId)?.fullName
  return name ? `Пациенты врача: ${name}` : 'Пациенты врача'
}
