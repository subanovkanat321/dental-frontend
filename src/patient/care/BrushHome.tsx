import { LineIcon } from '../../layout/LineIcon'
import type { T } from '../i18n'
import { loadDays, streakOf, weekOf } from './brushing'
import './care.css'

/**
 * «Чистка зубов» на главной (2026-12-18, владелец: «чистить зубы — на главную, чтобы было под рукой»): отдельная карточка
 * между ближайшим приёмом и быстрыми действиями — серия дней, точки недели и «Начать» одним нажатием. Таймер сам —
 * в BrushScreen; дни хранятся только в этом телефоне (localStorage), клинике они не уходят.
 */
export function BrushHome({ t, onClick }: { t: T; onClick: () => void }) {
  const days = loadDays()
  const streak = streakOf(days)
  const week = weekOf(days)
  return (
    <section className="brush-home" aria-label={t('brushTitle')}>
      <span className="pa-ico tone-care" aria-hidden="true"><LineIcon name="care" size={20} /></span>
      <div className="brush-home-text">
        <strong>{t('brushTitle')}</strong>
        <span className="hint">{streak > 0 ? t('brushStreak', { n: streak }) : t('brushOpenHint')}</span>
        <span className="brush-home-week" role="img" aria-label={t('brushWeek')}>
          {week.map((d) => <i key={d.date} className={d.count > 0 ? 'on' : ''} />)}
        </span>
      </div>
      <button type="button" className="btn small" onClick={onClick}>{t('brushStart')}</button>
    </section>
  )
}
