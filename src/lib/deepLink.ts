import { addDays, todayIn } from './time'
import type { Page } from './route'
import type { Schemas } from '../api/client'

/**
 * Куда открыть CRM по кнопке бота. Бот шлёт адреса Mini App с параметрами (AssetVersion.miniApp
 * бэкенда): ?appointment=ID — карточка приёма, ?day=tomorrow — завтра, ?patient=ID — новая запись
 * на этого пациента, ?patientCard=ID — карточка пациента, ?question=ID — вопрос пациента, ?supply=ID — материал на складе,
 * ?screen=month-report&month=2026-11 — «Касса → Отчёт за месяц» за этот месяц;
 * ?screen=cash|stats|earnings|support|support-tickets|pay-requests|survey|shifts|learn|agreement — раздел;
 * ?screen=schedule — «Расписание» (карточка дня Tish AI); ?screen=comeback — «Пациенты → Позвать снова», ?screen=debtors — «Касса → Должники» (готовые вопросы Tish AI);
 * ?screen=tasks&task=ID — «Пациенты → Задачи» (напоминание о задаче); ?screen=waitlist — «Пациенты → Лист ожидания»; ?screen=birthdays — «Пациенты → Дни рождения» (🔔 «Сегодня день рождения у N»); ?screen=leads — «Пациенты → Задачи», блок «📞 Перезвонить» сверху (раньше расписание и «Обращения»); ?screen=lab&order=ID — «Склад → Лаборатория»,
 * этот заказ (предупреждение «завтра примерка»); ?doctor=ID — «День»
 * этого врача (уведомление о приёмах коллеги), можно вместе с ?day=tomorrow;
 * ?screen=booked&day=today|tomorrow&unconfirmed=1&doctor=ID — «Пациенты → Записаны» на этот день, только
 * кто не подтвердил (кнопка «📲 Напомнить (N)» под утренней и вечерней сводкой);
 * ?contact=ТОКЕН — «Новая запись» с именем и номером контакта, присланного боту (номера в адресе нет: только
 * одноразовый токен, имя и номер фронт забирает POST /api/patients/shared-contact);
 * ?assist=ТОКЕН — «✏️ Изменить» под карточкой помощника в боте: «Новая запись» или окно задачи с заполненными полями
 * (черновик — POST /api/assist/draft, в адресе только одноразовый токен);
 * ?screen=booked&day=today&unmarked=1&doctor=ID — там же, сегодня, только прошедшие без отметки «явка / неявка»
 * (кнопка «Отметить (N)» напоминания после вечерней смены и «Отметить сегодня» в сводке 19:30).
 */

/**
 * Адрес запуска, каким он пришёл: App чистит его после разбора, а самозаписи пациента нужен
 * свой ?doctor=… («Записаться снова» к тому же врачу).
 */
let launched: string | null = null

/** App запоминает адрес запуска перед тем, как почистить его. */
export function rememberLaunch(search: string): void {
  launched = search
}

export function launchSearch(): string {
  return launched ?? window.location.search
}

export type DeepLink = {
  page: Page
  date?: string
  appointmentId?: number
  bookPatientId?: number
  /** «Записать» по обращению: «Новая запись» с именем и номером обращения (или его карточкой) */
  bookLeadId?: number
  /** Токен контакта из бота (?contact=…) */
  contactToken?: string
  /** QR карты бонусов пациента (?bonus=…, бэкенд V307): токен на 15 минут → карточка пациента своей клиники */
  bonusToken?: string
  /** QR прихода у кассы (?checkin=…): сотрудник навёл камеру — отметка «пришёл» в табеле */
  checkinToken?: string
  /** Токен черновика помощника в боте (?assist=…) */
  assistToken?: string
  /** Черновик задачи от помощника — открыть окно задачи с заполненными полями */
  taskDraft?: Schemas['AssistDraft']
  /** «Записать» из «Позвать снова → Отменили»: врач, услуга и длительность отменённой записи */
  bookDoctorId?: number
  bookServiceId?: number
  bookDuration?: number
  /** «Записать ещё одного члена семьи»: день и минута дня свободного времени после записи пациента */
  bookDate?: string
  bookMinutes?: number
  patientId?: number
  questionId?: number
  /** «Открыть» под напоминанием о задаче — «Пациенты → Задачи», эта задача */
  taskId?: number
  /** «Открыть» под предупреждением «завтра примерка» / «завтра срок» — раздел «Лаборатория», этот заказ */
  labOrderId?: number
  supplyId?: number
  tab?: string
  ticketId?: number
  doctorId?: number
  /** «Записаны»: только кто не подтвердил */
  unconfirmed?: boolean
  /** «Записаны»: только прошедшие без отметки «явка / неявка» */
  unmarked?: boolean
  /** «Касса → Отчёт за месяц»: месяц 'YYYY-MM' */
  month?: string
}

