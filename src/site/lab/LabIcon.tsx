import type { ReactNode } from 'react'

import { P } from '../../layout/subIconPaths'

/** Линейные значки кабинета — те же рисунки 24×24, что в меню клиники, плюс несколько своих. */
const PATHS = {
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>,
  orders: P.clipList, clinics: P.clinic, team: P.people, money: P.wallet, mine: P.checkList, earned: P.coins, bell: P.bell, lab: P.tooth,
  settings: P.sliders, whatsapp: P.whatsapp, clock: P.clock, inbox: P.inbox, box: P.box, trend: P.trend, note: P.note, globe: P.globe, receipt: P.receipt, chat: P.chat,
  prices: P.tag, page: P.globe, image: P.image, list: P.list, comeback: P.comeback, phone: <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5C10 20.5 3.5 14 3.5 5.5A1.5 1.5 0 0 1 5 4z" />,
  more: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
  up: <path d="M12 19V6M6 12l6-6 6 6" />, trash: <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />, qr: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2.5v2.5M20 14v6h-3.5M14 20h.01" /></>,
  plus: <path d="M12 5v14M5 12h14" />, back: <path d="M15 5l-7 7 7 7" />, next: <path d="M9 5l7 7-7 7" />, check: <path d="M5 12.5l4.5 4.5L19 7.5" />, close: <path d="M6 6l12 12M18 6L6 18" />,
  board: <><rect x="3.5" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="16.5" y="4" width="4" height="7" rx="1.5" /></>,
  week: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" /></>,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />, link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  edit: <><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M14.5 7.5l2 2" /></>, repeat: <><path d="M4 9.5V8a2 2 0 0 1 2-2h12l-3-3M20 14.5V16a2 2 0 0 1-2 2H6l3 3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.9-4 4-6 8-6s7.1 2 8 6" /></>, out: <><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M15 8l4 4-4 4M19 12H9" /></>,
  screen: <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M12 7.5v6.5M9 11.5l3 3 3-3" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9.4a2.3 2.3 0 1 1 3 2.2c-.5.2-.8.6-.8 1.1v.5M12 16.5h.01" /></>, search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5" /><path d="M20 4v4.5h-4.5" /></>, external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
} as const satisfies Record<string, ReactNode>

export type LabIconName = keyof typeof PATHS

export function LabIcon({ name, size = 20 }: { name: LabIconName; size?: number }) {
  return (
    <svg className="lab-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  )
}
