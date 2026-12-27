import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Capsule, GoalPlate } from '../layout/Capsule'
import { somText } from '../lib/time'
import { perDayNeeded, suggestedGoal } from './monthGoalMath'

type Forecast = Schemas['MonthForecastView']

const pct = (part: number, all: number) => (all > 0 ? Math.round((part / all) * 100) : 0)

/**
 * «Цель месяца» под плитками прогноза (идеи из исследования программ, V394 бэкенда): руководитель ставит цель по выручке
 * (и по новым пациентам — по желанию) прямо здесь, без «Настроек». Вид — как «Цели врачей» (layout/Capsule): крупно — сколько
 * % цели получено, капсула с выводом и засечками прогноза, ниже — чего не хватает и сколько нужно в рабочий день. Цели нет —
 * одна кнопка «Поставить цель» с подсказкой от прошлого месяца. Права — сервер (руководитель, который видит всех врачей, —
 * плитки видит только он).
 */
export function MonthGoal({ f }: { f: Forecast }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const has = f.goalSom != null || f.newPatientsGoal != null
  if (!has && !editing) {
    return (
      <div className="month-goal empty">
        <button type="button" className="btn ghost small" onClick={() => setEditing(true)}>🎯 Поставить цель месяца</button>
        <span className="hint small">Будет видно, успевает ли клиника</span>
      </div>
    )
  }
  if (editing) {
    return <GoalForm f={f} onDone={(saved) => {
      setEditing(false)
      if (saved) void client.invalidateQueries({ queryKey: ['appointments', 'month-forecast'] })
    }} />
  }
  const change = <button type="button" className="btn small" onClick={() => setEditing(true)}>Изменить цель</button>
  const goal = f.goalSom
  const fresh = f.newPatientsGoal
  if (goal == null) {
    // Цель только по новым пациентам: показываем её саму — число крупно, внутри капсулы — сколько осталось
    const left = (fresh ?? 0) - f.newPatientsSoFar
    return (
      <div className="month-goal" role="group" aria-label="Цель месяца">
        <GoalPlate wide tone={left > 0 ? 'accent' : 'done'} over="Цель месяца" value={f.newPatientsSoFar} unit={` из ${fresh}`} caption="новых пациентов" foot={change}>
          <Capsule size="lg" percent={pct(f.newPatientsSoFar, fresh ?? 0)} tone={left > 0 ? 'accent' : 'done'} label={`Новых пациентов: ${f.newPatientsSoFar} из ${fresh}`}>
            <span role="status">{left > 0 ? `Осталось ${left}` : 'Цель выполнена'}</span>
          </Capsule>
        </GoalPlate>
      </div>
    )
  }
  const got = pct(f.soFarSom, goal)
  const forecast = pct(f.forecastSom, goal)
  const done = f.soFarSom >= goal
  const reaches = f.forecastSom >= goal
  const need = perDayNeeded(f)
  const tone = done ? 'done' : reaches ? 'accent' : 'behind'
  return (
    <div className="month-goal" role="group" aria-label="Цель месяца">
      <GoalPlate wide tone={tone} over="Цель месяца" value={got} unit="%" caption={<>от цели <span className="num">{somText(goal)}</span></>} foot={change}
        rowsLabel="Цель месяца: числа" rows={[
          ...(done ? [] : [{ label: 'Прогноз на конец месяца', value: <span className="num">{forecast}%</span>, mark: !reaches }]),
          ...(reaches ? [] : [{ label: 'По прогнозу не хватит', value: <span className="num">{somText(goal - f.forecastSom)}</span> }]),
          ...(!reaches && need > 0 && f.workDaysLeft > 0 ? [{ label: 'Нужно в рабочий день', value: <span className="num">≈ {somText(need)}</span> }] : []),
          ...(fresh == null ? [] : [{ label: 'Новых пациентов', value: <span className="num">{f.newPatientsSoFar} из {fresh}{f.newPatientsSoFar >= fresh ? ' ✅' : ''}</span> }]),
        ]}>
        <Capsule size="lg" percent={got} tone={tone} label="Получено от цели"
          mark={reaches ? undefined : { at: forecast, title: `Прогноз на конец месяца: ${forecast}% цели` }}>
          <span role="status">{done ? 'Цель выполнена' : reaches ? 'Идём к цели' : 'Отстаём от цели'}</span>
        </Capsule>
      </GoalPlate>
    </div>
  )
}

function GoalForm({ f, onDone }: { f: Forecast; onDone: (saved: boolean) => void }) {
  const hint = suggestedGoal(f.lastMonthSom)
  const [revenue, setRevenue] = useState(f.goalSom != null ? String(f.goalSom) : hint != null ? String(hint) : '')
  const [fresh, setFresh] = useState(f.newPatientsGoal != null ? String(f.newPatientsGoal) : '')
  const save = useMutation<Schemas['MonthGoalsGoal'], ApiError, { revenueSom?: number; newPatients?: number }>({
    mutationFn: (body) => unwrap(api.PUT('/api/appointments/month-goal', { params: { query: { month: f.month } }, body })),
    onSuccess: () => onDone(true),
  })
  const num = (v: string) => {
    const n = Number(v.replace(/\s/g, ''))
    return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate({ revenueSom: num(revenue), newPatients: num(fresh) })
  }
  const had = f.goalSom != null || f.newPatientsGoal != null
  return (
    <form className="month-goal form" onSubmit={submit} aria-label="Цель месяца">
      <label className="field">
        <span>Выручка за месяц, сом</span>
        <input inputMode="numeric" value={revenue} onChange={(e) => setRevenue(e.target.value)} aria-label="Цель по выручке, сом"
          aria-invalid={Boolean(save.error?.fieldErrors.revenueSom)} />
        {hint != null && f.goalSom == null && <span className="hint small">Подсказка: прошлый месяц + 10%</span>}
      </label>
      <label className="field">
        <span>Новых пациентов <span className="hint">(необязательно)</span></span>
        <input inputMode="numeric" value={fresh} onChange={(e) => setFresh(e.target.value)} aria-label="Цель по новым пациентам" />
      </label>
      <div className="month-goal-buttons">
        <button type="submit" className="btn primary" disabled={save.isPending}>{save.isPending ? 'Сохраняем…' : 'Сохранить'}</button>
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>Отмена</button>
        {had && <button type="button" className="btn ghost" disabled={save.isPending} onClick={() => save.mutate({})}>Убрать цель</button>}
      </div>
      {save.error && <p className="error" role="alert">{save.error.fieldErrors.revenueSom ?? save.error.fieldErrors.newPatients ?? save.error.message}</p>}
    </form>
  )
}
