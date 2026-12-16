import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { somText, timeOf } from '../lib/time'

type Appointment = Schemas['AppointmentView']
type Visit = Schemas['HuddleVisit']

/** Пометки пациента для летучки: о чём сказать на утренней встрече. Нечего — пусто. */
function huddleMarks(v: Visit): string[] {
  return [
    v.birthday ? '🎂 день рождения' : '',
    v.firstVisit ? 'первый визит' : '',
    v.debtSom > 0 ? `долг ${somText(v.debtSom)}` : '',
    v.overdueSom > 0 ? `просрочка по рассрочке ${somText(v.overdueSom)}` : '',
    v.planLeftSom > 0 ? `по плану осталось ${somText(v.planLeftSom)}` : '',
  ].filter(Boolean)
}

/**
 * «Летучка» в «Сводке дня» (бэклог 2026-12-16, отчёты руководителю): о ком помнить в этот день — долг за прошлые
 * приёмы, просрочка по рассрочке, несделанный план (можно предложить следующий этап), первый визит, день рождения.
 * Только пациенты, у кого есть что сказать; нажатие открывает приём. Права решает сервер (ассистенту — 403: блока нет).
 */
export function HuddleBlock({ date, all, onOpen }: { date: string; all: Appointment[]; onOpen: (a: Appointment) => void }) {
  const huddle = useQuery({
    queryKey: ['huddle', date],
    queryFn: () => unwrap(api.GET('/api/huddle', { params: { query: { date } } })),
    retry: false,
  })
  const d = huddle.data
  const marked = (d?.visits ?? []).filter((v) => huddleMarks(v).length > 0)
  if (!d || marked.length === 0) return null
  const totals = [
    d.withDebt ? `долги ${somText(d.debtSom)}` : '',
    d.withPlan ? `несделанное по планам ${somText(d.planLeftSom)}` : '',
  ].filter(Boolean)
  return (
    <section className="ds-block" aria-label="Летучка">
      <h2 className="ds-title">Летучка: о ком помнить</h2>
      {totals.length > 0 && <p className="hint small num">{totals.join(' · ')}</p>}
      <ul className="ds-huddle">
        {marked.map((v) => {
          const a = all.find((x) => x.id === v.appointmentId)
          return (
            <li key={v.appointmentId}>
              <button type="button" className="ds-next" disabled={!a} onClick={() => a && onOpen(a)}>
                <span className="ds-next-time num">{timeOf(v.startAt)}{v.doctor && ` · ${v.doctor}`}</span>
                <span className="ds-next-name">{v.fullName}</span>
                <span className="hint small">{huddleMarks(v).join(' · ')}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
