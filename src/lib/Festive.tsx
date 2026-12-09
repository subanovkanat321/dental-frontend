import { useEffect, useState } from 'react'

import { FESTIVE_EVENT, festiveHidden, isNewYearSeason } from './season'
import './festive.css'

/**
 * Новогоднее оформление: неподвижный узор из тонких снежинок одним приглушённым цветом по верхнему краю —
 * с 1.12 по 10.01 (lib/season.ts), сами по датам. 2026-12-09, владелец: «сделай серьёзнее» — убраны цветная
 * гирлянда и падающий снег. Нет, если клиника выключила («О клинике», clinic.festiveOff) или сотрудник скрыл у себя
 * («Я → Оформление»).
 *
 * @param clinicOff клиника выключила оформление; undefined — клиника не известна (сайт Tish, вход)
 * @param now «сейчас» — для тестов и скриншотов
 */
export function Festive({ clinicOff, now }: { clinicOff?: boolean | null; now?: Date }) {
  const [hidden, setHidden] = useState(festiveHidden)
  useEffect(() => {
    const update = () => setHidden(festiveHidden())
    window.addEventListener(FESTIVE_EVENT, update)
    // Скрыли в другой вкладке — и здесь
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(FESTIVE_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  if (hidden || clinicOff || !isNewYearSeason(now)) return null
  return (
    <div className="festive" aria-hidden="true" data-testid="festive">
      <div className="festive-pattern" />
    </div>
  )
}
