import { dateOf } from '../lib/time'
import { stateText, type Surface, type ToothEndo, type ToothState } from './toothStates'

/**
 * Строка «Истории зуба» словами — общая для врача, «Показать пациенту» и страницы по ссылке /t (V340 бэкенда). Только из
 * того, что врач и так отмечает: первичный осмотр (с каким зубом пациент пришёл), приём с услугами по зубу, правка карты.
 * «12.01.2026 · Первичный осмотр — пломба (О)», «02.03.2026 · Лечение пульпита — д-р Петров».
 */
export type HistoryItem = {
  kind: 'VISIT' | 'CHART'
  at: string
  firstVisit: boolean
  state: ToothState
  surfaces: Surface[]
  endo: ToothEndo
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

/**
 * Чем занимались — главная строка события, жирным. Есть услуги с этим зубом — они: «Лечение пульпита». Нет — что
 * отметили: «Первичный осмотр — пломба (О)», «Приём — коронка», «В карте отмечено: пломба (МО)».
 */
export function whatText(n: number, item: HistoryItem): string {
  const state = lower(stateText(n, item.state, item.surfaces, item.endo))
  if (item.kind === 'CHART') return `В карте отмечено: ${state}`
  const services = item.services?.join(', ')
  if (services) return item.firstVisit ? `Первичный приём — ${services}` : services
  return `${item.firstVisit ? 'Первичный осмотр' : 'Приём'} — ${state}`
}

/** Каким стал зуб после приёма с услугами: «зуб: лечится, пульпа удалена»; без услуг состояние уже в главной строке. */
export function resultText(n: number, item: HistoryItem): string {
  return item.kind === 'VISIT' && item.services?.length ? `зуб: ${lower(stateText(n, item.state, item.surfaces, item.endo))}` : ''
}

/** Кем: «д-р Петров» у приёма, «отметил(а) Иванова» у правки карты; неизвестно — ''. */
export function whoText(item: HistoryItem): string {
  if (!item.doctorName) return ''
  return item.kind === 'VISIT' ? `д-р ${item.doctorName}` : `отметил(а) ${item.doctorName}`
}

/** Строка целиком: «02.03.2026 · Лечение пульпита — д-р Петров». */
export function historyLine(n: number, item: HistoryItem): string {
  const who = whoText(item)
  return `${dmy(item.at)} · ${whatText(n, item)}${who ? ` — ${who}` : ''}`
}
