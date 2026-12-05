import { useState } from 'react'

import type { Schemas } from '../api/client'
import { CloseButton } from '../layout/SheetHead'
import { todayIn } from '../lib/time'
import { approxSom, planPatients, seesPlans, usePlanTotals } from './planWaiting'
import './planTile.css'

type Me = Schemas['BookingViewsMe']

/** Скрыли плитку — до завтра (в памяти устройства только дата, без пациентов). */
const HIDDEN_KEY = 'dental.planTile.hiddenOn'

function hiddenToday(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === todayIn()
  } catch {
    return false
  }
}

/**
 * Плитка над «Расписанием» (2026-12-05, владелец: «чтобы приложение помогало больше зарабатывать»): «💎 N пациентов с планом
 * ждут звонка · ~X сом» — руководителю, врачу (его пациенты — решает сервер) и регистратуре; ассистенту нет (суммы). Не
 * спамит: только когда такие пациенты есть, и ✕ прячет до завтра. Одна кнопка — «Позвать» (сам список «Позвать снова»).
 */
export function PlanTile({ me }: { me: Me }) {
  const show = seesPlans(me) && Boolean(me.admin || me.reception || me.doctorId != null)
  const totals = usePlanTotals(me, show)
  const [hidden, setHidden] = useState(hiddenToday)
  const d = totals.data
  if (!show || hidden || !d || d.allPatients === 0) return null
  const hide = () => {
    try {
      localStorage.setItem(HIDDEN_KEY, todayIn())
    } catch {
      // приватный режим — спрячем до перезагрузки
    }
    setHidden(true)
  }
  return (
    <section className="plan-tile" aria-label="Пациенты с планом ждут звонка">
      <span className="plan-tile-icon" aria-hidden="true">💎</span>
      <p className="plan-tile-text">
        <b>{planPatients(d.allPatients)} с планом {d.allPatients === 1 ? 'ждёт' : 'ждут'} звонка</b>
        <span className="plan-tile-sub"><span className="plan-tile-dot"> · </span>{approxSom(d.allSom)} в планах</span>
      </p>
      <a className="btn small plan-tile-btn" href="#/patients/comeback/plan">Позвать</a>
      <CloseButton label="Скрыть до завтра" onClick={hide} className="plan-tile-x" />
    </section>
  )
}
