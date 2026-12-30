import type { Rights } from './labContext'

const TABS = ['page', 'team', 'prices'] as const
export type AboutTab = (typeof TABS)[number]

/** «О лаборатории» — один раздел меню из трёх вкладок; адреса у них прежние (#/page, #/team, #/prices) — старые ссылки работают. */
export const isAbout = (page: string): page is AboutTab => TABS.some((t) => t === page)

/** Какие вкладки человеку открыть: сайт — у кого настройка, прайс — ещё и деньги, люди — у всех. */
export const aboutTabs = (can: Rights): AboutTab[] => TABS.filter((t) => t === 'team' || can.setup && (t === 'page' || can.money))
