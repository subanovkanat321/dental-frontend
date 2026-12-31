import type { Schemas } from '../../api/client'
import { addDays } from '../../lib/time'
import { ownClinicHref, ownOrderHref, tishClinicHref, tishOrderHref, type LabRoute } from './labRoute'
import { matches } from './labListTexts'
import { rest, STATUSES, workBrief, workLine, type OwnOrder, type OwnStatus } from './labOwnTexts'

export type Cabinet = Schemas['LabLinkViewsCabinet']
export type Own = Schemas['LabClientViewsOwn']
export type Tech = Schemas['LabTeamViewsTech']
export type MyTasks = Schemas['LabTeamViewsMyTasks']
export type LabData = { cabinet: Cabinet; own: Own; techs: Tech[]; mine: MyTasks | null }

/** Где работа: NEW — клиника Tish прислала, а лаборатория ещё не приняла; дальше — общий путь. */
export type Stage = 'NEW' | OwnStatus
export const STAGES: readonly Stage[] = ['NEW', ...STATUSES]

/**
 * Работа лаборатории — одной строкой, откуда бы ни пришла: свой заказ (клиники ещё нет в Tish) или наряд клиники Tish. Списки,
 * доска, сроки и счётчики считаются по ним вместе: технику всё равно, как клиника прислала работу.
 */
export type Work = {
  key: string
  number: number
  clinicKey: string
  clinic: string
  clinicHref: string
  href: string
  /** Всё, что в заказе, — для карточек и поиска */
  work: string
  /** То же одной короткой строкой: первая работа и «+1» */
  brief: string
  doctor?: string
  dueOn?: string
  /** К какому часу — если записали */
  dueAt?: string
  stage: Stage
  rework: boolean
  makers?: string
  /** Этапы работы (V566 бэкенда): где она сейчас и сколько уже готово; нет — раздают руками */
  steps?: Schemas['LabStepViewsSteps']
  priceSom?: number
  /** Сообщения клиники, которые ещё не открывали */
  unread: number
  /** Свой заказ: оплата и сообщение клинике */
  own?: OwnOrder
  /** Наряд клиники Tish: номер лаборатории в той клинике */
  labId?: number
}

/** Кабинет лаборатории, а не только техника. Кто ещё ничего не завёл, видит все разделы сразу: иначе кажется, что их нет. */
export const isLab = (c: Cabinet) => c.clinics.length > 0 || c.team || !c.technician

export const rightsOf = ({ role, money }: Cabinet) => ({ owner: role === 'OWNER', setup: role !== 'ADMIN', money })

/** Заказ этой лаборатории? Нет — по бланку его открыл техник, который здесь работает: ему нужно своё задание. */
export const holds = ({ own, cabinet }: LabData, { kind, id }: LabRoute) =>
  kind === 'own' ? own.orders.some((o) => o.id === id) : cabinet.clinics.some((c) => c.labId === id)

export function allWorks(cabinet: Cabinet, own: Own): Work[] {
  const names = new Map(own.clients.map((c) => [c.id, c.name]))
  const mine = own.orders.filter((o) => names.has(o.clientId)).map((o): Work => ({
    key: `own-${o.id}`, number: o.number, clinicKey: `own-${o.clientId}`, clinic: names.get(o.clientId)!, clinicHref: ownClinicHref(o.clientId), href: ownOrderHref(o.id),
    work: workLine(o), brief: workBrief(o), doctor: o.doctor, dueOn: o.dueOn, dueAt: o.dueAt, stage: o.status, rework: o.rework, makers: o.makers, steps: o.steps, priceSom: o.priceSom, unread: o.unread, own: o,
  }))
  const tish = cabinet.clinics.flatMap(({ labId, board }) => board.orders.map((o): Work => ({
    brief: [o.work, o.shade].filter(Boolean).join(' · '),
    key: `tish-${labId}-${o.number}`, number: o.number, clinicKey: `tish-${labId}`, clinic: board.clinicName, clinicHref: tishClinicHref(labId), href: tishOrderHref(labId, o.number),
    work: [o.work, o.shade].filter(Boolean).join(' · '), doctor: o.doctorName, dueOn: o.dueOn, dueAt: o.dueAt, rework: o.rework, makers: o.makers, steps: o.steps, priceSom: o.priceSom, unread: o.unread, labId,
    // Клиника получила работу — для лаборатории она отдана, что бы ни стояло в отметке
    stage: o.received ? 'SHIPPED' : STATUSES.find((s) => s === o.status) ?? 'NEW',
  })))
  return [...tish, ...mine].sort(byDue)
}

type Dated = { dueOn?: string; dueAt?: string }
/** Что сдавать раньше: по дню и часу; без часа — после тех, у кого он есть, без срока — в конце. */
export const dueFirst = (a: Dated, b: Dated) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || (a.dueAt ?? '99').localeCompare(b.dueAt ?? '99')
const byDue = (a: Work, b: Work) => dueFirst(a, b) || a.number - b.number

