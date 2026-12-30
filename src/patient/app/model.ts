import { ApiError, isUpdatingError, type Schemas } from '../../api/client'
import { phoneFromInput } from '../../clinic/phone'
import { launchSearch } from '../../lib/deepLink'
import type { FindPreset } from '../FindScreen'
import type { Lang, T } from '../i18n'
import { stripLength } from '../slots'

/** Общее для экранов приложения пациента: какие бывают экраны, что лежит в «контексте» и мелкие правила без разметки. */

export type Me = Schemas['BookingViewsMe']
export type Booking = Schemas['BookingViewsBooking']
export type Relation = NonNullable<Schemas['RelativesRelative']['relation']>
export type FamilyRole = NonNullable<Schemas['RelativesRelative']['role']>

export type Screen =
  /** Главная: ближайший приём, важное, семья, лечение */
  | { name: 'home' }
  /** «Приёмы»: предстоящие и история; who — чьи (ключ человека из people.ts) */
  | { name: 'visits'; past?: boolean; who?: string }
  /** Один приём подробно: перенести, отменить, предоплата, календарь */
  | { name: 'booking'; id: number }
  /** «Талон на приём» сразу после записи (2026-12-21): лента как чек и «Скачать талон» */
  | { name: 'ticket'; id: number }
  | { name: 'reschedule'; id: number }
  /** «Семья»: у кого когда приём и осмотр; add — открыта форма «Добавить близкого» */
  | { name: 'family'; add?: boolean }
  /** «Лечение»: планы, зубы, брекеты, гарантии, анкета здоровья, профосмотры */
  | { name: 'treatment' }
  /** План лечения с ценами от врача (V140): кнопка бота «📋 Открыть план» — ?screen=plan; id — конкретный план */
  | { name: 'plan'; id?: number }
  /** «Мои зубы» (2026-12-02): зубная формула по визитам и плану, история зуба */
  | { name: 'teeth' }
  /** «Документы и оплаты»: квитанции и долги, назначения, снимки, договоры, выписка */
  | { name: 'papers'; tab?: PapersTab }
  /** «Бонусы» (V307): остаток, история, QR для кассы, «Приведи друга» — и кнопкой бота (?screen=bonuses) */
  | { name: 'bonuses'; cardId?: number }
  /** «Чистка зубов» (2026-12-02): таймер на 2 минуты, серия дней и вечернее напоминание — ?screen=brush из бота */
  | { name: 'brush' }
  /** «Клиники и врачи»: где лечился, контакты, найти врача, второе мнение, новости */
  | { name: 'clinics' }
  /** Своя клиника: адрес, фото, врачи, отзывы, услуги */
  | { name: 'clinic' }
  /** «Врачи клиники» */
  | { name: 'doctors' }
  /** «Найти врача» (этап 2а, п. 6): свободно сегодня, поиск по услуге и цене — ?screen=find из бота */
  | { name: 'find' }
  /** «Второе мнение / сравнить цены» (п. 8): запросы и предложения клиник — ?screen=opinion из бота */
  | { name: 'opinion' }
  | { name: 'news' }
  | { name: 'profile' }
  | { name: 'privacy' }
  /** Телефон: «Ещё» — остальные разделы плитками */
  | { name: 'more' }
  /**
   * Пошаговая запись (Wizard); doctorId — «Записаться снова» к этому врачу; preset — окно «Свободно сегодня» из поиска (услуга,
   * врач и время уже выбраны); forName — кого из семьи записываем
   */
  | { name: 'book'; doctorId?: number; serviceId?: number; preset?: FindPreset; forName?: string
    /** личная ссылка врача (бот, start=d_<код>_<id> → ?doctor=<id>&only=1): запись только к doctorId — без шага «Врач» */
    only?: boolean }

export type PapersTab = 'pay' | 'rx' | 'images' | 'contracts'

/**
 * go — открыть экран (шаг истории), up — вернуться: был здесь раньше — «назад», не был (пришёл по ссылке) — открыть этот экран,
 * instead — экран вместо нынешнего: записались — возвращаться к мастеру незачем; back — туда, откуда пришли. Строка — подтверждение, что вышло («Запись
 * отменена»): без него экран просто сменился, и непонятно, получилось ли.
 */
export type Ctx = {
  me: Me; t: T; lang: Lang; screen: Screen
  go: (s: Screen, notice?: string) => void
  up: (s: Screen, notice?: string) => void
  instead: (s: Screen, notice?: string) => void
  /** Туда, откуда пришли; null — это первый экран */
  back: (() => void) | null
  /** Запись или клиника поменялись — свежие данные и главная (или to) вместо нынешнего экрана */
  reload: (notice?: string, to?: Screen) => void
  onLang: (l: Lang) => void
}

