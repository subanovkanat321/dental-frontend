import { useId, useRef } from 'react'

import { FitMeasure, FitMore } from '../layout/FitMore'
import { useFitRow } from '../layout/fitRow'
import { useMedia } from '../lib/useMedia'

/**
 * Вкладки пункта «Настроек», где вместе несколько похожих экранов («Сообщения пациентам»: напоминания, оценка,
 * WhatsApp — SettingsPage, TabbedItem). Без эмодзи (DESIGN.md).
 *
 * Телефон (2026-12-10, владелец: «не прокручивать направо, а кнопку вниз поставим»): без прокрутки вбок и без
 * обрезанных названий — в ряду таблеток те, что влезли целиком, выбранная — всегда; в конце — «▾» «Все вкладки»,
 * она раскрывает все прямо под рядом (layout/fitRow.tsx). Всё влезло — кнопки нет. Компьютер — как раньше.
 */
export function ItemTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: [T, string][]
  value: T
  onChange: (tab: T) => void
}) {
  const phone = useMedia('(max-width: 760px)')
  const id = useId()
  const active = tabs.findIndex(([key]) => key === value)
  const room = useRef<HTMLDivElement>(null)
  const fit = useFitRow(room, phone, tabs.length, active, tabs.map(([k, t]) => k + t).join())
  const list = (
    <div id={id} className="segments tabs item-tabs" role="tablist" aria-label={label}>
      {tabs.map(([key, title], i) => fit.visible(i) && (
        <button key={key} type="button" role="tab" aria-selected={value === key} aria-pressed={value === key}
          onClick={() => {
            fit.setOpen(false)
            onChange(key)
          }}>{title}</button>
      ))}
    </div>
  )
  if (!phone) return list
  return (
    <div ref={room} className="item-fit" data-open={fit.open || undefined} data-fold={fit.fold || undefined}>
      {list}
      {fit.fold && <FitMore open={fit.open} onToggle={() => fit.setOpen(!fit.open)} controls={id} />}
      <FitMeasure refEl={fit.measure} className="segments tabs item-tabs">
        {tabs.map(([key, title]) => <span key={key} className="item-fit-tab">{title}</span>)}
      </FitMeasure>
    </div>
  )
}