/** Ещё делаем: срок важен. Готовое и отданное просроченным не бывает. */
export const making = (w: Pick<Work, 'stage'>) => w.stage !== 'DONE' && w.stage !== 'SHIPPED'

export type When = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'none'
export const WHEN: readonly When[] = ['late', 'today', 'tomorrow', 'week', 'later', 'none']

/** Когда сдавать; week — послезавтра и до конца семи дней, считая сегодня. */
export function whenOf(dueOn: string | undefined, today: string): When {
  if (!dueOn) return 'none'
  if (dueOn < today) return 'late'
  if (dueOn === today) return 'today'
  if (dueOn === addDays(today, 1)) return 'tomorrow'
  return dueOn <= addDays(today, 6) ? 'week' : 'later'
}

/** Сколько работ сдавать в каждый из семи дней, начиная с сегодня. */
export function weekLoad(works: readonly Work[], today: string): { day: string; n: number }[] {
  return Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((day) => ({ day, n: works.filter((w) => making(w) && w.dueOn === day).length }))
}

/** Фильтр списка — он же строка адреса. show: open — всё, что не отдано; making — ещё делаем; late — просрочено; all — всё; состояние — только оно. */
export type Filter = { show?: string; clinic?: string; tech?: string; day?: string; q?: string }

export function filterOf(query: URLSearchParams): Filter {
  const get = (k: string) => query.get(k) || undefined
  return { show: get('show'), clinic: get('clinic'), tech: get('tech'), day: get('day'), q: get('q') }
}

/** Кто делает приходит строкой «Азамат ✓, Али» — сравниваем имена целиком: «Али» — не «Алия». */
const madeBy = (w: Work, tech: string) => (w.makers ?? '').split(', ').some((m) => m.replace(/ ✓$/, '') === tech)

/** Всё, кроме «show»: по этим работам считаются числа на самих кнопках состояния. */
export function narrowed(works: readonly Work[], f: Filter): Work[] {
  return works.filter((w) => (!f.clinic || w.clinicKey === f.clinic) && (!f.tech || madeBy(w, f.tech)) && (!f.day || (making(w) && w.dueOn === f.day))
    && (!f.q?.trim() || matches(f.q, w.number, w.clinic, w.work, w.doctor, w.makers)))
}

export function shows(w: Work, show: string | undefined, today: string): boolean {
  if (!show || show === 'open') return w.stage !== 'SHIPPED'
  if (show === 'late') return making(w) && whenOf(w.dueOn, today) === 'late'
  if (show === 'making') return making(w)
  if (show === 'all') return true
  return w.stage === show
}

/**
 * Следующий шаг кнопкой в списке: новый наряд — принять, готовое — отдать, остальное — готово. Работа идёт по этапам — шаг подсказывают
 * они: дошла до примерки — сообщить клинике, примерка прошла — снова в работу; этапы ещё делают — нажимать нечего.
 */
export function nextStage(w: Pick<Work, 'stage' | 'steps'>): OwnStatus | null {
  if (w.stage === 'SHIPPED') return null
  if (w.stage === 'DONE') return 'SHIPPED'
  if (w.stage === 'NEW') return 'ACCEPTED'
  if (!w.steps || w.steps.ready === 'DONE') return 'DONE'
  if (w.steps.ready !== 'FITTING') return null
  return w.stage === 'FITTING_READY' ? 'IN_WORK' : 'FITTING_READY'
}

/** Адрес заказа на сервере — свой или наряд клиники Tish. */
export const orderPath = (w: Work) => w.own ? `/web/l/own/orders/${w.own.id}` : `/web/l/my/${w.labId}/${w.number}`

/** Этапы дошли до точки, о которой пора сказать клинике: примерка или всё готово. */
export const toTell = (w: Work) => making(w) && w.stage !== 'NEW' && (w.steps?.ready === 'DONE' || (w.steps?.ready === 'FITTING' && w.stage !== 'FITTING_READY'))

/** Заказ закрывают, а этапы отмечены не все — спросить, отметить ли и их: иначе техникам не начислится. */
export const unfinished = (w: Pick<Work, 'steps'>, to: OwnStatus) => (to === 'DONE' || to === 'SHIPPED') && w.steps != null && w.steps.ready !== 'DONE'

/** Сразу показать новое состояние, не дожидаясь ответа сервера: доска не «отпрыгивает» назад. */
export function withStage(data: LabData, w: Work, stage: OwnStatus): LabData {
  if (w.own) return { ...data, own: { ...data.own, orders: data.own.orders.map((o) => o.id === w.own!.id ? { ...o, status: stage } : o) } }
  return { ...data, cabinet: { ...data.cabinet, clinics: data.cabinet.clinics.map((c) => c.labId !== w.labId ? c
    : { ...c, board: { ...c.board, orders: c.board.orders.map((o) => o.number === w.number ? { ...o, status: stage } : o) } }) } }
}

/** Всё, что клиника ещё не заплатила, — и за то, что в работе: столько можно внести. */
export const unpaid = (own: Own, clientId: number) => own.orders.filter((o) => o.clientId === clientId).reduce((sum, o) => sum + rest(o), 0)
