import type { Schemas } from '../api/client'
import { LAB_SIGNUP } from '../lib/brand'
import { formatPhone } from '../lib/phone'
import { isAssistant, seesAllMoney } from '../lib/roles'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import type { Lab, LabKind, LabOrder, LabStatus } from './api'
import { isOrtho, orthoDetails, orthoJaws, orthoName } from './ortho'

type Me = Schemas['BookingViewsMe']

export const KINDS: [LabKind, string][] = [['CROWN', 'Коронка'], ['BRIDGE', 'Мост'], ['VENEER', 'Винир'], ['INLAY', 'Вкладка'],
  ['DENTURE', 'Протез съёмный'], ['SPLINT', 'Капа'], ['ORTHO', 'Ортодонтия'], ['OTHER', 'Другое']]

/** Вида мало: без подписи технику непонятно, что делать (сервер — LabKind.named). */
export const named = (kind: LabKind) => kind === 'ORTHO' || kind === 'OTHER'

export const STATUS: Record<LabStatus, string> = { SENT: 'Отправлено', READY: 'Готово', FITTED: 'Установлено', REWORK: 'Переделка' }

/** Ждём от техника: отправлено или на переделке. */
export function waiting(o: Pick<LabOrder, 'status'>): boolean {
  return o.status === 'SENT' || o.status === 'REWORK'
}

/**
 * Видит цену работы, оплату и «Должны лабораториям» — как расходы (сервер — LabOrders.Scope.money): руководитель,
 * который видит всех, и врач (свои заказы). Регистратуре и ассистенту — нет.
 */
export function seesLabMoney(me: Me): boolean {
  return seesAllMoney(me) || (me.doctorId != null && !isAssistant(me))
}

export type LabGroups = { waiting: LabOrder[]; ready: LabOrder[] }

/** Группы раздела: ждём (по сроку), готово — ждёт установки; установленные — отдельно, свёрнуто. */
export function groupOrders(orders: readonly LabOrder[]): LabGroups {
  return {
    waiting: orders.filter(waiting),
    // Готовые — по ближайшей примерке (без примерки — в конце)
    ready: orders.filter((o) => o.status === 'READY')
      .sort((a, b) => (a.fittingAt ?? '9999').localeCompare(b.fittingAt ?? '9999')),
  }
}

