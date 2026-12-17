import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'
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
  return (
    <div className="dgoals-bar">
      <span className="dgoals-bar-head">
        <span>{title}</span>
        <span className="num"><b>{done}</b> из {target}{left > 0 ? <span className="dgoals-left"> · ещё {left}</span> : <span className="dgoals-left ok"> ✓</span>}</span>
      </span>
      <span className="dgoals-track">
        <span className="mystats-bar" role="progressbar" aria-label={`${title}: ${done} из ${target}`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-done={percent >= 100 || undefined}>
          <span style={{ width: `${Math.min(percent, 100)}%` }} />
        </span>
        {pace > 0 && pace < 100 && percent < 100 && <i className="dgoals-pace" style={{ left: `${pace}%` }} aria-hidden="true" />}
      </span>
    </div>
  )
}

/** Кольцо % цели месяца: заполняется по кругу, число — в центре. */
function Ring({ percent, state }: { percent: number; state: GoalState }) {
  const r = 22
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
                {r.rating != null && <span className="dgoals-chip">⭐ {String(r.rating).replace('.', ',')} · {r.reviews} {plural(r.reviews, 'оценка', 'оценки', 'оценок')}</span>}
                {r.revenueSom != null && <span className="dgoals-chip">Выручка {somNumber(r.revenueSom)} сом</span>}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Summary({ rows, pace }: { rows: Row[]; pace: number }) {
  const s = goalsSummary(rows)
  return (
    <>
      <div className="dgoals-summary" aria-label="Итог по целям">
        <span className="dgoals-tile"><b className="num">{s.count}</b> {plural(s.count, 'врач', 'врача', 'врачей')}</span>
        <span className="dgoals-tile"><b className="num">{s.average}%</b> в среднем</span>
        <span className="dgoals-tile ok"><b className="num">{s.reached}</b> {plural(s.reached, 'выполнил', 'выполнили', 'выполнили')} цель</span>
      </div>
      {pace > 0 && pace < 100 && (
        <p className="hint small dgoals-legend"><i className="dgoals-pace-sample" aria-hidden="true" /> — где надо быть сегодня: прошло {pace}% месяца</p>
      )}
    </>
  )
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
      <label className="field dgoals-sort"><span>Порядок</span>
        <Select value={sort} onChange={(e) => setSort(e.target.value as GoalSort)} aria-label="Порядок врачей">
          {GOAL_SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </Select>
      </label>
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
        <label className="field"><span>Порядок</span>
          <Select value={sort} onChange={(e) => setSort(e.target.value as GoalSort)} aria-label="Порядок врачей">
            {GOAL_SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </Select>
        </label>
        <label className="check dgoals-behind"><input type="checkbox" checked={behind} onChange={(e) => setBehind(e.target.checked)} /> Только отстающие (меньше 50%)</label>
      </div>
      {rows.length ? <GoalCards rows={rows} label="Врачи" pace={pace} /> : <p className="hint">Никого не нашли — измените фильтры.</p>}
      <p className="hint small">Месяц {q.data.month}. Цели — те же, что видят врач и руководитель: на 20% больше среднего врача за три месяца.</p>
    </section>
  )
}
