import { useContext } from 'react'

import { NavContext } from '../layout/useSection'
import { BellIcon } from './Bell'

/**
 * 🔔 в шапке телефона — открывает уведомления листом снизу, с числом новых. Одно место — вверху справа: в «Расписании» (рядом с
 * врачом) и в разделах нижнего меню («Пациенты · Все ▾», layout/section.tsx, и страница раздела). В «Ещё» плитки нет:
 * она повторяла колокольчик (2026-12-27, владелец: «зачем дублировать?»).
 */
export function PhoneBell({ className = 'phone-bell' }: { className?: string }) {
  const nav = useContext(NavContext)
  if (!nav?.openBell) return null
  const unread = nav.unread ?? 0
  return (
    <button type="button" className={`bell-btn ${className}`} aria-haspopup="dialog" onClick={nav.openBell}
      aria-label={unread > 0 ? `Уведомления: непрочитанных ${unread}` : 'Уведомления'}>
      <BellIcon />
      {unread > 0 && <span className="bell-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
  )
}
