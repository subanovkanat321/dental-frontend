import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import type { Schemas } from '../api/client'
import { timeOf, todayIn } from '../lib/time'
import { bookingDays, breakNote, type WebLang as Lang, type T } from './i18n'
import { EmptyState } from '../layout/EmptyState'
import { partOfDay } from './slots'

type Slots = Schemas['BookingViewsSlots']

const PARTS = ['night', 'morning', 'afternoon', 'evening'] as const
type Part = typeof PARTS[number]

/** Свободных окон за день столько или меньше — без переключателя частей дня, всё сразу. */
export const SWITCH_FROM = 9

/**
 * Свободное время дня — только то, что можно выбрать (занятое не показываем: сетка короче, глазу не за что цепляться).
 * Окон много — сверху переключатель «Утро · День · Вечер» (ночь — только у ночной смены): видна одна часть дня,
 * сначала — первая со свободным временем; часть без свободного времени не нажимается — «нет времени». Окон мало
 * (меньше {@link SWITCH_FROM}) — без переключателя, всё сразу. Перерывы и выходной — подписью над сеткой, чтобы было
 * понятно, куда делось время. Общая для записи в Telegram (PatientApp), на сайте (site/WebBooking) и переноса.
 * Колесо здесь не годится (решили с владельцем): сетка сразу показывает, сколько и когда свободно.
 */
export function SlotGrid({ t, lang, slots, chosen, onPick, empty }: {
  t: T; lang: Lang; slots: Slots; chosen: string; onPick: (time: string) => void; empty: string
}) {
  const notes = [...(slots.breaks ?? []), ...(slots.dayOff ? [slots.dayOff] : [])]
  const free = [...(slots.starts ?? [])].sort().map((at) => ({ at, time: timeOf(at) }))
  const byPart = new Map<Part, typeof free>(PARTS.map((p) => [p, free.filter((c) => partOfDay(c.time) === p)]))
  // Ночь — только если у врача в этот день есть ночные часы; утро, день и вечер — всегда (пустые — «нет времени»)
  const night = byPart.get('night')!.length > 0 || (slots.taken ?? []).some((at) => partOfDay(timeOf(at)) === 'night')
  const parts = PARTS.filter((p) => p !== 'night' || night)
  const withFree = parts.filter((p) => byPart.get(p)!.length > 0)
  const switchOn = free.length >= SWITCH_FROM && withFree.length > 1
  // Выбранное время (вернулись «Изменить») — его часть дня; иначе — первая со свободным временем
  const [part, setPart] = useState<Part | null>(null)
  const chosenPart = chosen && free.some((c) => c.time === chosen) ? partOfDay(chosen) : null
  const active: Part | undefined = part && withFree.includes(part) ? part : chosenPart ?? withFree[0]
  const switchRef = useRef<HTMLDivElement>(null)

  // Радиогруппа: стрелки — к соседней части со свободным временем (и сразу выбирают её), Home/End — к крайним
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = active ? withFree.indexOf(active) : -1
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? withFree[(i + 1) % withFree.length]
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? withFree[(i - 1 + withFree.length) % withFree.length]
        : e.key === 'Home' ? withFree[0] : e.key === 'End' ? withFree[withFree.length - 1] : undefined
    if (!next) return
    e.preventDefault()
    setPart(next)
    switchRef.current?.querySelector<HTMLButtonElement>(`[data-part=${next}]`)?.focus()
  }

  const cells = (items: typeof free) => (
    <div className="slot-cells">
      {items.map(({ at, time }) => (
        <button key={at} type="button" className="slot time" aria-pressed={time === chosen} onClick={() => onPick(time)}>{time}</button>
      ))}
    </div>
  )

  return (
    <div className="slots" role="group" aria-label={t('freeTime')}>
      {notes.map((b, i) => <div key={i} className="break-note">{breakNote(lang, b)}</div>)}
      {!free.length ? <EmptyState compact title={empty} />
        : switchOn ? (
          <>
            <div ref={switchRef} className="part-switch" role="radiogroup" aria-label={t('dayPart')} onKeyDown={onKey}>
              {parts.map((p) => {
                const has = withFree.includes(p)
                return (
                  <button key={p} type="button" role="radio" data-part={p} aria-checked={p === active} tabIndex={p === active ? 0 : -1}
                    disabled={!has} aria-label={has ? undefined : `${t(p)} — ${t('partNoTime')}`} onClick={() => setPart(p)}>
                    <span>{t(p)}</span>
                    {!has && <small aria-hidden="true">{t('partNoTime')}</small>}
                  </button>
                )
              })}
            </div>
            {active && <div className="slot-part" aria-label={t(active)} role="group">{cells(byPart.get(active)!)}</div>}
          </>
        )
          // Окон мало (или всё в одной части дня) — всё сразу, с заголовками «Утро / День / Вечер»
          : withFree.map((p) => (
            <div key={p} className="slot-part">
              <h3 className="slot-part-title">{t(p)}</h3>
              {cells(byPart.get(p)!)}
            </div>
          ))}
    </div>
  )
}

/** Лента дней «Сегодня, Завтра, Ср 3…» на {@code length} дней; выбранный — по центру. */
export function DayStrip({ t, lang, length, date, onPick }: { t: T; lang: Lang; length: number; date: string; onPick: (d: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('[aria-pressed=true]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [date])
  return (
    <div ref={ref} className="days" role="group" aria-label={t('day')}>
      {bookingDays(lang, todayIn(), length).map((d) => (
        <button key={d.date} type="button" className="day" aria-pressed={d.date === date} onClick={() => onPick(d.date)}>{d.label}</button>
      ))}
    </div>
  )
}
