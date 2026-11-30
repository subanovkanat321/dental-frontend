import { useContext } from 'react'

import { BellIcon } from '../bell/Bell'
import { NavContext } from '../layout/useSection'

/** 🔔 на главном экране телефона — открывает уведомления (то же окно, что пункт «Ещё → Уведомления»), с числом новых. */
export function PhoneBell() {
  const nav = useContext(NavContext)
  if (!nav?.openBell) return null
  const unread = nav.unread ?? 0
  return (
    <button type="button" className="bell-btn phone-bell" onClick={nav.openBell}
      aria-label={unread > 0 ? `Уведомления: непрочитанных ${unread}` : 'Уведомления'}>
      <BellIcon />
      {unread > 0 && <span className="bell-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
  )
}
