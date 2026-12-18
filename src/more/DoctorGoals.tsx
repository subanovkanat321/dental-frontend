import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'
import { Segments } from '../layout/Segments'
import { Select } from '../layout/Select'
import './myStats.css'
import './doctorGoals.css'
import {
  GOAL_SORTS, GOAL_STATE_TEXT, goalState, goalsSummary, initials, monthPace, sortGoals, useClinicGoals, type GoalSort, type GoalState,
} from './doctorGoalsMath'

type Row = Schemas['DoctorStatsRow']

/** Полоса цели: сделано из цели, метка темпа месяца (где надо быть сегодня; pace 0 — без метки) и «ещё N» до цели. */
function Bar({ title, done, target, percent, pace }: { title: string; done: number; target: number; percent: number; pace: number }) {
  const left = Math.max(0, target - done)
  const marked = pace > 0 && pace < 100 && percent < 100
  // Подсказка при наведении на всю полосу (метка узкая, в неё трудно попасть мышью)
  const tip = marked ? `Где надо быть сегодня: ${Math.round((target * pace) / 100)} из ${target}` : undefined
  return (
    <div className="dgoals-bar">
      <span className="dgoals-bar-head">
        <span>{title}</span>
        <span className="num"><b>{done}</b> из {target}{left > 0 ? <span className="dgoals-left"> · ещё {left}</span> : <span className="dgoals-left ok"> ✓</span>}</span>
      </span>
      <span className="dgoals-track" title={tip}>
        <span className="mystats-bar" role="progressbar" aria-label={`${title}: ${done} из ${target}`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-done={percent >= 100 || undefined}>
          <span style={{ width: `${Math.min(percent, 100)}%` }} />
        </span>
        {marked && <i className="dgoals-pace" style={{ left: `${pace}%` }} aria-hidden="true" />}
      </span>
    </div>
  )
}

/** Кольцо % цели месяца: заполняется по кругу, число — в центре. */
function Ring({ percent, state }: { percent: number; state: GoalState }) {
  const r = 21
  const length = 2 * Math.PI * r
  const filled = (Math.min(percent, 100) / 100) * length
  return (
    <span className="dgoals-ring" data-state={state} role="img" aria-label={`Цель месяца: ${percent}%`}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r={r} className="dgoals-ring-bg" />
        <circle cx="28" cy="28" r={r} className="dgoals-ring-fill" strokeDasharray={`${filled} ${length}`} transform="rotate(-90 28 28)" />
      </svg>
      <span className="dgoals-ring-num num">{percent}%</span>
    </span>
  )
}

/**
 * Карточки врачей с целями месяца от Tish (те же, что у врача в «Моих цифрах»): кольцо % цели — среднее по приёмам и
 * новым пациентам, статус по темпу месяца; полосы приёмов, новых пациентов и «всего пациентов к концу месяца» с меткой
 * «где надо быть сегодня»; оценка и выручка, если есть. Руководителю («Я → Цели врачей») и владельцу платформы
 * («Платформа → Цели врачей», с клиникой). Дизайн — 2026-12-15.
 */
function GoalCards({ rows, label, pace }: { rows: Row[]; label: string; pace: number }) {
  return (
    <ul className="dgoals-list" aria-label={label}>
      {rows.map((r) => {
        const state = goalState(r.goalPercent, pace)
        return (
          <li key={r.doctorId} className="dgoals-card" data-state={state}>
            <div className="dgoals-head">
              <span className="dgoals-avatar" aria-hidden="true">{r.photoUrl ? <img src={r.photoUrl} alt="" /> : initials(r.name)}</span>
              <span className="dgoals-name">
                <b>{r.name}</b>
                {r.clinicName && <span className="hint small">{r.clinicName}</span>}
                <span className="dgoals-state" data-state={state}>{GOAL_STATE_TEXT[state]}</span>
              </span>
              <Ring percent={r.goalPercent} state={state} />
            </div>
            <Bar title="Приёмы" done={r.visits} target={r.visitsGoal} percent={r.visitsPercent} pace={pace} />
            <Bar title="Новые пациенты" done={r.newPatients} target={r.newPatientsGoal} percent={r.newPatientsPercent} pace={pace} />
            {/* «Всего пациентов» — итог к концу месяца, растёт не с нуля: метка темпа тут обманула бы */}
            <Bar title="Пациентов всего" done={r.patients} target={r.patientsGoal} percent={r.patientsPercent} pace={0} />
            {(r.rating != null || r.revenueSom != null) && (
              <p className="dgoals-foot">
                {r.rating != null && <span className="dgoals-chip">★ <b className="num">{String(r.rating).replace('.', ',')}</b> · {r.reviews} {plural(r.reviews, 'оценка', 'оценки', 'оценок')}</span>}
                {/* Ноль выручки — обычно оплаты не отмечены в «Кассе»: не кричим «0 сом», а приглушаем */}
                {r.revenueSom != null && (r.revenueSom > 0
                  ? <span className="dgoals-chip">Выручка <b className="num">{somNumber(r.revenueSom)}</b> сом</span>
                  : <span className="dgoals-chip quiet">Выручки пока нет</span>)}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Сводка одной карточкой-полосой (2026-12-18, владелец: «сделай красивее»): три крупных числа и справа «месяц прошёл
 * на N%» мини-полосой с понятной подписью, что значит отметка на полосах врачей (вместо загадочной «|»-легенды).
 */
function Summary({ rows, pace }: { rows: Row[]; pace: number }) {
  const s = goalsSummary(rows)
  return (
    <div className="card-block dgoals-summary-card">
      <div className="dgoals-summary" aria-label="Итог по целям">
        <span className="dgoals-tile"><b className="num">{s.count}</b> {plural(s.count, 'врач', 'врача', 'врачей')}</span>
        <span className="dgoals-tile"><b className="num">{s.average}%</b> в среднем</span>
        <span className="dgoals-tile ok"><b className="num">{s.reached}</b> {plural(s.reached, 'выполнил', 'выполнили', 'выполнили')} цель</span>
      </div>
      {pace > 0 && pace < 100 && (
        <div className="dgoals-month" aria-label="Темп месяца">
          <span className="dgoals-month-head"><span>Месяц прошёл на</span> <b className="num">{pace}%</b></span>
          <span className="dgoals-month-bar" aria-hidden="true"><span style={{ width: `${pace}%` }} /></span>
          <span className="hint small dgoals-legend"><i className="dgoals-pace-sample" aria-hidden="true" />Отметка на полосах — где надо быть сегодня, чтобы успеть к концу месяца</span>
        </div>
      )}
    </div>
  )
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
      <Summary rows={q.data.rows} pace={pace} />
      <div className="dgoals-toolbar">
        <h2>Врачи клиники</h2>
        <SortSwitch sort={sort} onChange={setSort} />
      </div>
      <GoalCards rows={sortGoals(q.data.rows, sort)} label="Врачи клиники" pace={pace} />
      <p className="hint small">Цели ставит Tish — на 20% больше среднего врача за три месяца; % цели — среднее по приёмам и новым пациентам. Врач видит только свои цифры.</p>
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
      <Summary rows={rows} pace={pace} />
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
        <SortSwitch sort={sort} onChange={setSort} />
      </div>
      {rows.length ? <GoalCards rows={rows} label="Врачи" pace={pace} /> : <p className="hint">Никого не нашли — измените фильтры.</p>}
      <p className="hint small">Месяц {q.data.month}. Цели — те же, что видят врач и руководитель: на 20% больше среднего врача за три месяца.</p>
    </section>
  )
}
