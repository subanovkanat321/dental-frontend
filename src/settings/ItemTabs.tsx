import { useMedia } from '../lib/useMedia'
import { useId } from 'react'
import { FitMore } from '../layout/FitMore'
import { useTabStrip } from '../layout/tabStrip'

/**
 * Вкладки пункта «Настроек», где вместе несколько похожих экранов («Сообщения пациентам»: напоминания, оценка,
 * WhatsApp — SettingsPage, TabbedItem). Без эмодзи (DESIGN.md).
 *
 * Телефон (2026-12-10, владелец: вкладки сеткой серых таблеток «трудно заметить»): одной строкой с прокруткой вбок, как
 * вкладки медкарты (layout/tabStrip): выбранная сама выезжает на виду, края гаснут там, где есть ещё вкладки. Компьютер —
 * как раньше. Не влезли — «▾» в конце строки раскрывает все вкладки (tabStrip).
 */
export function ItemTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: [T, string][]
  value: T
  onChange: (tab: T) => void
}) {
  const phone = useMedia('(max-width: 760px)')
  const { ref, more, measure, open, toggle, close, overflow } = useTabStrip(value)
  const id = useId()
  const list = (
    <div ref={phone ? ref : undefined} onScroll={phone ? measure : undefined} id={id} className="segments tabs item-tabs" role="tablist" aria-label={label}>
      {tabs.map(([key, title]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} aria-pressed={value === key}
          onClick={() => { close(); onChange(key) }}>{title}</button>
      ))}
    </div>
  )
  if (!phone) return list
  return (
    <div className="item-strip tab-strip" data-more-start={(!open && more.start) || undefined} data-more-end={(!open && more.end) || undefined} data-open={open || undefined}>
      {list}{overflow && <FitMore open={open} onToggle={toggle} controls={id} />}
    </div>
  )
}
