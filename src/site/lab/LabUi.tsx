import { useEffect, useId, type ReactNode } from 'react'

import { LabIcon, type LabIconName } from './LabIcon'

/** Экран кабинета: «назад», крупный заголовок, действия справа. tab — подпись вкладки браузера, если заголовка мало. */
export function LabPage({ title, tab = `${title} — Tish`, sub, back, actions, children }: { title: string; tab?: string; sub?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = tab }, [tab])
  return (
    <div className="lab-page">
      <header className="lab-head">
        {back && <a className="lab-back" href={back.href}><LabIcon name="back" size={18} />{back.label}</a>}
        <div className="lab-head-row">
          <div className="lab-head-text"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
          {actions && <div className="lab-head-actions">{actions}</div>}
        </div>
      </header>
      {children}
    </div>
  )
}

/** Карточка с заголовком; more — ссылка «Все …» справа. */
export function LabCard({ title, count, hint, more, className, children }: { title: string; count?: number; hint?: string; more?: { href: string; label: string }; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className={className ? `lab-card ${className}` : 'lab-card'} aria-labelledby={id}>
      <div className="lab-card-top">
        <h2 id={id}>{title}{count != null && <span className="lab-count">{count}</span>}</h2>
        {more && <a className="lab-more" href={more.href}>{more.label}<LabIcon name="next" size={16} /></a>}
      </div>
      {hint && <p className="hint small">{hint}</p>}
      {children}
    </section>
  )
}

/** Число с подписью; href — ссылка на список, из которого оно посчитано. tone — цвет значка. */
export function LabTile({ href, icon, tone, value, label }: { href?: string; icon: LabIconName; tone: string; value: ReactNode; label: string }) {
  const inside = (
    <>
      <span className="lab-tile-ico"><LabIcon name={icon} /></span>
      <span className="lab-tile-text"><strong className="num">{value}</strong><span>{label}</span></span>
    </>
  )
  return href ? <a className={`lab-tile tone-${tone}`} href={href}>{inside}</a> : <div className={`lab-tile tone-${tone}`}>{inside}</div>
}

/** Переключатель «таблеткой»: выбранное залито. */
export function LabSwitch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: LabIconName }[]; onChange: (value: T) => void }) {
  return (
    <div className="lab-switch" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.icon && <LabIcon name={o.icon} size={18} />}<span>{o.label}</span></button>
      ))}
    </div>
  )
}

export function LabEmpty({ icon, title, hint, children }: { icon: LabIconName; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="lab-empty">
      <span className="lab-empty-ico"><LabIcon name={icon} size={30} /></span>
      <h2>{title}</h2>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </div>
  )
}
