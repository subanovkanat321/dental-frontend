import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'
import { Segments } from '../layout/Segments'
import { Select } from '../layout/Select'
import './doctorGoals.css'
import {
  daysLeft, GOAL_SORTS, GOAL_STATE_TEXT, goalState, goalsSummary, initials, metricHint, metricState, monthName, monthPace, sortGoals, useClinicGoals,
  type GoalSort, type GoalState,
} from './doctorGoalsMath'

type Row = Schemas['DoctorStatsRow']

/**
 * Одна цель врача плиткой: крупно — сколько сделано, рядом — из скольких, полоса с отметкой «где надо быть сегодня» и
 * подпись словами («Осталось 11, это по 2 в день»). Отстаёт — плитка мягко-жёлтая, выполнена — зелёная.
 */
function Metric({ title, done, target, percent, pace, days }: { title: string; done: number; target: number; percent: number; pace: number; days: number }) {
  const state = metricState(done, target, percent, pace)
  const marked = pace > 0 && pace < 100 && percent < 100
  const today = Math.round((target * pace) / 100)
  return (
    <div className="dgoals-metric" data-state={state}>
      <span className="dgoals-metric-title">{title}{state === 'done' && <span className="dgoals-check" aria-hidden="true">✓</span>}</span>
      <span className="dgoals-metric-num num"><b>{done}</b> из {target}</span>
      <span className="dgoals-track" title={marked ? `Где надо быть сегодня: ${today} из ${target}` : undefined}>
        <span className="dgoals-fill" role="progressbar" aria-label={`${title}: ${done} из ${target}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${Math.min(percent, 100)}%` }} />
        </span>
        {marked && <i className="dgoals-pace" style={{ left: `${pace}%` }} aria-hidden="true" />}
      </span>
      <span className="dgoals-metric-hint">{metricHint(done, target, days)}</span>
    </div>
  )
}

