import { useQuery } from '@tanstack/react-query'
import { Fragment, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'
import { Capsule, CapsuleDrop, GoalPlate, type CapsuleTone } from '../layout/Capsule'
import { Segments } from '../layout/Segments'
import { Select } from '../layout/Select'
import './doctorGoals.css'
import {
  daysLeft, GOAL_SORTS, GOAL_STATE_TEXT, goalState, goalsSummary, initials, metricHint, metricState, monthName, monthPace, sortGoals, useClinicGoals,
  type GoalSort, type GoalState,
} from './doctorGoalsMath'

type Row = Schemas['DoctorStatsRow']

/** Цвет капсулы: в темпе — цвет программы, отстаёт — мягкий тёплый, выполнено — зелёный. */
const TONE: Record<GoalState, CapsuleTone> = { ontrack: 'accent', behind: 'behind', done: 'done' }

/**
 * Одна цель врача: крупно — сколько сделано, рядом — из скольких, под ними капсула: заливка — сколько выполнено, засечки — где
 * надо быть сегодня, внутри — вывод словами («Осталось 11 · по 2 в день»).
 */
function Metric({ title, done, target, percent, pace, days }: { title: string; done: number; target: number; percent: number; pace: number; days: number }) {
  const state = metricState(done, target, percent, pace)
  const marked = pace > 0 && pace < 100 && percent < 100
  const today = Math.round((target * pace) / 100)
  return (
    <div className="dgoals-metric" data-state={state}>
      <span className="dgoals-metric-title">{title}</span>
      <span className="dgoals-metric-num num"><b>{done}</b> из {target}</span>
      <Capsule percent={percent} tone={TONE[state]} label={`${title}: ${done} из ${target}`}
        mark={marked ? { at: pace, title: `Где надо быть сегодня: ${today} из ${target}` } : undefined}>{metricHint(done, target, days)}</Capsule>
    </div>
  )
}

/**
 * Врачи строками во всю ширину (2026-12-25, владелец: «мне вообще не нравится»): слева — кто и общий итог «каплей», справа
 * — три цели капсулами. Прежние узкие карточки при одном-двух врачах оставляли пол-экрана пустым, а «9 из 20» терялось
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
              {/* Врач один — тот же процент уже в итоге месяца сверху */}
              {rows.length > 1 && <CapsuleDrop percent={r.goalPercent} tone={TONE[state]} label="Цель месяца" />}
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
 * Итог месяца — как счёт в банке (2026-12-27, по снимку владельца): крупно средний % цели, капсула с выводом словами и
 * засечками «где надо быть сегодня», ниже — сколько осталось. «Выполнили цель» — только когда врачей несколько: «0 из 1»
 * ничего не говорит.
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
    fresh > 0 && `${fresh} ${plural(fresh, 'новый пациент', 'новых пациента', 'новых пациентов')}`].filter((t): t is string => Boolean(t))
  const what = s.count > 1 ? 'В среднем по врачам' : 'Цель месяца'
  return (
    <GoalPlate wide tone={TONE[state]} value={s.average} unit="%" caption={s.count > 1 ? 'цели, в среднем по врачам' : 'цели месяца'}
      over={`${monthName(month)}${going && days > 0 ? ` · ${plural(days, 'остался', 'осталось', 'осталось')} ${days} ${plural(days, 'день', 'дня', 'дней')}` : ''}`}
      rowsLabel="Итог по целям" rows={[
        // На узком телефоне строка переносится между «приёмов» и «новых пациентов», а не посреди слов
        ...(left.length > 0 && s.count > 0 ? [{ label: 'До цели', value: left.map((t, i) => <Fragment key={t}>{i > 0 && ' и '}<span className="nowrap">{t}</span></Fragment>) }] : []),
        ...(going ? [{ label: 'Где надо быть сегодня', value: <span className="num">{pace}%</span>, mark: true }] : []),
        ...(s.count > 1 ? [{ label: 'Выполнили цель', value: `${s.reached} из ${s.count} ${plural(s.count, 'врача', 'врачей', 'врачей')}` }] : []),
      ]}>
      <Capsule size="lg" percent={s.average} tone={TONE[state]} label={`${what}: ${s.average}%`}
        mark={going && s.average < 100 ? { at: pace, title: `Где надо быть сегодня: ${pace}%` } : undefined}>
        {state === 'done' ? 'Цели месяца выполнены' : !going ? `Выполнено ${s.average}% цели` : state === 'ontrack' ? 'Идём в темпе' : 'Отстаём от темпа'}
      </Capsule>
    </GoalPlate>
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
      <Summary rows={q.data.rows} month={q.data.month} />
      <div className="dgoals-toolbar">
        <h2>Врачи клиники</h2>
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
        <SortSwitch sort={sort} onChange={setSort} />
      </div>
      {rows.length ? <GoalCards rows={rows} label="Врачи" pace={pace} days={daysLeft(q.data.month)} /> : <p className="hint">Никого не нашли — измените фильтры.</p>}
      <p className="hint small">Месяц {q.data.month}. Цели — те же, что видят врач и руководитель: на 20% больше среднего врача за три месяца.</p>
    </section>
  )
}