/** «Бакыт Тестов» → «Бакыт Т.» — для письма технику: ему хватит имени и первой буквы. */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/)
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts[0]} ${parts[1]!.charAt(0)}.`
}

const DAY_MS = 86_400_000

/** Сколько дней просрочено (по Бишкеку). */
export function daysLate(dueOn: string, now = new Date()): number {
  return Math.round((Date.parse(`${todayIn(now)}T00:00:00Z`) - Date.parse(`${dueOn}T00:00:00Z`)) / DAY_MS)
}

/** Срок готовности коротко: «сегодня», «завтра», «до 24 нояб»; просрочено — «просрочено 3 дн.». */
export function dueText(o: Pick<LabOrder, 'dueOn' | 'overdue'>, now = new Date()): string {
  const today = todayIn(now)
  if (o.overdue) return `просрочено ${daysLate(o.dueOn, now)} дн.`
  if (o.dueOn === today) return 'готово сегодня'
  if (o.dueOn === addDays(today, 1)) return 'готово завтра'
  return `до ${dayText(o.dueOn)}`
}

/** «24 нояб» по дате ГГГГ-ММ-ДД. */
export function dayText(date: string): string {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '')
}

/** Срок в наряде: «24 нояб», с часом — «24 нояб, к 15:00». */
export const dueDayText = (o: Pick<LabOrder, 'dueOn' | 'dueAt'>) => dayText(o.dueOn) + (o.dueAt ? `, к ${o.dueAt.slice(0, 5)}` : '')

/** Примерка коротко: «сегодня 10:00», «завтра 10:00», «24 нояб, 10:00». */
export function fittingText(at: string, now = new Date()): string {
  const day = dateOf(at)
  const today = todayIn(now)
  if (day === today) return `сегодня ${timeOf(at)}`
  if (day === addDays(today, 1)) return `завтра ${timeOf(at)}`
  return `${dayText(day)}, ${timeOf(at)}`
}

/** WhatsApp техника: свой номер WhatsApp или телефон. */
export function technicianPhone(o: Pick<LabOrder, 'labWhatsapp' | 'labPhone'>): string | undefined {
  return o.labWhatsapp ?? o.labPhone ?? undefined
}

/**
 * Письмо технику «готова?» — пациент только кодом наряда (2026-12-06, наряд по ссылке: лаборатория пациента по имени не
 * знает): «Здравствуйте! Наряд № 12 (П-0012), коронка 36 — готова? Примерка завтра в 10:00».
 */
export function technicianText(o: LabOrder, now = new Date()): string {
  const work = o.work.charAt(0).toLowerCase() + o.work.slice(1)
  const fitting = o.fittingAt ? ` Примерка ${fittingText(o.fittingAt, now).replace(/^(\S+) (\d)/, '$1 в $2')}.` : ''
  return `Здравствуйте! Наряд № ${o.number} (${o.patientCode}), ${work} — готова?${fitting}`
}

/** Отметка лаборатории по ссылке словами (сервер — LabLinks.label). */
export const LAB_MARK: Record<string, string> = {
  ACCEPTED: 'Принят', IN_WORK: 'В работе', FITTING_READY: 'Готово к примерке', DONE: 'Готово', SHIPPED: 'Отправлено',
}

/** Этап плана лечения — работа техника? «Коронка металлокерамика» → CROWN; не похоже — null (кнопки «🦷» нет). */
export function labKindOf(title: string | undefined): LabKind | null {
  const t = (title ?? '').toLowerCase()
  // «Снятие коронки», «Фиксация коронки», «Хирургическое удлинение коронки» — руками врача, технику заказывать нечего (2026-12-30)
  if (/(снятие|фиксаци\S*|цементировк\S*|удлинени\S*|полировк\S*) (корон|мост|винир|протез|вкладк)|замена винт/.test(t)) return null
  if (/коронк/.test(t)) return 'CROWN'
  if (/мост/.test(t)) return 'BRIDGE'
  if (/винир/.test(t)) return 'VENEER'
  if (/вкладк|культев/.test(t)) return 'INLAY'
  // Раньше протеза и капы: капа-ретейнер — работа ортодонта
  if (isOrtho(t)) return 'ORTHO'
  if (/протез/.test(t)) return 'DENTURE'
  if (/(^|[^а-яё])кап[аыу]?($|[^а-яё])|сплинт/.test(t)) return 'SPLINT'
  return null
}

/**
 * Работа техника по этапу плана: тот же вид и тот же зуб, ещё не установлена; переделанных заново — последняя. У этапа без
 * зуба (протез, капа) хватает вида.
 */
export function stepOrder(step: { title?: string; tooth?: number }, orders: readonly LabOrder[]): LabOrder | undefined {
  const kind = labKindOf(step.title)
  if (!kind) return undefined
  return orders.filter((o) => o.status !== 'FITTED' && worksOf(o).some((w) => w.kind === kind && (step.tooth == null || teethOf(w.teeth).includes(step.tooth))))
    .sort((a, b) => b.id - a.id)[0]
}

/** Где работа — под этапом плана: «у техника, до 24 нояб», «готова, примерка завтра 10:00». */
export function whereIsWork(o: LabOrder): string {
  if (o.status === 'READY') return `готова${o.fittingAt && o.fittingStatus !== 'CANCELLED' ? `, примерка ${fittingText(o.fittingAt)}` : ''}`
  // «готово завтра» рядом с «у техника» читалось бы как уже готовое
  return `${o.status === 'REWORK' ? 'на переделке' : 'у техника'}, ${dueText(o).replace('готово', 'будет')}`
}

/** Цвета шкалы VITA classical — кнопками в заказе (своё значение — полем рядом: «A2/A3», 3D-Master). */
export const VITA_SHADES = ['A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4'] as const

export type LabWork = Schemas['LabWorkView']

/**
 * Работа «за зуб» (V339): количество по умолчанию — число зубов (коронки, виниры, вкладки, мост — по единицам). Капа,
 * съёмный протез и аппарат ортодонта — на челюсть: по умолчанию 1.
 */
export function perTooth(kind: LabKind): boolean {
  return kind !== 'DENTURE' && kind !== 'SPLINT' && kind !== 'ORTHO'
}

/** Номера зубов из «11, 21» / «11 21» — без повторов, по порядку ввода; не номер — пропускаем (сервер скажет точно). */
export function teethOf(text: string | null | undefined): number[] {
  const out: number[] = []
  for (const part of (text ?? '').split(/[,;\s]+/)) {
    const n = Number(part)
    if (part && Number.isInteger(n) && n >= 11 && n <= 85 && !out.includes(n)) out.push(n)
  }
  return out
}

/** Количество по умолчанию: «за зуб» — число зубов (не меньше 1), аппараты на обе челюсти — два, иначе 1. */
export function defaultQuantity(kind: LabKind, teeth: string, kindNote = ''): number {
  if (kind === 'ORTHO') return Math.max(1, orthoJaws(kindNote).length)
  return perTooth(kind) ? Math.max(1, teethOf(teeth).length) : 1
}

/** Все работы наряда: works с сервера (V339), у старого ответа без них — одна работа из полей наряда. */
export function worksOf(o: LabOrder): LabWork[] {
  if (o.works?.length) return o.works
  return [{ kind: o.kind, kindNote: o.kindNote, teeth: o.teeth, shade: o.shade, quantity: o.quantity, work: o.work }]
}

type Said = Pick<LabWork, 'kind' | 'kindNote'>

/** Работа словами: «Коронка», у «Другое» — что именно, у ортодонтии — аппарат. */
export function workName({ kind, kindNote }: Said): string {
  if (kind === 'ORTHO' && kindNote) return orthoName(kindNote)
  return (kind === 'OTHER' && kindNote) || KINDS.find(([k]) => k === kind)![1]
}

/** Материал, уточнение или с чем аппарат: «цирконий», «верх, винт». */
export const workDetail = ({ kind, kindNote }: Said): string => kind === 'ORTHO' ? orthoDetails(kindNote ?? '').join(', ') : kind === 'OTHER' ? '' : kindNote ?? ''

/** Работа строкой для техника: «Коронка, цирконий — зубы 34, 35 — 2 шт., цвет A2». */
export function workLine(w: Pick<LabWork, 'kind' | 'kindNote' | 'teeth' | 'shade' | 'quantity'>): string {
  return [
    [workName(w), workDetail(w)].filter(Boolean).join(', '),
    w.teeth ? `зубы ${w.teeth}` : null,
    w.quantity != null ? `${w.quantity} шт.${w.shade ? `, цвет ${w.shade}` : ''}` : w.shade ? `цвет ${w.shade}` : null,
  ].filter(Boolean).join(' — ')
}

/**
 * Заказ-наряд технику в WhatsApp (2026-12-03, аудит: «технику всё равно пишут в WhatsApp сами») — собирается в браузере:
 * клиника, врач, работа, зубы по FDI, цвет, уточнение, срок, примерка, номер наряда (по нему потом и спросить) и в конце —
 * ссылка «Наряд № 12 — посмотреть и отметить» (V338 бэкенда). Пациент — только кодом наряда «П-0012» и, если клиника
 * вписала, «Ж, 40–50» (2026-12-06: до этого было «Имя Ф.»; лаборатории имя не нужно — по ссылке его тоже нет).
 * Заметку к заказу не берём: в ней бывает своё, не для техника; для техника — «Комментарий для лаборатории».
 *
 * @param url ссылка лаборатории /l#… (есть сразу после создания и после «Новая ссылка»); нет — без строки со ссылкой
 * @param invite в конце — приглашение в Tish ({@link tishInvite}); лаборатории, которая уже там, — ''
 */
export function orderText(o: LabOrder, clinic: string | null | undefined, now = new Date(), url?: string | null, invite = ''): string {
  const works = worksOf(o)
  // Количество одной работы — только если оно не совпадает с числом зубов (коронка на 36 — и так одна)
  const usual = o.kind === 'ORTHO' ? defaultQuantity('ORTHO', '', o.kindNote) : Math.max(1, teethOf(o.teeth).length)
  const count = o.quantity != null && o.quantity !== usual ? o.quantity : null
  // Несколько работ (V339) — нумерованным списком, у каждой зубы, количество и цвет
  const workLines = works.length > 1 ? ['Работы:', ...works.map((w, i) => `${i + 1}. ${workLine(w)}`)] : [
    `Работа: ${workName(o)}`,
    o.teeth ? `Зубы (FDI): ${o.teeth}` : null,
    count != null ? `Количество: ${count}` : null,
    o.shade ? `${o.kind === 'ORTHO' ? 'Цвет пластмассы' : 'Цвет (VITA)'}: ${o.shade}` : null,
    workDetail(o) ? `Уточнение: ${workDetail(o)}` : null,
  ]
  const lines = [
    `Здравствуйте! Заказ-наряд № ${o.number}`,
    clinic ? `Клиника: ${clinic}` : null,
    `Врач: ${o.doctorName}`,
    `Пациент: ${o.patientCode}${o.patientHint ? ` (${o.patientHint})` : ''}`,
    ...workLines,
    `Срок готовности: ${dueDayText(o)}`,
    o.fittingAt && o.fittingStatus !== 'CANCELLED' ? `Примерка: ${fittingText(o.fittingAt, now)}` : null,
    o.labNote ? `Комментарий: ${o.labNote}` : null,
    url ? `\nНаряд № ${o.number} — посмотреть и отметить: ${url}` : null,
    invite ? `\n${invite}` : null,
  ]
  return lines.filter(Boolean).join('\n')
}

/**
 * Приглашение лаборатории в Tish — внизу письма с нарядом (владелец 2026-12-28: «ссылка на регистрацию и в двух словах, что есть; если
 * лаборатория уже в Tish — не надо»). Номер в тексте — тот, что записан у клиники: по нему после входа и находится этот наряд.
 *
 * @param lab лаборатория из справочника; не выбрана — тоже приглашаем: в Tish ли она, неизвестно
 * @return '' — лаборатория уже в Tish (сервер, LabView.inTish)
 */
export function tishInvite(lab: Pick<Lab, 'inTish' | 'phone' | 'whatsapp'> | undefined): string {
  if (lab?.inTish) return ''
  const phone = lab?.whatsapp ?? lab?.phone
  const url = `${window.location.origin}${LAB_SIGNUP}`
  return [
    'Tish — бесплатный кабинет для лаборатории: все заказы, сроки, техники и оплаты в одном месте.',
    phone ? `Зарегистрируйтесь по номеру ${formatPhone(phone)} — наши заказы уже там: ${url}` : `Регистрация: ${url}`,
  ].join('\n')
}

/** Примерка записана и ещё впереди: приём не отменён и не прошёл. */
export function hasFutureFitting(o: Pick<LabOrder, 'fittingAt' | 'fittingStatus'>, now = new Date()): boolean {
  return Boolean(o.fittingAt && (o.fittingStatus === 'SCHEDULED' || o.fittingStatus === 'REQUESTED') && o.fittingAt > now.toISOString())
}

/** Название клиники для заказ-наряда: как на сайте и в боте (бренд), иначе название. */
export function clinicName(me: Me): string | undefined {
  return me.clinic?.brandName || me.clinic?.name || undefined
}

/**
 * «✈️ В Telegram» лаборатории (2026-12-17): окно Telegram «Переслать» с готовым нарядом — номер лаборатории Telegram не
 * знает, чат выбирают сами. Ссылка наряда — отдельным параметром (Telegram покажет её первой строкой), без неё — весь текст.
 */
export function telegramShareUrl(text: string, link?: string | null): string {
  if (!link) return `https://t.me/share/url?url=${encodeURIComponent(text)}`
  const rest = text.split('\n').filter((l) => !l.includes(link)).join('\n').trim()
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(rest)}`
}
