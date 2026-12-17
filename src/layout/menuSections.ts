import type { Schemas } from '../api/client'
import type { Page } from '../lib/route'
import { isAssistant } from '../lib/roles'
import { showsPlatform } from '../platform/platformAccess'
import { subsOf } from './nav'

type Me = Schemas['BookingViewsMe']

/** Разделы клиники — сотрудникам; «Платформа» — команде Tish (владелец и менеджеры). */
const CLINIC_SECTIONS = [
  { key: 'schedule', title: 'Расписание' },
  { key: 'patients', title: 'Пациенты' },
  // 3D-атлас и презентации — показать пациенту на консультации; всем сотрудникам клиники
  { key: 'learn', title: 'Для пациента' },
  { key: 'cash', title: 'Касса' },
  { key: 'stock', title: 'Склад' },
  // Заказ-наряды технику (2026-12-03 — свой раздел, раньше вкладка «Склада»): всем сотрудникам клиники, как была.
  // На телефоне — в «Ещё» (внизу место только у PHONE_MAIN)
  { key: 'lab', title: 'Лаборатория' },
  // «Сообщество Tish» (2026-12-17): каналы для сотрудников всех клиник — всем ролям; на телефоне — в «Ещё»
  { key: 'community', title: 'Сообщество' },
  // О клинике, персонал, услуги, рабочее время, кресла (с 2026-11-10 — раздел, до того группа «Настроек»)
  { key: 'clinic', title: 'Клиника' },
  { key: 'settings', title: 'Настройки' },
] as const
const PLATFORM = { key: 'platform', title: 'Платформа' } as const

/** Разделы меню этой роли по порядку (Shell; поиск по приложению строит по ним индекс — src/search). */
export function sectionsOf(me: Me): readonly { key: Page; title: string }[] {
  // Ассистенту — без «Кассы»: денег он не видит. Раздел без единого пункта по правам роли не показываем
  // (страховка: сейчас «Памятки» и «Откуда приходят пациенты» в «Настройках» видны всем ролям)
  const clinic = CLINIC_SECTIONS.filter((s) => !(s.key === 'cash' && isAssistant(me))
    && !((s.key === 'settings' || s.key === 'clinic') && subsOf(s.key, me).length === 0))
  // «Платформа» — и при коротком пароле: внутри подсказка «нужен пароль от 12 символов» (ADR 0009 бэкенда)
  return [...(me.doctor ? clinic : []), ...(showsPlatform(me) ? [PLATFORM] : [])]
}