/** Главная — и первый экран, и куда вернуться, когда больше некуда. */
export const HOME: Screen = { name: 'home' }

/**
 * С какого экрана начать. Кнопка бота (?screen=…, ?doctor=…) — её экран; клиник несколько и ни одна не выбрана (пришёл в бот без
 * ссылки клиники) — поиск стоматолога; есть запись — главная; иначе — сама запись, так короче. cabinet — открыли «Мой кабинет»
 * (/me или кнопка бота): всегда главная, там и история, и документы.
 */
export function firstScreen(me: Me, cabinet = false): Screen {
  const params = new URLSearchParams(launchSearch())
  const asked = params.get('screen')
  if (asked === 'opinion') return { name: 'opinion' }
  if (asked === 'find' || (me.clinicChoices?.length && !cabinet)) return { name: 'find' }
  const again = (me.doctors ?? []).find((d) => d.id === Number(params.get('doctor')))
  const nearest = bookingsOf(me)[0]
  // Личная ссылка врача (?doctor=<id>&only=1): сразу запись только к нему, даже если есть другая запись
  if (again && params.get('only') === '1') return { name: 'book', doctorId: again.id, only: true }
  if (asked === 'plan') return { name: 'plan' }
  if (asked === 'smile') return { name: 'treatment' }
  if (asked === 'brush') return { name: 'brush' }
  if (asked === 'teeth') return { name: 'teeth' }
  if (asked === 'bonuses') return { name: 'bonuses' }
  if (asked === 'family') return { name: 'family' }
  if (asked === 'papers') return { name: 'papers' }
  // «📅 Записаться на 1-й этап» под планом — сразу запись, даже если уже есть другая
  if (asked === 'book') return { name: 'book' }
  if (nearest && asked === 'reschedule') return { name: 'reschedule', id: nearest.id }
  if (nearest || cabinet) return HOME
  return again ? { name: 'book', doctorId: again.id } : { name: 'book' }
}

/** Приём отменён или закончился: убрать его из «кто я», чтобы экран не ждал свежего ответа. */
export function withoutBooking(me: Me, id: number): Me {
  const rest = bookingsOf(me).filter((x) => x.id !== id)
  return { ...me, booking: rest[0], bookings: rest, waiting: rest[0]?.waiting ?? false }
}

/** Известные коды ошибок сервера → текст на языке пациента; к «запись закрыта» — как связаться с клиникой. */
const ERRORS: Record<string, [key: string, call: boolean]> = {
  'subscription-paused': ['errPaused', true],
  'clinic-paused': ['errClinicPaused', true],
  'clinic-setting-up': ['settingUp', true],
  // Гонка или двойное нажатие: экран перечитывается сам (createQueryClient), просим повторить
  stale: ['errStale', false],
  'booking-off': ['errBookingOff', true],
  'already-booked': ['errAlreadyBooked', false],
  'too-many-bookings': ['errTooMany', false],
  'relatives-limit': ['errRelativesLimit', true],
  'no-card': ['paAddFirst', false],
  'no-booking': ['errNoBooking', false],
  'already-waiting': ['errAlreadyWaiting', false],
  'deposit-closed': ['errDepositClosed', false],
  'time-taken': ['taken', false],
  'opinion-limit': ['errOpinionLimit', false],
}

/** «Мои записи»: свои и родственников, ближайшие первыми (старый сервер присылал только booking). */
export function bookingsOf(me: Me): Booking[] {
  return me.bookings?.length ? me.bookings : me.booking ? [me.booking] : []
}

/** Запись поменялась (перенос, предоплата, лист ожидания) — та же правка в booking и в bookings. */
export function patchBooking(me: Me, id: number, patch: (b: Booking) => Booking): Me {
  const own = (b?: Booking) => (b && b.id === id ? patch(b) : b)
  return { ...me, booking: own(me.booking), bookings: me.bookings?.map((b) => own(b)!) }
}

/** «Позвоните в клинику: …» — только с номером; номера нет — «Свяжитесь с клиникой». */
export function callText(t: T, phone?: string | null): string {
  return phone ? t('callClinic', { phone }) : t('contactClinic')
}

/**
 * Ошибка для пациента: известный код — своими словами на его языке (сервер пишет по-русски, а в
 * «позвоните в клинику: » номер бывает пустым); нет записи (404) — что её уже нет; нет связи — на
 * его языке; остальное — текст сервера.
 */
