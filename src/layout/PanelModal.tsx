import { useEffect, useRef, useState, type RefObject } from 'react'

import { useMedia } from '../lib/useMedia'

/**
 * Карточки рабочей области — модалкой на компьютере (владелец 2026-12-02: «всё, что открывается справа, переделать на
 * модалку — модалка лучше»). Одно место на все ~25 карточек (сотрудник, услуга, материал, формы «Клиники», «Платформы»…):
 * Shell рендерит этот компонент один раз, он сам находит открытую `.panel` в видимом разделе и даёт ей поведение окна —
 * затемнённый фон, закрытие по фону, фокус внутрь и обратно на кнопку, Tab не уходит из окна, страница под окном не
 * прокручивается. Положение и ширина окна — CSS (crm.css, «Карточки — модалкой»). Карточки остаются прежними `<aside>`.
 *
 * Закрытие по фону = Esc: карточки уже закрываются по Esc через `useClose` (с вопросом про несохранённые правки), фон
 * шлёт тот же Esc — один путь, вопрос «выйти без сохранения?» тоже работает. `data-modal-static` у карточки — фон не
 * закрывает («Новая запись»: набранное не теряется от случайного клика мимо, решение 2026-11-30; закрыть — ✕ или Esc).
 *
 * Не модалка: телефон (там карточка и так во весь экран), карточка приёма, свёрнутая ⤡ в колонку (`.panel-side`), —
 * расписание рядом, и карточки скрытых разделов (App держит их живыми под `hidden`).
 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
/** Всплывающее поверх окна порталом (список выбора, меню, подтверждение) — Tab там не трогаем. */
const POPUP = '[role=listbox], [role=menu], [role=dialog], [role=alertdialog], .ui-select-pop, .sheet'

/** Открытая карточка-модалка в рабочей области или null. Последняя по порядку — открытая позже. */
function findModalPanel(area: HTMLElement): HTMLElement | null {
  const panels = [...area.querySelectorAll<HTMLElement>('.panel')].filter((p) => !p.classList.contains('panel-side') && !p.closest('[hidden]'))
  return panels.at(-1) ?? null
}

/** Закрыть открытую карточку, как по Esc (useClose; несохранённое — с вопросом). */
function closeModalPanel(): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
}

export function PanelModal({ area }: { area: RefObject<HTMLElement | null> }) {
  const phone = useMedia('(max-width: 760px)')
  const [found, setFound] = useState<HTMLElement | null>(null)
  const panel = phone ? null : found
  // Последний фокус вне карточек — кнопка/строка, которой карточку открыли: при закрытии фокус вернётся туда
  const lastOutside = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && !e.target.closest('.panel, .panel-backdrop')) lastOutside.current = e.target
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])

  // Карточки появляются и пропадают при каждом действии — следим за рабочей областью (как layout/fitPanels.ts)
  useEffect(() => {
    const root = area.current
    if (!root || phone) return
    const sync = () => setFound(findModalPanel(root))
    sync()
    if (typeof MutationObserver !== 'function') return
    const observer = new MutationObserver(sync)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] })
    return () => observer.disconnect()
  }, [area, phone])

  useEffect(() => {
    if (!panel) return
    const active = document.activeElement
    const opener = active instanceof HTMLElement && active !== document.body && !panel.contains(active) ? active : lastOutside.current
    // Фокус — в окно (читалка экрана прочтёт его название), если карточка сама не поставила его в своё поле
    if (!panel.contains(active)) {
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1')
      panel.focus({ preventScroll: true })
    }
    const root = document.documentElement
    root.classList.add('panel-modal-open')
    // Tab по кругу внутри окна: с последнего — на первый, Shift+Tab с первого — на последний
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return
      const now = document.activeElement
      if (now instanceof HTMLElement && !panel.contains(now) && now.closest(POPUP)) return
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden], [inert]'))
      if (!items.length) {
        e.preventDefault()
        return
      }
      const first = items[0]!
      const last = items.at(-1)!
      const inside = now instanceof Node && panel.contains(now)
      if (!inside || (e.shiftKey && (now === first || now === panel))) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
      else if (!e.shiftKey && now === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      root.classList.remove('panel-modal-open')
      document.removeEventListener('keydown', onKey)
      // Закрыли — фокус обратно на кнопку, которой открыли (если она ещё на экране и фокус не ушёл сам куда-то)
      const now = document.activeElement
      if ((!now || now === document.body) && opener?.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true })
    }
  }, [panel])

  if (!panel) return null
  return (
    <div className="panel-backdrop panel-modal-backdrop" aria-hidden="true"
      onClick={() => { if (!panel.hasAttribute('data-modal-static')) closeModalPanel() }} />
  )
}
