import { PLAN_KINDS, toothWork, type PlanWorkTexts, type ToothWork } from '../medical/planKinds'
import type { T } from './i18n'

/** Подписи легенды «Пломба · Каналы · Коронка…» на языке пациента. */
export function planWorkTexts(t: T): PlanWorkTexts {
  return { ...Object.fromEntries(PLAN_KINDS.map((k) => [k, t(`planWork${k}`)])), done: t('planWorkDone') } as PlanWorkTexts
}

/** Работа по зубам из процедур плана пациента: в предложении только несделанное — всё «в плане». */
export function patientWork(stages: readonly { items?: readonly { tooth?: number; title?: string; canals?: number }[] }[] | undefined): Map<number, ToothWork> {
  return toothWork((stages ?? []).flatMap((st) => st.items ?? []))
}