/** Кольцо % цели: заполняется по кругу, число — в центре; точка на кольце — где надо быть сегодня (темп месяца). */
function Ring({ percent, state, pace, label }: { percent: number; state: GoalState; pace: number; label: string }) {
  const r = 42
  const length = 2 * Math.PI * r
  const filled = (Math.min(percent, 100) / 100) * length
  const angle = (pace / 100) * 2 * Math.PI - Math.PI / 2
  return (
    <span className="dgoals-ring" data-state={state} role="img" aria-label={`${label}: ${percent}%`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="dgoals-ring-bg" />
        {percent > 0 && <circle cx="50" cy="50" r={r} className="dgoals-ring-fill" strokeDasharray={`${filled} ${length}`} transform="rotate(-90 50 50)" />}
        {pace > 0 && pace < 100 && percent < 100 && <circle cx={50 + r * Math.cos(angle)} cy={50 + r * Math.sin(angle)} r="3.4" className="dgoals-ring-pace" />}
      </svg>
      <span className="dgoals-ring-num num">{percent}<small>%</small></span>
    </span>
  )
}

/**
 * Врачи строками во всю ширину (2026-12-25, владелец: «мне вообще не нравится»): слева — кто и общий итог кольцом, справа
 * — три цели плитками. Прежние узкие карточки при одном-двух врачах оставляли пол-экрана пустым, а «9 из 20» терялось
 * мелкой строкой. Те же цели, что у врача в «Моих цифрах»; руководителю и владельцу платформы (с клиникой).
 */
function GoalCards({ rows, label, pace, days }: { rows: Row[]; label: string; pace: number; days: number }) {
  return (
    <ul className="dgoals-list" aria-label={label}>
      {rows.map((r) => {
        const state = goalState(r.goalPercent, pace)
        return (
          <li key={r.doctorId} className="dgoals-card" data-state={state}>
            <div className="dgoals-who">
              <span className="dgoals-avatar" aria-hidden="true">{r.photoUrl ? <img src={r.photoUrl} alt="" /> : initials(r.name)}</span>
              <span className="dgoals-name">
                <b>{r.name}</b>
                {r.clinicName && <span className="hint small">{r.clinicName}</span>}
                <span className="dgoals-state" data-state={state}>{GOAL_STATE_TEXT[state]}</span>
              </span>
              {/* Врач один — то же кольцо уже в итоге месяца сверху */}
              {rows.length > 1 && <Ring percent={r.goalPercent} state={state} pace={pace} label="Цель месяца" />}
            </div>
            <div className="dgoals-metrics">
              <Metric title="Приёмы" done={r.visits} target={r.visitsGoal} percent={r.visitsPercent} pace={pace} days={days} />
              <Metric title="Новые пациенты" done={r.newPatients} target={r.newPatientsGoal} percent={r.newPatientsPercent} pace={pace} days={days} />
              {/* «Всего пациентов» — итог к концу месяца, растёт не с нуля: темп и «по N в день» тут обманули бы */}
              <Metric title="Пациентов всего" done={r.patients} target={r.patientsGoal} percent={r.patientsPercent} pace={0} days={0} />
            </div>
            {(r.rating != null || r.revenueSom != null) && (
              <p className="dgoals-foot">
                {/* Ноль выручки — обычно оплаты не отмечены в «Кассе»: не кричим «0 сом», а приглушаем */}
                {r.revenueSom != null && (r.revenueSom > 0
                  ? <span>Выручка <b className="num">{somNumber(r.revenueSom)}</b> сом</span>
                  : <span className="quiet">Выручки пока нет</span>)}
                {r.rating != null && <span>★ <b className="num">{String(r.rating).replace('.', ',')}</b> · {r.reviews} {plural(r.reviews, 'оценка', 'оценки', 'оценок')}</span>}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Итог месяца одной цветной карточкой: кольцо среднего % цели с точкой темпа, вывод словами и сколько осталось. Счётчики
 * «врачей / выполнили» — только когда врачей несколько: «1 врач, 0 выполнили» ничего не говорит.
 */
function Summary({ rows, month }: { rows: Row[]; month: string }) {
  const s = goalsSummary(rows)
  const pace = monthPace(month)
  const days = daysLeft(month)
  const going = pace > 0 && pace < 100
  const state = goalState(s.average, pace)
  const visits = rows.reduce((n, r) => n + Math.max(0, r.visitsGoal - r.visits), 0)
  const fresh = rows.reduce((n, r) => n + Math.max(0, r.newPatientsGoal - r.newPatients), 0)
  const left = [visits > 0 && `${visits} ${plural(visits, 'приём', 'приёма', 'приёмов')}`,
    fresh > 0 && `${fresh} ${plural(fresh, 'новый пациент', 'новых пациента', 'новых пациентов')}`].filter(Boolean).join(' и ')
  return (
    <div className="dgoals-hero">
      <Ring percent={s.average} state={state} pace={pace} label={s.count > 1 ? 'В среднем по врачам' : 'Цель месяца'} />
      <div className="dgoals-hero-text">
        <span className="dgoals-hero-month">{monthName(month)}{going && days > 0 && ` · ${plural(days, 'остался', 'осталось', 'осталось')} ${days} ${plural(days, 'день', 'дня', 'дней')}`}</span>
        <b className="dgoals-hero-title">{state === 'done' ? 'Цели месяца выполнены' : !going ? `Выполнено ${s.average}% цели` : state === 'ontrack' ? 'Идём в темпе' : 'Отстаём от темпа'}</b>
        {left && s.count > 0 && <span className="dgoals-hero-left">До цели: {left}</span>}
      </div>
      {(s.count > 1 || going) && (
        <dl className="dgoals-hero-stats" aria-label="Итог по целям">
          {s.count > 1 && <div><dt>Врачей</dt><dd className="num">{s.count}</dd></div>}
          {s.count > 1 && <div><dt>Выполнили цель</dt><dd className="num">{s.reached}</dd></div>}
          {going && <div><dt>Месяц прошёл</dt><dd className="num">{pace}%</dd></div>}
        </dl>
      )}
    </div>
  )
}

/** Что значат отметки: точка на кольце и чёрточка на полосе. Без темпа (месяц не идёт) отметок нет — и подписи тоже. */
function Legend({ pace }: { pace: number }) {
  if (pace <= 0 || pace >= 100) return null
  return <span className="dgoals-legend"><i className="dgoals-pace-sample" aria-hidden="true" />Отметка — где надо быть сегодня</span>
}

/** Порядок карточек — компактным переключателем справа от заголовка списка (был большой выпадающий список). */
function SortSwitch({ sort, onChange }: { sort: GoalSort; onChange: (s: GoalSort) => void }) {
  return <Segments label="Порядок врачей" className="dgoals-sort" value={sort} onChange={onChange} options={GOAL_SORTS.map(([value, label]) => ({ value, label }))} />
}

/** «Я → Цели врачей» (#/me/goals) руководителю: все врачи клиники с целями месяца от Tish. */
export function ClinicGoalsPage() {
  const q = useClinicGoals(true)
  const [sort, setSort] = useState<GoalSort>('goal')
  if (q.isError) return <section className="dgoals-page"><p className="error" role="alert">Цели врачей видит руководитель клиники.</p></section>
  if (!q.data) return <section className="dgoals-page"><p className="hint">Считаем…</p></section>
  if (!q.data.rows.length) return <section className="dgoals-page"><p className="hint">В клинике пока нет работающих врачей.</p></section>
  const pace = monthPace(q.data.month)
  return (
    <section className="dgoals-page" aria-label="Цели врачей">
      <Summary rows={q.data.rows} month={q.data.month} />
      <div className="dgoals-toolbar">
        <h2>Врачи клиники</h2>
        <Legend pace={pace} />
        {/* Одного врача сортировать не с кем */}
        {q.data.rows.length > 1 && <SortSwitch sort={sort} onChange={setSort} />}
      </div>
      <GoalCards rows={sortGoals(q.data.rows, sort)} label="Врачи клиники" pace={pace} days={daysLeft(q.data.month)} />
      <p className="hint small">Цели ставит Tish: на 20% больше среднего врача за три месяца. Процент цели — среднее по приёмам и новым пациентам. Врач видит только свои цифры.</p>
    </section>
  )
}

/**
 * «Платформа → Цели врачей» (владелец): врачи всех клиник с теми же целями от Tish. Фильтры: клиника, поиск по имени,
 * порядок и «только отстающие» (меньше 50% цели). Выручки нет — по всем клиникам её не считаем.
 */
export function PlatformGoalsTab() {
  const q = useQuery({ queryKey: ['platform-doctor-goals'], queryFn: () => unwrap(api.GET('/api/platform/doctor-goals')), retry: false })
  const [clinic, setClinic] = useState('')
  const [text, setText] = useState('')
  const [sort, setSort] = useState<GoalSort>('goal')
  const [behind, setBehind] = useState(false)
  if (q.isError) return <section className="card-block"><p className="error" role="alert">Цели врачей не загрузились: {q.error.message}</p></section>
  if (!q.data) return <section className="card-block"><p className="hint">Считаем…</p></section>
  const clinics = [...new Map(q.data.rows.filter((r) => r.clinicId != null).map((r) => [r.clinicId!, r.clinicName ?? `Клиника ${r.clinicId}`])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'ru'))
  const needle = text.trim().toLowerCase()
  const rows = sortGoals(q.data.rows.filter((r) => (!clinic || String(r.clinicId) === clinic)
    && (!needle || r.name.toLowerCase().includes(needle)) && (!behind || r.goalPercent < 50)), sort)
  const pace = monthPace(q.data.month)
  return (
    <section className="card-block dgoals-page platform-goals" aria-label="Цели врачей всех клиник">
      {rows.length > 0 && <Summary rows={rows} month={q.data.month} />}
      <div className="dgoals-filters">
        <label className="field"><span>Клиника</span>
          <Select value={clinic} onChange={(e) => setClinic(String(e.target.value))} aria-label="Клиника">
            <option value="">Все клиники</option>
            {clinics.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}
          </Select>
        </label>
        <label className="field"><span>Врач</span>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Имя врача" aria-label="Поиск врача" />
        </label>
        <label className="check dgoals-behind"><input type="checkbox" checked={behind} onChange={(e) => setBehind(e.target.checked)} /> Только отстающие (меньше 50%)</label>
      </div>
      <div className="dgoals-toolbar">
        <h2>Врачи</h2>
        <Legend pace={pace} />
        <SortSwitch sort={sort} onChange={setSort} />
      </div>
      {rows.length ? <GoalCards rows={rows} label="Врачи" pace={pace} days={daysLeft(q.data.month)} /> : <p className="hint">Никого не нашли — измените фильтры.</p>}
      <p className="hint small">Месяц {q.data.month}. Цели — те же, что видят врач и руководитель: на 20% больше среднего врача за три месяца.</p>
    </section>
  )
}
