import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'

export type TocItem = { id: string; label: string }
export type TocLink = { href: string; label: string }

/**
 * Оглавление страницы — кнопка «три линии» (≡) в шапке (2026-12-08, владелец: каталог /clinics длинный, на телефоне не
 * видно, где что). Открывает короткий список разделов этой страницы: нажатие плавно прокручивает к разделу и закрывает
 * меню. Разделы, которых сейчас нет на странице (пустое «Свободно сегодня», одна клиника — без «Подобрать»), не
 * показываем: проверяем по id в момент открытия. Ниже — редкие ссылки (для клиник, вход), чтобы не загромождать шапку.
 * Доступность — как у раскрывающейся кнопки: aria-expanded и aria-controls, фокус на первый пункт, Esc и нажатие мимо
 * закрывают (Esc возвращает фокус на кнопку), после перехода фокус — на заголовке раздела.
 */
export function PageToc({ items, links = [], label, title }: { items: TocItem[]; links?: TocLink[]
  /** имя кнопки для экранной читалки и подсказка */
  label: string
  /** заголовок списка разделов */
  title: string }) {
  const [open, setOpen] = useState(false)
  const [present, setPresent] = useState<TocItem[]>([])
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('a')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const toggle = () => {
    if (!open) setPresent(items.filter((i) => document.getElementById(i.id)))
    setOpen(!open)
  }

  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    e.preventDefault()
    setOpen(false)
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    // Фокус — на заголовок раздела (для клавиатуры и читалки), без второго прыжка прокрутки
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
    el.focus({ preventScroll: true })
  }

  return (
    <div className="site-toc">
      <button ref={button} type="button" className="site-toc-btn" aria-expanded={open} aria-controls={panelId} aria-label={label} title={label}
        onClick={toggle}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      <div ref={panel} id={panelId} className="site-toc-panel" hidden={!open}>
        <nav aria-label={title}>
          <p className="site-toc-title" aria-hidden="true">{title}</p>
          {present.length > 0 && (
            <ul>
              {present.map((i) => <li key={i.id}><a href={`#${i.id}`} onClick={(e) => go(e, i.id)}>{i.label}</a></li>)}
            </ul>
          )}
          {links.length > 0 && (
            <ul className="site-toc-links">
              {links.map((l) => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}
            </ul>
          )}
        </nav>
      </div>
    </div>
  )
}
