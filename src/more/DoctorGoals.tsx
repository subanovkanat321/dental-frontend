import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'
import { Select } from '../layout/Select'
import './myStats.css'
import './doctorGoals.css'
import { GOAL_SORTS, goalsSummary, sortGoals, useClinicGoals, type GoalSort } from './doctorGoalsMath'

type Row = Schemas['DoctorStatsRow']

function Bar({ title, done, target, percent }: { title: string; done: number; target: number; percent: number }) {
  return (
    <div className="dgoals-bar">
      <span className="dgoals-bar-head"><span>{title}</span><span className="num"><b>{done}</b> из {target}</span></span>
      <span className="mystats-bar thin" role="progressbar" aria-label={`${title}: ${done} из ${target}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </span>
    </div>
  )
}

/** Тон процента: цель выполнена — зелёный, отстаёт (<50%) — жёлтый (без красного: не стыдим). */
const tone = (p: number) => (p >= 100 ? 'done' : p < 50 ? 'behind' : undefined)

/**
 * Карточки врачей с целями месяца от Tish (те же, что у врача в «Моих цифрах»): % цели крупно — среднее по приёмам и
 * новым пациентам; полосы приёмов, новых пациентов и «всего пациентов к концу месяца»; оценка и выручка, если есть.
 * Руководителю («Я → Цели врачей») и владельцу платформы («Платформа → Цели врачей», с клиникой).
 */
function GoalCards({ rows, label }: { rows: Row[]; label: string }) {
  return (
    <ul className="dgoals-list" aria-label={label}>
      {rows.map((r) => (
        <li key={r.doctorId} className="dgoals-card">
          <div className="dgoals-head">
            <span className="dgoals-name">
              <b>{r.name}</b>
              {r.clinicName && <span className="hint small">{r.clinicName}</span>}
            </span>
            <span className="dgoals-percent num" data-tone={tone(r.goalPercent)} aria-label={`Цель месяца: ${r.goalPercent}%`}>{r.goalPercent}%</span>
          </div>
          <Bar title="Приёмы" done={r.visits} target={r.visitsGoal} percent={r.visitsPercent} />
          <Bar title="Новые пациенты" done={r.newPatients} target={r.newPatientsGoal} percent={r.newPatientsPercent} />
          <Bar title="Пациентов всего" done={r.patients} target={r.patientsGoal} percent={r.patientsPercent} />
          {(r.rating != null || r.revenueSom != null) && (
            <p className="dgoals-foot hint small">
              {r.rating != null && <span>⭐ {String(r.rating).replace('.', ',')} · {r.reviews} {plural(r.reviews, 'оценка', 'оценки', 'оценок')}</span>}
              {r.revenueSom != null && <span>Выручка {somNumber(r.revenueSom)} сом</span>}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

function Summary({ rows }: { rows: Row[] }) {
  const s = goalsSummary(rows)
  return (
    <div className="dgoals-summary" aria-label="Итог по целям">
      <span><b className="num">{s.count}</b> {plural(s.count, 'врач', 'врача', 'врачей')}</span>
      <span><b className="num">{s.average}%</b> в среднем</span>
      <span><b className="num">{s.reached}</b> {plural(s.reached, 'выполнил', 'выполнили', 'выполнили')} цель</span>
    </div>
  )
}

/** «Я → Цели врачей» (#/me/goals) руководителю: все врачи клиники с целями месяца от Tish. */
export function ClinicGoalsPage() {
  const q = useClinicGoals(true)
  const [sort, setSort] = useState<GoalSort>('goal')
  if (q.isError) return <section className="dgoals-page"><p className="error" role="alert">Цели врачей видит руководитель клиники.</p></section>
  if (!q.data) return <section className="dgoals-page"><p className="hint">Считаем…</p></section>
  if (!q.data.rows.length) return <section className="dgoals-page"><p className="hint">В клинике пока нет работающих врачей.</p></section>
  return (
    <section className="dgoals-page" aria-label="Цели врачей">
      <Summary rows={q.data.rows} />
      <label className="field dgoals-sort"><span>Порядок</span>
        <Select value={sort} onChange={(e) => setSort(e.target.value as GoalSort)} aria-label="Порядок врачей">
          {GOAL_SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </Select>
      </label>
      <GoalCards rows={sortGoals(q.data.rows, sort)} label="Врачи клиники" />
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
  return (
    <section className="card-block dgoals-page platform-goals" aria-label="Цели врачей всех клиник">
      <Summary rows={rows} />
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
      {rows.length ? <GoalCards rows={rows} label="Врачи" /> : <p className="hint">Никого не нашли — измените фильтры.</p>}
      <p className="hint small">Месяц {q.data.month}. Цели — те же, что видят врач и руководитель: на 20% больше среднего врача за три месяца.</p>
    </section>
  )
}
