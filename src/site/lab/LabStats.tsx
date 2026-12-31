import { useState } from 'react'

import type { Schemas } from '../../api/client'
import { somNumber, somText } from '../../lib/time'
import { appText } from './labAppTexts'
import { useMoney } from './labContext'
import { monthText, teamText } from './labTeamTexts'
import { LabCard, LabFold } from './LabUi'
import type { LinkLang } from '../linkPage'

/**
 * «Как идёт работа» техника: доля «в срок» за 90 дней и сдано единиц по месяцам. Один ряд столбиков одного цвета; число и сумма —
 * строкой под графиком у выбранного месяца (сначала текущий): на телефоне наведения нет, а 24 числа над столбиками не читаются.
 * fold — на странице техника: карточка свёрнута, а доля «в срок» видна в её заголовке.
 */
export function LabStats({ stats, lang, fold = false }: { stats: Schemas['LabTeamViewsStats']; lang: LinkLang; fold?: boolean }) {
  const tr = teamText(lang)
  const money = useMoney()
  const [picked, setPicked] = useState(stats.months.length - 1)
  const max = Math.max(...stats.months.map((m) => m.units))
  if (max <= 0) return null
  const month = stats.months[picked] ?? stats.months.at(-1)!
  const words = (m: Schemas['LabTeamViewsMonth']) => `${monthText(lang, m.month)}: ${tr('unitsN', { n: somNumber(m.units) })}${money ? ` · ${somText(m.som)}` : ''}`
  const share = stats.done > 0 ? `${Math.round((stats.inTime / stats.done) * 100)}%` : null
  const body = (
    <>
      {share && (
        <p className="lab-intime"><strong>{share}</strong> <span className="hint">{tr('inTime90', { n: stats.inTime, all: stats.done })}</span></p>
      )}
      <p className="hint small">{tr('byMonth')}</p>
      <div className="lab-months" role="group" aria-label={tr('byMonth')}>
        {stats.months.map((m, i) => (
          <button key={m.month} type="button" aria-pressed={i === picked} aria-label={words(m)} title={words(m)} onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)}>
            <span className="lab-month-track"><span className="lab-month-fill" style={{ height: `${(m.units / max) * 100}%` }} /></span>
            <span className="lab-month-name">{monthText(lang, m.month).slice(0, 3).toLowerCase()}</span>
          </button>
        ))}
      </div>
      <p aria-live="polite">{words(month)}</p>
    </>
  )
  if (fold) return <LabFold id="tech-stats" title={tr('stats')} brief={share ? `${share} ${appText(lang)('onTime')}` : words(month)}>{body}</LabFold>
  return <LabCard title={tr('stats')}>{body}</LabCard>
}
