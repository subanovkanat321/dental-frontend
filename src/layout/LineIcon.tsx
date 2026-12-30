import type { ReactNode } from 'react'

import { P } from './subIconPaths'

/**
 * Линейные значки приложений с меню «плитками» — кабинет лаборатории и приложение пациента: те же рисунки 24×24, что в меню
 * клиники (subIconPaths), и несколько своих. Цвет — currentColor, поэтому годятся и на цветной плитке, и в тексте.
 */
const PATHS = {
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>,
  orders: P.clipList, clinics: P.clinic, team: P.people, money: P.wallet, mine: P.checkList, earned: P.coins, bell: P.bell, lab: P.tooth,
  settings: P.sliders, whatsapp: P.whatsapp, telegram: P.plane, clock: P.clock, inbox: P.inbox, box: P.box, stock: P.box, trend: P.trend, note: P.note, globe: P.globe, receipt: P.receipt, chat: P.chat,
  prices: P.tag, page: P.globe, image: P.image, list: P.list, comeback: P.comeback, phone: <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5C10 20.5 3.5 14 3.5 5.5A1.5 1.5 0 0 1 5 4z" />,
  more: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
  up: <path d="M12 19V6M6 12l6-6 6 6" />, trash: <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />, qr: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2.5v2.5M20 14v6h-3.5M14 20h.01" /></>,
  scan: <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16" />,
  plus: <path d="M12 5v14M5 12h14" />, back: <path d="M15 5l-7 7 7 7" />, next: <path d="M9 5l7 7-7 7" />, check: <path d="M5 12.5l4.5 4.5L19 7.5" />, close: <path d="M6 6l12 12M18 6L6 18" />,
  board: <><rect x="3.5" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="16.5" y="4" width="4" height="7" rx="1.5" /></>,
  week: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" /></>,
  truck: <><path d="M2.5 6h11.5v10H2.5zM14 9.5h4l3.5 3.5v3H14z" /><circle cx="7" cy="17.5" r="1.9" /><circle cx="17.5" cy="17.5" r="1.9" /></>,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />, grip: <path strokeWidth={2.6} d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />, link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  edit: <><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M14.5 7.5l2 2" /></>, repeat: <><path d="M4 9.5V8a2 2 0 0 1 2-2h12l-3-3M20 14.5V16a2 2 0 0 1-2 2H6l3 3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.9-4 4-6 8-6s7.1 2 8 6" /></>, out: <><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M15 8l4 4-4 4M19 12H9" /></>,
  screen: <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M12 7.5v6.5M9 11.5l3 3 3-3" /></>,
  tv: <><rect x="3" y="4" width="18" height="12.5" rx="2" /><path d="M8.5 20.5h7M12 16.5v4" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9.4a2.3 2.3 0 1 1 3 2.2c-.5.2-.8.6-.8 1.1v.5M12 16.5h.01" /></>, search: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5" /><path d="M20 4v4.5h-4.5" /></>, external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  // Приложение пациента (src/patient/app)
  family: <><circle cx="8" cy="7.5" r="3.2" /><circle cx="17" cy="9" r="2.4" /><path d="M2.5 20c.6-3.7 2.7-5.7 5.5-5.7s4.9 2 5.5 5.7" /><path d="M15.2 14.6c.6-.3 1.2-.4 1.8-.4 2.3 0 4 1.6 4.5 4.6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></>, visits: P.calendarCheck, tooth: P.tooth, card: P.card, doc: P.doc, gift: P.gift, news: P.news,
  star: P.star, shield: P.shield, pin: P.pin, wallet: P.wallet, sparkles: P.sparkles, hourglass: P.hourglass, send: P.send, signDoc: P.signDoc, database: P.database,
  care: <><path d="M3 14.5h16.5a1.5 1.5 0 0 1 0 3H8c-2 0-3-3-5-3z" /><path d="M11.5 14.5V8.5M14.5 14.5V8.5M17.5 14.5V8.5M10.5 8.5h8" /></>,
  pill: <><rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-45 12 12)" /><path d="M9.3 9.3l5.4 5.4" /></>,
  heart: <path d="M12 20s-7.5-4.4-9-9.2C1.9 7 4.6 4.5 7.4 4.5c2 0 3.6 1.1 4.6 2.8 1-1.7 2.6-2.8 4.6-2.8 2.8 0 5.5 2.5 4.4 6.3C19.5 15.6 12 20 12 20z" />,
  ticket: <><path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z" /><path d="M14 6v2M14 11v2M14 16v2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />, download: <><path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5" /><path d="M5 20h14" /></>,
  scale: <><path d="M12 4v16M7 20h10M5 7h14" /><path d="M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0z" /></>,
  // Услуги и причины визита (src/patient/marks.ts)
  braces: <><path d="M2.5 12h3M10 12h4M18.5 12h3" /><rect x="5.5" y="8.5" width="4.5" height="7" rx="1.4" /><rect x="14" y="8.5" width="4.5" height="7" rx="1.4" /></>,
  crown: <><path d="M4 8.5l4.2 3.7L12 5l3.8 7.2L20 8.5 18.4 18H5.6z" /><path d="M6 21h12" /></>,
  implant: <><path d="M7.5 3.5h9l-1.2 3.6H8.7z" /><path d="M9.2 7.1v9.4L12 21l2.8-4.5V7.1" /><path d="M9.2 11.2l5.6-1.8M9.2 15l5.6-1.8" /></>,
  canal: <>{P.tooth}<path d="M9.6 9.2v4.6M14.4 9.2v4.6" /></>,
  filling: <>{P.tooth}<path d="M9.4 4.6c.2 1.9 1 2.9 2.6 2.9s2.4-1 2.6-2.9" /></>,
  toothOut: <><g transform="translate(-1.6 5.2) scale(.78)">{P.tooth}</g><path d="M19.4 11V3.8M16.6 6.4l2.8-2.8 2.8 2.8" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5h.01" /></>, pulse: P.pulse, layers: P.layers, coins: P.coins, tag: P.tag, boxes: P.box,
} as const satisfies Record<string, ReactNode>

export type LineIconName = keyof typeof PATHS

export function LineIcon({ name, size = 20, className = 'line-ico' }: { name: LineIconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  )
}