export function errorText(t: T, e: unknown, phone?: string | null): string {
  if (!(e instanceof ApiError) || e.status === 0) return t('noConnection')
  if (isUpdatingError(e)) return t('updating')
  const known = e.code ? ERRORS[e.code] : undefined
  if (known) return known[1] ? `${t(known[0])} ${callText(t, phone)}` : t(known[0])
  if (e.status === 404) return t('errBookingGone')
  return e.message
}

/** Сколько дней в ленте: столько, на сколько вперёд сервер даёт записаться. */
export const daysOf = (me: Me) => stripLength(me.daysAhead)

/** Кого записываем: себя, родственника из списка (его id) или нового. */
export type Who = 'self' | 'new' | number

/** Новый родственник — поля формы; телефон пустой — номер записывающего. */
export type NewRelative = { fullName: string; birthDate: string; role?: FamilyRole; phone: string
  /** В поле даты набрано не всё: дата необязательна, но молча записать без неё нельзя */
  birthUnfinished?: boolean }

export const NO_RELATIVE: NewRelative = { fullName: '', birthDate: '', phone: '' }

/** «Кем приходится вам»: точный ответ (сын, жена, мама) и общий вид родства, который знает сервер и бот. */
export const ROLE_RELATION: Record<FamilyRole, Relation> = {
  SON: 'CHILD', DAUGHTER: 'CHILD', HUSBAND: 'SPOUSE', WIFE: 'SPOUSE', MOTHER: 'PARENT', FATHER: 'PARENT',
  BROTHER: 'SIBLING', SISTER: 'SIBLING', GRANDMOTHER: 'OTHER', GRANDFATHER: 'OTHER', OTHER: 'OTHER',
}
export const FAMILY_ROLES = Object.keys(ROLE_RELATION) as FamilyRole[]

/** Новый родственник для запроса: пустое не отправляем. */
export const relativeBody = (r: NewRelative) => ({
  fullName: r.fullName, birthDate: r.birthDate || undefined, relation: r.role && ROLE_RELATION[r.role], role: r.role, phone: phoneFromInput(r.phone) || undefined,
})

/** Ошибки полей формы — своими словами на языке пациента: сервер отвечает по-русски. Ключи — поля формы, пусто — ошибки нет. */
export function formErrors(t: T, lang: Lang, f: Record<string, string>): Record<string, string> {
  const own = (key: string, fallback: string) => (f[key] ? (lang === 'ru' ? f[key] : t(fallback)) : '')
  return {
    name: own('fullName', 'nameRequired'), phone: own('phone', 'phoneRequired'), consent: own('consent', 'consentRequired'),
    promo: own('promoCode', 'promoInvalid'), comment: f.comment ?? '', date: f.date ?? '',
    relName: own('relative.fullName', 'relativeNameRequired'), relBirth: own('relative.birthDate', 'relativeBirthInvalid'),
    relPhone: own('relative.phone', 'relativePhoneInvalid'), relRelation: own('relative.relation', 'relativeRelationRequired'),
  }
}

/**
 * Кого записать по умолчанию: себя, если у себя записи нет; иначе — первого незаписанного
 * родственника или нового (мама с записью пришла записать ребёнка).
 */
export function defaultWho(me: Me): Who {
  const booked = new Set(bookingsOf(me).map((b) => b.patientId))
  // Детская клиника (V310 бэкенда): записывают ребёнка — первого незаписанного из семьи или нового
  if (me.audience === 'KIDS') return (me.relatives ?? []).find((r) => !booked.has(r.id))?.id ?? 'new'
  if (!bookingsOf(me).some((b) => b.self !== false)) return 'self'
  return (me.relatives ?? []).find((r) => !booked.has(r.id))?.id ?? 'new'
}

/** ?promo=КОД в адресе запуска Mini App (ссылка из рекламы; дальше адрес меняется — см. useScreens); нет — пусто. Код — не личные данные. */
export function promoFromUrl(): string {
  try {
    const code = new URLSearchParams(launchSearch()).get('promo') ?? ''
    return /^[\p{L}\d]{3,20}$/u.test(code) ? code.toUpperCase() : ''
  } catch {
    return ''
  }
}

export const STATUS: Record<string, string> = { REQUESTED: 'requested', SCHEDULED: 'scheduled' }

/** «Аружан» в «Моих записях»; своя запись — «Вы». Старый сервер не присылал self — значит, своя. */
export function whose(t: T, b: Booking): string {
  return b.self === false ? b.patientName ?? '' : t('forMe')
}
