import { useContext, useEffect, useId, type ReactNode } from 'react'

import { useFullView } from '../../lib/fullView'
import { LabBellLink } from './LabBell'
import { LabContext, useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'

/** Экран кабинета: «назад», крупный заголовок, действия справа. tab — подпись вкладки браузера, если заголовка мало; fill — на компьютере ровно в окно (доска); sheet — лист на печать: сама шапка не печатается. */
export function LabPage({ title, tab = `${title} — Tish`, sub, back, tabs, actions, fill = false, sheet = false, children }: { title: string; tab?: string; sub?: ReactNode; back?: { href: string; label: string }; tabs?: ReactNode; actions?: ReactNode; fill?: boolean; sheet?: boolean; children: ReactNode }) {
  // Страница по ссылке открывается без входа: колокольчика и «＋» там нет
  const cabinet = useContext(LabContext)
  useEffect(() => { document.title = tab }, [tab])
  return (
    <div className={fill ? 'lab-page is-fill' : sheet ? 'lab-page is-sheet' : 'lab-page'}>
      <header className="lab-head">
        {back && <a className="lab-back" href={back.href}><LabIcon name="back" size={18} />{back.label}</a>}
        <div className="lab-head-row">
          <div className="lab-head-text"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
          {cabinet && !back && !sheet && <div className="lab-head-tools"><LabBellLink />{cabinet.lab && <a className="lab-head-add" href="#/orders/new" aria-label={cabinet.tr('add')}><LabIcon name="plus" size={24} /></a>}</div>}
          {actions && <div className="lab-head-actions">{actions}</div>}
        </div>
        {tabs}
      </header>
      {children}
    </div>
  )
}

/** Карточка с заголовком; справа — ссылка «Все …» (more) или своя кнопка (action). */
export function LabCard({ title, count, hint, more, action, className, children }: { title: string; count?: number; hint?: string; more?: { href: string; label: string }; action?: ReactNode; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className={className ? `lab-card ${className}` : 'lab-card'} aria-labelledby={id}>
      <div className="lab-card-top">
        <h2 id={id}>{title}{count != null && <span className="lab-count">{count}</span>}</h2>
        {more && <a className="lab-more" href={more.href}>{more.label}<LabIcon name="next" size={16} /></a>}
        {action}
      </div>
      {hint && <p className="hint small">{hint}</p>}
      {children}
    </section>
  )
}

/**
 * Перечень через «·», который переносится кусками: точка стоит слева у каждого куска, кроме первого, а у куска, с которого началась
 * новая строка, она уходит за левый край и обрезается (labApp.css, .lab-dots) — строка не кончается и не начинается точкой.
 */
export function LabDots({ as: Tag = 'span', className, parts }: { as?: 'span' | 'small'; className?: string; parts: ReactNode[] }) {
  const shown = parts.filter((p) => p != null && p !== false && p !== '')
  if (shown.length === 0) return null
  return <Tag className={className ? `lab-dots ${className}` : 'lab-dots'}>{shown.map((p, i) => <span key={i}>{i > 0 && <i> · </i>}{p}</span>)}</Tag>
}

/**
 * Второстепенное — свёрнутой карточкой (владелец, 2026-12-31: «просто сверху вниз, как ленту; слишком длинная получается —
 * добавь скрывашки»): заголовок и итог (brief) видны всегда. Раскрыли или свернули — помним на этом устройстве, по id.
 * must — раскрыта, даже если её свернули: внутри новая строка или ошибка.
 */
export function LabFold({ id, title, count, brief, open = false, must = false, className, children }: { id: string; title: string; count?: number; brief?: ReactNode; open?: boolean; must?: boolean; className?: string; children: ReactNode }) {
  const [full, toggle] = useFullView(`lab.${id}`, () => open)
  const shown = full || must
  const body = useId()
  return (
    <section className={className ? `lab-card lab-foldcard ${className}` : 'lab-card lab-foldcard'} aria-label={title}>
      <h2>
        <button type="button" className="lab-foldcard-head" aria-expanded={shown} aria-controls={shown ? body : undefined} onClick={toggle}>
          {/* Пробелы — для читалки: «Выплаты 1 5 000 сом», а не «Выплаты15 000 сом». Итог в одну строку обрезается — целиком он в подсказке */}
          <span>{title}</span>{' '}{count != null && <span className="lab-count">{count}</span>}{' '}{!shown && brief && <span className="lab-foldcard-brief" ref={(el) => { if (el) el.title = el.textContent ?? '' }}>{brief}</span>}<LabIcon name="next" size={18} />
        </button>
      </h2>
      {shown && <div id={body} className="lab-foldcard-body">{children}</div>}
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

/** Строка-подсказка на первой странице: что можно сделать, одна кнопка и крестик. phone — только на телефоне. */
export function LabNote({ icon, text, phone, onClose, children }: { icon: LabIconName; text: string; phone?: boolean; onClose: () => void; children: ReactNode }) {
  const { tr } = useLab()
  return (
    <div className={phone ? 'lab-note is-phone' : 'lab-note'} role="note">
      <span className="lab-note-ico"><LabIcon name={icon} size={22} /></span>
      <strong>{text}</strong>
      {children}
      <button type="button" className="lab-note-close" aria-label={tr('close')} onClick={onClose}><LabIcon name="close" size={18} /></button>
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
