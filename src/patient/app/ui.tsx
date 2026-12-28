import type { ReactNode } from 'react'

import { LineIcon, type LineIconName } from '../../layout/LineIcon'
import { inTelegram } from '../../lib/telegram'
import { dateOf } from '../../lib/time'
import { dayParts, type Lang, type T } from '../i18n'
import { callName, monogram } from './names'
import type { Person } from './people'

/** Кирпичики экранов приложения пациента — одинаковые страницы, карточки, переключатели и строки во всех разделах. */

/** Значок на цветной плитке; tone — раздел или смысл (app.css). */
export function PaIcon({ icon, tone, size = 'md' }: { icon: LineIconName; tone: string; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`pa-ico is-${size} tone-${tone}`} aria-hidden="true"><LineIcon name={icon} size={size === 'lg' ? 26 : size === 'sm' ? 17 : 21} /></span>
}

/** Заголовок страницы: название, строка под ним и действия справа. */
export function PaHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="pa-head">
      <div className="pa-head-text"><h1>{title}</h1>{sub && <p className="pa-sub">{sub}</p>}</div>
      {actions && <div className="pa-head-actions">{actions}</div>}
    </header>
  )
}

/** Страница раздела. */
export function PaPage({ title, sub, actions, children, className = '' }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`screen pa-page ${className}`.trim()}>
      <PaHead title={title} sub={sub} actions={actions} />
      {children}
    </section>
  )
}

/** Карточка раздела; label — имя области для тех, кто слушает экран, когда заголовка на виду нет. */
export function PaCard({ title, icon, tone, hint, more, children, label, className = '', id }: {
  title?: string; icon?: LineIconName; tone?: string; hint?: ReactNode; more?: ReactNode; children?: ReactNode; label?: string; className?: string; id?: string
}) {
  return (
    <section className={`pa-card ${className}`.trim()} aria-label={label ?? title} id={id}>
      {title && (
        <div className="pa-card-head">
          {icon && <PaIcon icon={icon} tone={tone ?? 'home'} size="sm" />}
          <h2>{title}</h2>
          {more && <span className="pa-card-more">{more}</span>}
        </div>
      )}
      {hint && <p className="pa-hint">{hint}</p>}
      {children}
    </section>
  )
}

/** Переключатель «таблеткой»: Предстоящие / История. Со значками (icon) на телефоне подпись — под значком: четыре вкладки видны сразу. */
export function PaSwitch<V extends string>({ label, value, options, onChange }: {
  label: string; value: V; options: { value: V; label: string; icon?: LineIconName; count?: number }[]; onChange: (value: V) => void
}) {
  return (
    <div className={options.some((o) => o.icon) ? 'pa-switch has-icons' : 'pa-switch'} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.icon && <LineIcon name={o.icon} size={20} />}
          <span>{o.label}</span>{o.count ? <span className="pa-count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** Кружок человека: фото или первые буквы; n — какой по счёту в семье (от него цвет). */
export function PaAvatar({ name, photoUrl, n = 0, size = 'md' }: { name?: string | null; photoUrl?: string | null; n?: number; size?: 'sm' | 'md' | 'lg' }) {
  if (photoUrl) return <img className={`pa-avatar is-${size}`} src={photoUrl} alt="" />
  return <span className={`pa-avatar is-${size} who-${n % 6}`} aria-hidden="true">{monogram(name) || <LineIcon name="user" size={size === 'sm' ? 16 : 22} />}</span>
}

/** Чьи приёмы показать: «Все», «Я», «Алина»… Один человек — выбирать не из кого, ничего не рисуем. */
export function PaPeople({ people, value, onChange, t }: { people: Person[]; value: string; onChange: (key: string) => void; t: T }) {
  if (people.length < 2) return null
  return (
    <div className="pa-people" role="group" aria-label={t('paWho')}>
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')}>{t('paEveryone')}</button>
      {people.map((p, i) => (
        <button key={p.key} type="button" aria-pressed={value === p.key} onClick={() => onChange(p.key)}>
          <PaAvatar name={p.name} n={i} size="sm" />{p.kind === 'self' ? t('paMe') : callName(p.name)}
        </button>
      ))}
    </div>
  )
}

/** Листок календаря: день крупно, месяц и день недели — чтобы дату видели, не читая. */
export function PaDay({ startAt, lang, tone = 'day' }: { startAt: string; lang: Lang; tone?: 'day' | 'past' | 'hero' }) {
  const d = dayParts(lang, dateOf(startAt))
  return (
    <span className={`pa-day is-${tone}`} aria-hidden="true">
      <span className="pa-day-month">{d.month}</span><b>{d.day}</b><span className="pa-day-week">{d.week}</span>
    </span>
  )
}

/** Подтверждена запись или ждёт врача — всегда словом, не только цветом. */
export function PaStatus({ status, t }: { status?: string; t: T }) {
  if (status === 'SCHEDULED') return <span className="pa-status is-ok"><LineIcon name="check" size={14} />{t('paStatusOk')}</span>
  if (status === 'REQUESTED') return <span className="pa-status is-wait"><LineIcon name="hourglass" size={14} />{t('paStatusWait')}</span>
  return null
}

/** Строка-переход: значок, заголовок, подпись и «›». */
export function PaRow({ icon, tone, title, hint, onClick, href, label, end, disabled }: {
  icon: LineIconName; tone: string; title: ReactNode; hint?: ReactNode; onClick?: () => void; href?: string; label?: string; end?: ReactNode; disabled?: boolean
}) {
  const inner = (
    <>
      <PaIcon icon={icon} tone={tone} />
      <span className="pa-row-text"><strong>{title}</strong>{hint && <span className="pa-hint">{hint}</span>}</span>
      {end ?? <LineIcon name="next" size={18} className="line-ico pa-chevron" />}
    </>
  )
  if (href) return <a className="pa-row" href={href} aria-label={label}>{inner}</a>
  return <button type="button" className="pa-row" onClick={onClick} disabled={disabled} aria-label={label}>{inner}</button>
}

/**
 * Небольшая кнопка-действие со значком: «Перенести», «Талон», «В календарь». Ссылка (звонок, WhatsApp) в Telegram
 * сама не открывается — inTelegram уводит её в браузер телефона.
 */
export function PaAction({ icon, children, onClick, href, disabled, label, expanded }: {
  icon: LineIconName; children: ReactNode; onClick?: () => void; href?: string; disabled?: boolean; label?: string; expanded?: boolean
}) {
  const inner = <><LineIcon name={icon} size={18} /><span>{children}</span></>
  const tab = href?.startsWith('tel:') ? {} : { target: '_blank', rel: 'noopener noreferrer' }
  if (href) return <a className="pa-action" href={href} aria-label={label} onClick={inTelegram(href)} {...tab}>{inner}</a>
  return <button type="button" className="pa-action" onClick={onClick} disabled={disabled} aria-label={label} aria-expanded={expanded}>{inner}</button>
}
