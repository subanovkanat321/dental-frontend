import { useMedia } from '../lib/useMedia'
import { useTabStrip } from '../layout/tabStrip'

/**
 * Вкладки пункта «Настроек», где вместе несколько похожих экранов («Сообщения пациентам»: напоминания, оценка,
 * WhatsApp — SettingsPage, TabbedItem). Без эмодзи (DESIGN.md).
 *
 * Телефон (2026-12-10, владелец: вкладки сеткой серых таблеток «трудно заметить»): одной строкой с прокруткой вбок, как
 * вкладки медкарты (layout/tabStrip): выбранная сама выезжает на виду, края гаснут там, где есть ещё вкладки. Компьютер —
 * как раньше.
 */
export function ItemTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: [T, string][]
  value: T
  onChange: (tab: T) => void
}) {
  const phone = useMedia('(max-width: 760px)')
  const { ref, more, measure } = useTabStrip(value)
  const list = (
    <div ref={phone ? ref : undefined} onScroll={phone ? measure : undefined} className="segments tabs item-tabs" role="tablist" aria-label={label}>
      {tabs.map(([key, title]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} aria-pressed={value === key}
          onClick={() => onChange(key)}>{title}</button>
      ))}
    </div>
  )
  if (!phone) return list
  return (
    <div className="item-strip" data-more-start={more.start || undefined} data-more-end={more.end || undefined}>{list}</div>
  )
}
