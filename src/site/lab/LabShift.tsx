import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { linkDayText } from '../linkPage'
import { sendSite } from '../web'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { clock, dayLength, shiftText } from './labShiftTexts'
import { LabCard } from './LabUi'

/** Отметка «Я на работе» → «Ухожу»: одно нажатие в день, видит руководитель. Работает в двух лабораториях — по кнопке на каждую. */
export function LabShift() {
  const { lang, data, busy, act } = useLab()
  const t = shiftText(lang)
  const list = data.mine?.shifts ?? []
  return list.map((s) => {
    const here = s.cameAt != null && s.leftAt == null
    const text = here ? t('here', { t: clock(s.cameAt!) }) : s.cameAt && s.leftAt ? `${clock(s.cameAt)}–${clock(s.leftAt)}` : null
    const label = t(here ? 'left' : s.cameAt ? 'back' : 'came')
    return (
      <span key={s.techId} className="lab-shift">
        {(text || list.length > 1) && <span className="hint num">{[list.length > 1 && s.lab, text].filter(Boolean).join(' · ')}</span>}
        <button type="button" className="btn" disabled={busy} onClick={() => void act(() => sendSite('POST', `/web/l/shifts/${s.techId}`, { came: !here }))}><LabIcon name={here ? 'out' : 'clock'} size={18} />{label}</button>
      </span>
    )
  })
}

const SHOWN = 5

/** Дни человека для руководителя — новые сверху. */
export function ShiftDays({ days }: { days: Schemas['LabTeamViewsShift'][] }) {
  const { lang } = useLab()
  const t = shiftText(lang)
  const [all, setAll] = useState(false)
  if (days.length === 0) return null
  return (
    <LabCard title={t('days')}>
      <dl className="lab-facts">
        {(all ? days : days.slice(0, SHOWN)).map((d) => <div key={d.day}><dt>{linkDayText(lang, d.day)}</dt><dd className="num">{clock(d.cameAt)}{d.leftAt && `–${clock(d.leftAt)}`}<small className="hint">{dayLength(lang, d)}</small></dd></div>)}
      </dl>
      {!all && days.length > SHOWN && <button type="button" className="lab-more" onClick={() => setAll(true)}>{t('more', { n: days.length - SHOWN })}</button>}
    </LabCard>
  )
}
