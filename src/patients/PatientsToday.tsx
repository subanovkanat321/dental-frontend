import { useQuery } from '@tanstack/react-query'
import { useContext } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { seesAllMoney } from '../lib/roles'
import { NavContext } from '../layout/useSection'
import { TodayBar, TodaySummary, TodayTop, type TodayCard, type TodayStat } from '../layout/TodayTop'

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

/**
 * Верх списка «Пациенты» (2026-12-10): сводка «Пациентов N · новых за месяц M · в боте X %» и ряд дел одним нажатием.
 * «Новых за месяц» — из прогноза месяца (его отдаёт сервер только руководителю, видящему всех; остальным метрики нет);
 * «в боте» — /api/patients/bot-coverage (сервер считает по врачам этого человека).
 *
 * @param all сколько пациентов (те же числа, что «Все» над списком: /api/patients/recent/counts, с фильтром врача)
 */
export function PatientsToday({ me, all }: { me: Schemas['BookingViewsMe']; all: number | undefined }) {
  const nav = useContext(NavContext)
  const bot = useQuery({ queryKey: ['no-bot', 'tile'], queryFn: () => unwrap(api.GET('/api/patients/bot-coverage')), retry: false })
  const month = useQuery({ queryKey: ['month-forecast', 'patients-top'], queryFn: () => unwrap(api.GET('/api/appointments/month-forecast')), retry: false,
    enabled: seesAllMoney(me) })

  const visible = new Set((nav?.subs('patients') ?? []).map((s) => s.key))
  const counts = nav?.counts ?? {}
  // «Лист ожидания» в меню серым — «сколько ждут всего»; карточка — только когда есть кого позвать (красное)
  const loud = (key: string) => nav?.loud?.has(`patients/${key}`) ?? false
  const cards: TodayCard[] = CARDS
    .filter((c) => visible.has(c.key) && (counts[`patients/${c.key}`] ?? 0) > 0 && (c.key !== 'waitlist' || loud(c.key)))
    .map((c) => ({ ...c, count: counts[`patients/${c.key}`]!, loud: loud(c.key) && c.key !== 'comeback',
      onClick: () => nav?.go('patients', c.key) }))

  const stats: TodayStat[] = []
  if (typeof all === 'number' && all > 0) stats.push({ label: 'пациентов', value: String(all) })
  if (month.data) stats.push({ label: 'новых за месяц', value: String(month.data.newPatientsSoFar) })
  const coverage = bot.data && bot.data.total > 0 ? bot.data : null
  if (coverage) stats.push({ label: 'в боте', value: `${coverage.percent} %` })

  const summary = stats.length > 0 && (
    <TodaySummary title="Ваши пациенты" stats={stats}>
      {coverage && coverage.inBot < coverage.total && (
        <TodayBar label="Пациенты в боте" percent={coverage.percent}
          note={<>Напоминания в бот — бесплатно.{visible.has('nobot') && <> <a href="#/patients/nobot">Без бота: {coverage.total - coverage.inBot} ›</a></>}</>} />
      )}
    </TodaySummary>
  )
  return <TodayTop label="Пациенты сегодня" summary={summary || undefined} cards={cards} />
}
