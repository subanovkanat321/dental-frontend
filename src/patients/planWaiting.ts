import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { isAssistant } from '../lib/roles'
import { plural } from '../lib/plural'
import { somText } from '../lib/time'

type Me = Schemas['BookingViewsMe']
export type PlanBoard = Schemas['ComebacksPlanBoard']

/**
 * «💎 План есть, не записались» (бэкенд /api/comebacks/plans, 2026-12-05): кто был на осмотре, получил план лечения, но не
 * записан и не был 30+ дней. Список, итоги и права считает сервер (врач — свои пациенты, руководитель и регистратура — все,
 * ассистенту — 403: там суммы). Ключ — под «comebacks»: позвали пациента — числа обновились вместе со списком.
 */
export const PLAN_DAYS = ['30', '90', '180'] as const
export type PlanDays = (typeof PLAN_DAYS)[number]
export type PlanInvited = 'ANY' | 'NOT_INVITED' | 'INVITED'
export const PLAN_SIZES = ['0', '10000', '50000'] as const
export type PlanSize = (typeof PLAN_SIZES)[number]

export type PlanQuery = { doctorId: number | null; days: PlanDays; invited: PlanInvited; minSom: PlanSize; limit: number }

/** Видит ли человек список (и плашку, плитку, число): сотрудник клиники, не ассистент. */
export function seesPlans(me: Me): boolean {
  return Boolean(me.doctor) && !isAssistant(me)
}

export function usePlanBoard(q: PlanQuery, enabled = true) {
  return useQuery({
    queryKey: ['comebacks', 'plans', q],
    queryFn: () => unwrap(api.GET('/api/comebacks/plans', {
      params: { query: { days: Number(q.days), invited: q.invited, minSom: Number(q.minSom), limit: q.limit,
        ...(q.doctorId != null ? { doctorId: q.doctorId } : {}) } },
    })),
    placeholderData: keepPreviousData,
    enabled,
    retry: false,
  })
}

/** Только итоги (limit=0) — плашка, плитка над расписанием и число у «Позвать снова». */
export function usePlanTotals(me: Me, enabled = true) {
  return usePlanBoard({ doctorId: null, days: '30', invited: 'ANY', minSom: '0', limit: 0 }, enabled && seesPlans(me))
}

/** «1 пациент», «3 пациента», «5 пациентов». */
export function planPatients(n: number): string {
  return `${n} ${plural(n, 'пациент', 'пациента', 'пациентов')}`
}

/** «~1,2 млн сом», «~85 000 сом» — округлённо: это оценка, а не касса. */
export function approxSom(som: number): string {
  if (som >= 1_000_000) return `~${String(Math.round(som / 100_000) / 10).replace('.', ',')} млн сом`
  return `~${somText(som >= 10_000 ? Math.round(som / 1000) * 1000 : som)}`
}

/** Сколько полных дней прошло с даты (по времени устройства — для «не был 45 дн.» этого хватает). */
export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000))
}
