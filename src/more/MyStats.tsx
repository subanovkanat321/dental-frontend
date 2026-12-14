import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { openMine } from '../lib/route'
import { plural } from '../lib/plural'
import { seesAllMoney } from '../lib/roles'
import { somNumber } from '../lib/time'
import {
  badges, GOAL_TITLE, goalBasis, goalLeft, nextStep, patientsText, rankText, visitsText, weekdayName, type GoalKind,
} from './myStats'
import './myStats.css'

type Me = Schemas['BookingViewsMe']
type Goal = Schemas['DoctorStatsGoal']

/** Свои цифры — врачу со своим приёмом (ассистенту и админу без кресла сервер ответит 403). */
const hasMyStats = (me: Me) => me.doctorId != null && !(me.assistantOf?.length)

function useMyStats(enabled: boolean) {
  return useQuery({
    queryKey: ['doctor-stats'],
    queryFn: () => unwrap(api.GET('/api/doctor-stats')),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** Полоса цели: «[====------] 68% · 95 из 140». */
function GoalRow({ g, compact = false }: { g: Goal; compact?: boolean }) {
  const kind = g.kind as GoalKind
  return (
    <div className={compact ? 'mystats-goal compact' : 'mystats-goal'}>
      <div className="mystats-goal-head">
        <span className="mystats-goal-title">{compact ? 'Цель месяца — приёмы' : GOAL_TITLE[kind]}</span>
        <span className="mystats-goal-num num">{g.percent}% · <b>{g.done}</b> из {g.target}</span>
      </div>
      <span className="mystats-bar" role="progressbar" aria-label={`${GOAL_TITLE[kind]}: ${g.done} из ${g.target}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={g.percent}>
        <span style={{ width: `${g.percent}%` }} />
      </span>
      <span className="mystats-goal-foot hint small">
        {goalLeft(g.target, g.done, g.perDay)}
        {!compact && <> · <span className="mystats-basis">цель от Tish: {goalBasis(g.basis, g.average, kind)}</span></>}
      </span>
    </div>
  )
}

/**
 * «Мои цифры» строкой в «Моя клиника сегодня» (2026-12-14, владелец: «у меня оказывается 150 с чем-то приёмов и 75
 * пациентов… так у них цели появляются»): всего приёмов и пациентов, полоса цели месяца по приёмам от Tish. Нажать —
 * «Я → Мои цифры». Пока грузится или нечего показать — ничего: плитки ниже не прыгают.
 */
export function MyStatsStrip({ me }: { me: Me }) {
  const q = useMyStats(hasMyStats(me))
  const s = q.data
  if (!s) return null
  const goal = s.goals.find((g) => g.kind === 'VISITS')
  return (
    <button type="button" className="mystats-strip" onClick={() => openMine('me', 'stats')} aria-label="Мои цифры: все цифры">
      <span className="mystats-strip-top">
        <span><b className="num">{s.visits}</b> {visitsText(s.visits).replace(/^\d+ /, '')} · <b className="num">{s.patients}</b> {patientsText(s.patients).replace(/^\d+ /, '')} — всего</span>
        <span className="clinic-today-link" aria-hidden="true">Все цифры ›</span>
      </span>
      {goal && <GoalRow g={goal} compact />}
    </button>
  )
}

/** Страница «Мои цифры» (#/me/stats, блок «Я»): всё о своей работе и цели месяца от Tish; руководителю — ещё таблица врачей. */
export function MyStatsPage({ me }: { me: Me }) {
  const q = useMyStats(hasMyStats(me))
  const head = seesAllMoney(me)
  if (!hasMyStats(me)) {
    return (
      <section className="mystats-page">
        <p className="hint">Свои цифры есть у врача со своим приёмом.</p>
        {head && <ClinicTable />}
      </section>
    )
  }
  if (q.isError) return <section className="mystats-page"><p className="error" role="alert">Не удалось загрузить цифры — обновите страницу.</p></section>
  const s = q.data
  if (!s) return <section className="mystats-page"><p className="hint">Считаем…</p></section>
  const next = nextStep(s)
  const list = badges(s)
  const rank = rankText(s.rank)
  const busiest = weekdayName(s.busiestWeekday)
  return (
    <section className="mystats-page" aria-label="Мои цифры">
      <div className="mystats-hero more-card-block">
        <div className="mystats-big">
          <span><b className="num">{s.visits}</b>{visitsText(s.visits).replace(/^\d+/, '')}</span>
          <span><b className="num">{s.patients}</b>{patientsText(s.patients).replace(/^\d+/, '')}</span>
        </div>
        <p className="hint small">за всё время в Tish — приёмы «Состоялся»</p>
        {rank && <p className="mystats-rank">{rank}</p>}
        {list.length > 0 && (
          <ul className="mystats-badges" aria-label="Достижения">
            {list.map((b) => <li key={b.key}><span aria-hidden="true">{b.icon}</span> {b.title}</li>)}
          </ul>
        )}
        {next && (
          <div className="mystats-next">
            <span className="hint small">Следующая веха: <b>{next.title}</b> — осталось {next.left}</span>
            <span className="mystats-bar thin" aria-hidden="true"><span style={{ width: `${next.percent}%` }} /></span>
          </div>
        )}
      </div>

      <div className="more-card-block">
        <h2 className="more-block-title">Цели месяца от Tish</h2>
        {s.goals.map((g) => <GoalRow key={g.kind} g={g} />)}
        <p className="hint small">Цели Tish ставит сам — по вашим же числам за три месяца, на 1-е число. Рабочих дней до конца месяца: {s.workDaysLeft}.</p>
      </div>

      <div className="more-card-block">
        <h2 className="more-block-title">Этот месяц и прошлый</h2>
        <table className="mystats-compare">
          <thead><tr><th scope="col" /><th scope="col">Этот</th><th scope="col">Прошлый</th></tr></thead>
          <tbody>
            <tr><th scope="row">Приёмов</th><td className="num">{s.thisMonth.visits}</td><td className="num">{s.lastMonth.visits}</td></tr>
            <tr><th scope="row">Новых пациентов</th><td className="num">{s.thisMonth.newPatients}</td><td className="num">{s.lastMonth.newPatients}</td></tr>
            {s.thisMonth.revenueSom != null && (
              <tr><th scope="row">Выручка, сом</th><td className="num">{somNumber(s.thisMonth.revenueSom)}</td><td className="num">{somNumber(s.lastMonth.revenueSom ?? 0)}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="more-card-block mystats-facts">
        <h2 className="more-block-title">Интересное</h2>
        <ul>
          {s.rating != null && <li><span aria-hidden="true">⭐</span> Средняя оценка <b>{String(s.rating).replace('.', ',')}</b> — {s.reviews} {plural(s.reviews, 'оценка', 'оценки', 'оценок')}</li>}
          {s.returningPercent != null && <li><span aria-hidden="true">🔁</span> Возвращаются к вам: <b>{s.returningPercent}%</b> пациентов</li>}
          {busiest && <li><span aria-hidden="true">📅</span> Самый загруженный день — <b>{busiest}</b></li>}
          {s.topServices.length > 0 && (
            <li><span aria-hidden="true">🦷</span> Чаще всего за год: {s.topServices.map((t, i) => <span key={t.name}>{i > 0 && ', '}<b>{t.name}</b> ({t.count})</span>)}</li>
          )}
        </ul>
      </div>
      {head && <ClinicTable />}
    </section>
  )
}

/** Руководителю: все врачи — этот месяц против целей от Tish, оценки. */
function ClinicTable() {
  const q = useQuery({ queryKey: ['doctor-stats-clinic'], queryFn: () => unwrap(api.GET('/api/doctor-stats/clinic')), retry: false })
  if (!q.data?.rows.length) return null
  return (
    <div className="more-card-block">
      <h2 className="more-block-title">Врачи клиники в этом месяце</h2>
      <div className="mystats-table-wrap">
        <table className="mystats-table">
          <thead>
            <tr><th scope="col">Врач</th><th scope="col">Приёмы / цель</th><th scope="col">Новые / цель</th><th scope="col">Выручка</th><th scope="col">Оценка</th></tr>
          </thead>
          <tbody>
            {q.data.rows.map((r) => (
              <tr key={r.doctorId}>
                <th scope="row">{r.name}</th>
                <td className="num" data-label="Приёмы / цель">{r.visits} / {r.visitsGoal}</td>
                <td className="num" data-label="Новые / цель">{r.newPatients} / {r.newPatientsGoal}</td>
                <td className="num" data-label="Выручка">{r.revenueSom != null ? somNumber(r.revenueSom) : '—'}</td>
                <td className="num" data-label="Оценка">{r.rating != null ? `${String(r.rating).replace('.', ',')} (${r.reviews})` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint small">Это видит только руководитель. Врачу — только его цифры и, если он в тройке лучших, его место.</p>
    </div>
  )
}
