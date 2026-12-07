import { dateOf } from '../lib/time'
import { endoText, hasSurfaces, stateText, surfacesText, type Surface, type ToothEndo, type ToothState } from './toothStates'

/**
 * Строка «Истории зуба» словами — общая для врача, «Показать пациенту» и страницы по ссылке /t (V340 бэкенда):
 * «12.01.2026 — на осмотре: пломба уже стояла (сделано не у нас), д-р Иванова».
 */
export type HistoryItem = {
  kind: 'VISIT' | 'CHART'
  at: string
  firstVisit: boolean
  state: ToothState
  surfaces: Surface[]
  endo: ToothEndo
  doneElsewhere: boolean
  services?: string[]
  /** Врач приёма; у правки карты — кто поменял */
  doctorName?: string | null
}

/** Момент UTC → «12.01.2026» по Бишкеку. */
export function dmy(instant: string): string {
  return dateOf(instant).split('-').reverse().join('.')
}

/** Состояние с маленькой буквы — внутри фразы: «пломба (МО), каналы запломбированы». */
function lower(text: string): string {
  return text ? text[0]!.toLowerCase() + text.slice(1) : text
}

/** Что врач нашёл, а не сделал: «пломба (О) уже стояла», «коронка уже стояла», «зуб уже был удалён». */
export function foundText(n: number, state: ToothState, surfaces: Surface[] | undefined, endo: ToothEndo | undefined): string {
  const parts = hasSurfaces(state) ? surfacesText(n, surfaces) : ''
  const canals = endoText(endo)
  const tail = canals ? `, ${canals}` : ''
  switch (state) {
    case 'FILLING': return `пломба${parts ? ` (${parts})` : ''} уже стояла${tail}`
    case 'CROWN': return `коронка уже стояла${tail}`
    case 'IMPLANT': return 'имплант уже стоял'
    case 'MISSING': return 'зуб уже был удалён'
    default:
      if (endo === 'CANALS_FILLED') return 'каналы уже были запломбированы'
      if (endo === 'PULP_REMOVED') return 'пульпа уже была удалена'
      return `${lower(stateText(n, state, surfaces, endo))} — было до нас`
  }
}

/** Что случилось: «на осмотре: пломба уже стояла (сделано не у нас)», «приём: лечится, пульпа удалена — Лечение пульпита». */
export function whatText(n: number, item: HistoryItem): string {
  if (item.doneElsewhere) {
    const where = item.kind === 'CHART' ? 'в карте' : item.firstVisit ? 'на осмотре' : 'на приёме'
    return `${where}: ${foundText(n, item.state, item.surfaces, item.endo)} (сделано не у нас)`
  }
  const state = lower(stateText(n, item.state, item.surfaces, item.endo))
  if (item.kind === 'CHART') return `отметка в карте: ${state}`
  const services = item.services?.length ? ` — ${item.services.join(', ')}` : ''
  return `${item.firstVisit ? 'первичный приём' : 'приём'}: ${state}${services}`
}

/** Кем: «д-р Иванова» у приёма, «отметил(а) Иванова» у правки карты; неизвестно — ''. */
export function whoText(item: HistoryItem): string {
  if (!item.doctorName) return ''
  return item.kind === 'VISIT' ? `д-р ${item.doctorName}` : `отметил(а) ${item.doctorName}`
}

/** Строка целиком: «12.01.2026 — на осмотре: пломба уже стояла (сделано не у нас), д-р Иванова». */
export function historyLine(n: number, item: HistoryItem): string {
  const who = whoText(item)
  return `${dmy(item.at)} — ${whatText(n, item)}${who ? `, ${who}` : ''}`
}

/** «Было до нас» имеет смысл у пломбы, коронки, импланта, удалённого зуба и каналов — как ChartService.canBeElsewhere. */
export function canBeElsewhere(state: ToothState | null | undefined, endo?: ToothEndo | null): boolean {
  return state === 'FILLING' || state === 'CROWN' || state === 'IMPLANT' || state === 'MISSING' || (endo != null && endo !== 'NONE')
}
