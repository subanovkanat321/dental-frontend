import { useState, type ReactNode } from 'react'

import './todayTop.css'

/**
 * Верх «Пациентов» и «Кассы» (2026-12-10, владелец — по образцу главной банковского приложения: сводка «Моя связь» и ряд
 * карточек-дел): одна карточка-сводка, под ней один ряд карточек «что сделать сегодня» и не больше одного баннера.
 * Карточек нет — ряда нет (только сводка): пустых рамок «дел нет» не рисуем. Всё считает сервер — здесь только показ.
 */
export function TodayTop({ label, summary, cards, banner }: {
  label: string
  summary?: ReactNode
  cards: TodayCard[]
  banner?: ReactNode
}) {
  if (!summary && cards.length === 0 && !banner) return null
  return (
    <section className="today-top" aria-label={label}>
      {summary}
      {cards.length > 0 && (
        <ul className="today-cards" aria-label="Что сделать сегодня">
          {cards.map((c) => (
            <li key={c.key}>
              <button type="button" className={`today-card${c.loud ? ' loud' : ''}`} onClick={c.onClick}
                aria-label={`${c.count} — ${c.text}. ${c.action}`}>
                <span className="today-card-top" aria-hidden="true">
                  <span className="today-card-icon">{c.icon}</span>
                  <b className="today-card-count num">{c.count}</b>
                </span>
                <span className="today-card-text" aria-hidden="true">{c.text}</span>
                <span className="today-card-go" aria-hidden="true">{c.action} ›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {banner}
    </section>
  )
}

/** Карточка дела: значок, число, короткий текст и одно нажатие (переход туда, где это делают). */
export type TodayCard = {
  key: string
  icon: string
  count: string | number
  text: string
  action: string
  onClick: () => void
  /** Срочное сегодня (красное число в меню) — число цветом `now` */
  loud?: boolean
}

/** Сводка: заголовок и 2–3 числа рядом; `children` — полоса прогресса под числами. */
export function TodaySummary({ title, stats, children }: { title: string; stats: TodayStat[]; children?: ReactNode }) {
  if (stats.length === 0) return null
  return (
    // Одно число без полосы — одной строкой («Ваши пациенты · 8»): большая карточка ради одной цифры — пустота
    <div className={stats.length === 1 && !children ? 'today-summary one' : 'today-summary'} role="group" aria-label={title}>
      <p className="today-summary-title">{title}</p>
      <dl className="today-stats">
        {stats.map((s) => (
          <div key={s.label} className={s.tone ? `tone-${s.tone}` : undefined}>
            <dt>{s.label}</dt>
            <dd className="num">{s.value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  )
}

export type TodayStat = { label: string; value: string; tone?: 'bad' }

/** Полоса «сколько из скольких» в сводке (цель месяца, пациенты в боте). */
export function TodayBar({ label, percent, note }: { label: string; percent: number; note: ReactNode }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <div className="today-bar-wrap">
      <div className="today-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
        <span style={{ width: `${p}%` }} />
      </div>
      <p className="today-bar-note">{note}</p>
    </div>
  )
}

/**
 * Баннер «есть полезная функция, а в клинике она не настроена». Из списка показываем один — первый не скрытый: стопка
 * баннеров — шум. «✕» скрывает навсегда на этом устройстве (в хранилище — только флаг по ключу, без данных пациентов).
 */
export type FeatureBanner = {
  id: string
  /** Свой ключ «скрыто» (общий с подсказкой в другом месте); нет — `tish.today-banner.<id>` */
  storageKey?: string
  icon: string
  title: string
  text: string
  href: string
  cta: string
}

const keyOf = (b: FeatureBanner) => b.storageKey ?? `tish.today-banner.${b.id}`

function isHidden(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function OneBanner({ banners }: { banners: FeatureBanner[] }) {
  const [, setTick] = useState(0)
  const b = banners.find((x) => !isHidden(keyOf(x)))
  if (!b) return null
  const hide = () => {
    try {
      window.localStorage.setItem(keyOf(b), '1')
    } catch {
      // хранилище закрыто (приватный режим) — скроется до перезагрузки только этот показ
    }
    setTick((t) => t + 1)
  }
  return (
    <aside className="today-banner" aria-label={`Совет: ${b.title}`}>
      <span className="today-banner-icon" aria-hidden="true">{b.icon}</span>
      <a className="today-banner-body" href={b.href}>
        <b>{b.title}</b>
        <span>{b.text}</span>
        <span className="today-banner-cta">{b.cta} ›</span>
      </a>
      <button type="button" className="today-banner-close" aria-label="Скрыть совет" onClick={hide}>✕</button>
    </aside>
  )
}