export function readDeepLink(search: string, today = todayIn()): DeepLink | null {
  const p = new URLSearchParams(search)
  const num = (key: string) => {
    const n = Number(p.get(key))
    return Number.isInteger(n) && n > 0 ? n : undefined
  }
  const screen = p.get('screen')
  if (num('appointment')) return { page: 'schedule', appointmentId: num('appointment') }
  if (num('patient')) return { page: 'schedule', bookPatientId: num('patient') }
  const contact = p.get('contact')
  if (contact && /^[A-Za-z0-9_-]{16,64}$/.test(contact)) return { page: 'schedule', contactToken: contact }
  const bonus = p.get('bonus')
  if (bonus && /^[A-Za-z0-9_-]{24}$/.test(bonus)) return { page: 'patients', bonusToken: bonus }
  const checkin = p.get('checkin')
  if (checkin && /^[A-Za-z0-9_-]{24}$/.test(checkin)) return { page: 'cash', tab: 'earnings', checkinToken: checkin }
  const assist = p.get('assist')
  if (assist && /^[A-Za-z0-9_-]{16,64}$/.test(assist)) return { page: 'schedule', assistToken: assist }
  if (num('patientCard')) return { page: 'patients', patientId: num('patientCard') }
  if (num('question')) return { page: 'patients', questionId: num('question') }
  if (num('supply')) return { page: 'stock', supplyId: num('supply') }
  if (screen === 'cash') return { page: 'cash', tab: 'money' }
  if (screen === 'stats') return { page: 'cash', tab: 'analytics' }
  if (screen === 'earnings') return { page: 'cash', tab: 'earnings' }
  // «📊 Открыть отчёт» под сводкой 1-го числа и «Отправить себе» (бэкенд MonthReportSender)
  if (screen === 'month-report') {
    const month = p.get('month')
    return { page: 'cash', tab: 'month', month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined }
  }
  if (screen === 'support') return { page: 'help', tab: 'support', ticketId: num('ticket') }
  if (screen === 'survey') return { page: 'help', tab: 'survey' }
  // Напоминание «подпишите договор» (бот или push админу)
  if (screen === 'agreement') return { page: 'settings', tab: 'agreement' }
  // «Кто на смене» — «Клиника → Рабочее время», вкладка смен
  if (screen === 'shifts') return { page: 'clinic', tab: 'shifts' }
  // «Для пациента»: 3D-атлас и презентации
  if (screen === 'learn') return { page: 'learn' }
  // «📞 Пора перезвонить по обращению» (бот или push): с 2026-12-09 — «Пациенты → Задачи», обращения сверху списка
  if (screen === 'leads') return { page: 'patients', tab: 'tasks' }
  // Напоминание о задаче (бот или push): «Пациенты → Задачи»
  // «💬 Пациент спрашивает клиники» (бот или push): «Пациенты → Вопросы → Запросы города»
  // с 2026-12-09 «Запросы» — часть «Вопросов» (переключатель «Запросы города»): адрес #/patients/opinions ведёт туда (lib/route)
  if (screen === 'opinions') return { page: 'patients', tab: 'opinions' }
  // «Открыть лист ожидания» под заявкой «Подберите мне время» (V289 бэкенда)
  if (screen === 'waitlist') return { page: 'patients', tab: 'waitlist' }
  // «🎄 Поздравьте пациентов» (бот, 31 декабря) — карточка поздравления там же, над именинниками
  if (screen === 'birthdays' || screen === 'greeting') return { page: 'patients', tab: 'birthdays' }
  // 🔔 без своей ссылки — раздел по виду уведомления (bell/target.ts): оценки, вопросы, склад; лимит ИИ, приглашения коллег
  if (screen === 'ratings') return { page: 'patients', tab: 'ratings' }
  if (screen === 'questions') return { page: 'patients', tab: 'questions' }
  if (screen === 'stock') return { page: 'stock' }
  if (screen === 'schedule') return { page: 'schedule' }
  // «Открыть пациентов»: Альтрон нашёл нескольких однофамильцев
  if (screen === 'patients') return { page: 'patients', tab: 'all' }
  // Готовые вопросы Tish AI (бэкенд QuickAsk): «Открыть «Позвать снова»», «Открыть должников»
  if (screen === 'comeback') return { page: 'patients', tab: 'comeback' }
  // «Пациент с сайта подключает Telegram» без карточки (старые уведомления): «Пациенты → Без бота», список «Ждут привязки»
  if (screen === 'nobot') return { page: 'patients', tab: 'nobot' }
  if (screen === 'debtors') return { page: 'cash', tab: 'debtors' }
  if (screen === 'ai') return { page: 'settings', tab: 'ai' }
  // «WhatsApp клиники отключился» (Meta сбросила токен) — «Настройки → WhatsApp» с кнопкой «Подключить WhatsApp»
  if (screen === 'whatsapp') return { page: 'settings', tab: 'whatsapp' }
  // «Ваш WhatsApp отключился» врачу (свой номер, V440 бэкенда) — «Мой профиль», раздел «Мой WhatsApp»
  if (screen === 'profile') return { page: 'me', tab: 'profile' }
  // «Как дела в филиалах» (Альтрон) — «Я → Мои клиники», сводка сверху
  if (screen === 'clinics') return { page: 'me', tab: 'clinics' }
  if (screen === 'invite') return { page: 'settings', tab: 'plan' }
  if (screen === 'tasks') return { page: 'patients', tab: 'tasks', taskId: num('task') }
  // «Завтра примерка / срок, а работа не пришла» (бот или push): раздел «Лаборатория» (до 2026-12-03 — вкладка «Склада»)
  if (screen === 'lab') return { page: 'lab', labOrderId: num('order') }
  // Утреннее «🛒 Пора заказать» (бот или push): «Склад → Заказ»
  if (screen === 'purchase') return { page: 'stock', tab: 'purchase' }
  if (screen === 'booked') {
    const day = p.get('day') === 'tomorrow' ? addDays(today, 1) : p.get('day') === 'today' ? today : undefined
    return { page: 'patients', tab: 'booked', date: day, unconfirmed: p.get('unconfirmed') === '1', unmarked: p.get('unmarked') === '1', doctorId: num('doctor') }
  }
  if (screen === 'support-tickets') return { page: 'platform', tab: 'feedback/tickets' }
  if (screen === 'pay-requests') return { page: 'platform', tab: 'clinics' }
  const tomorrow = p.get('day') === 'tomorrow' ? addDays(today, 1) : undefined
  if (num('doctor')) return { page: 'schedule', doctorId: num('doctor'), date: tomorrow }
  if (tomorrow) return { page: 'schedule', date: tomorrow }
  return null
}

/**
 * Адрес (без «#/»), куда ведёт ссылка: раздел и подраздел — #/cash/earnings, #/patients/questions,
 * #/help/support, #/clinic/shifts. Подраздел в адресе — его и откроет раздел (lib/sub), и подсветит меню.
 */
export function linkHash(link: DeepLink): string {
  const sub = link.page === 'patients'
    // Карточка пациента (имя в приёме, кнопка бота) — поверх списка «Все», как раньше
    ? (link.questionId ? 'questions' : link.tab ?? (link.patientId ? 'all' : undefined))
    : link.page === 'stock' ? (link.tab === 'purchase' ? link.tab : undefined) : link.tab
  return sub ? `${link.page}/${sub}` : link.page
}
