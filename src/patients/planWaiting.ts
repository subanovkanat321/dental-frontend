import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { isAssistant } from '../lib/roles'
import { plural } from '../lib/plural'

type Me = Schemas['BookingViewsMe']
export type PlanBoard = Schemas['ComebacksPlanBoard']

/**
 * «💎 План есть, не записались» (бэкенд /api/comebacks/plans, 2026-12-05): кто был на осмотре, получил план лечения, но не
 * записан и не был 30+ дней или ему отправили план с ценами (2026-12-10: сюда влилась «📨 План отправлен»). Список, итоги и права считает сервер (врач — свои пациенты, руководитель и регистратура — все,
 * ассистенту — 403: там суммы). Ключ — под «comebacks»: позвали пациента — числа обновились вместе со списком.
 */
export type PlanQuery = { doctorId: number | null; limit: number; sent?: boolean }

/** Видит ли человек список (и число): сотрудник клиники, не ассистент. */
export function seesPlans(me: Me): boolean {
  return Boolean(me.doctor) && !isAssistant(me)
}

export function usePlanBoard(q: PlanQuery, enabled = true) {
  return useQuery({
    queryKey: ['comebacks', 'plans', q],
    queryFn: () => unwrap(api.GET('/api/comebacks/plans', {
      params: { query: { days: 30, limit: q.limit,
        ...(q.doctorId != null ? { doctorId: q.doctorId } : {}), ...(q.sent ? { sent: true } : {}) } },
    })),
    placeholderData: keepPreviousData,
    enabled,
    retry: false,
  })
}

/** Только итоги (limit=0) — число у «Позвать снова» и выбор карточки по умолчанию. */
export function usePlanTotals(me: Me, enabled = true) {
  return usePlanBoard({ doctorId: null, limit: 0 }, enabled && seesPlans(me))
}

/** «1 пациент», «3 пациента», «5 пациентов». */
export function planPatients(n: number): string {
  return `${n} ${plural(n, 'пациент', 'пациента', 'пациентов')}`
}

/** Сколько полных дней прошло с даты (по времени устройства — для «не был 45 дн.» этого хватает). */
export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000))
}
