import type { Schemas } from '../api/client'
import type { Page } from '../lib/route'
import { isAssistant, seesAllMoney, seesCashDay, seesOwnEarnings, seesOwnPurchases, seesRatings, takesAdvance } from '../lib/roles'
import { COMEBACK_CARDS, slugOf } from '../patients/comebackCards'
import { CLINIC_ITEMS, SETTINGS_GROUPS, type SettingsItem, type SettingsTab } from '../settings/items'
import { WORK_VIEWS, workViewInHash } from '../settings/workViews'

type Me = Schemas['BookingViewsMe']

/**
 * Подраздел в меню: адрес (#/раздел/key), подпись; у «Настроек» — группа (подзаголовком в листе и панели).
 * Иконка — по разделу и ключу (layout/subIcons.tsx), в оттенке раздела.
 */
export type Sub = { key: string; title: string; group?: string; hint?: string; short?: string }

/**
 * Короткие подписи вкладок раздела, открытого из «Ещё» на телефоне (2026-12-09): там все вкладки на виду в 390px, длинные
 * («Документы для пациента») растягивали полосу на четыре строки. Полное название — подписью для читалок экрана.
 */
const SUB_SHORT: Partial<Record<Page, Record<string, string>>> = {
  settings: { messages: 'Сообщения', attract: 'Привлечение', documents: 'Документы', patients: 'Метки и скидки' },
  clinic: { services: 'Услуги' },
  platform: { mailing: 'Рассылка' },
}

/**
 * Короткая подсказка под названием подраздела в листе из нижнего меню (телефон, layout/NavSheet.tsx): что там,
 * в 2–5 словах. «Клиника» и «Настройки» берут свою из settings/items.
 */
const SUB_HINTS: Partial<Record<Page, Record<string, string>>> = {
  patients: {
    all: 'Вся база и поиск', booked: 'У кого есть запись', waitlist: 'Ждут свободного времени', birthdays: 'Поздравить именинников', comeback: 'Бросили, отменили, группы',
    recall: 'Пора на профосмотр', nobot: 'Пригласить в бот клиники', xray: 'Журнал снимков и доз, печать', implants: 'Партии и кому пора коронку', ortho: 'Брекеты, элайнеры: кого позвать', questions: 'Из бота и запросы города',
    tasks: 'Перезвонить, напомнить, сделать', ratings: 'Как оценили приёмы',
  },
  cash: {
    money: 'Касса, выручка, долги', day: 'Наличные за день', earnings: 'Заработок, чистыми, мои расходы', analytics: 'Выручка и средний чек',
    expenses: 'Аренда, закупки, прочее', debtors: 'Кто должен клинике', gifts: 'Подарочные сертификаты с кодом', salary: 'Расчёт врачам и персоналу',
    // «Приёмы за месяц» (до 2026-12-06 — «Отчёт»): ключ прежний, адрес #/cash/report работает
    report: 'Все приёмы с оплатой, в бот', month: 'Итоги месяца и выводы',
  },
  stock: {
    materials: 'Материалы и товары: остатки, списание', spending: 'Покупки по месяцам', purchase: 'Что купить у поставщиков', stocktake: 'Пересчёт склада и расхождения', sterilization: 'Журнал циклов автоклава',
  },
  platform: {
    clinics: 'Все клиники и тарифы', labs: 'Кабинеты лабораторий, вход', analytics: 'Рост и активность', goals: 'Цели месяца всех врачей', finance: 'Оплаты клиник', feedback: 'Обращения и опросы',
    mailing: 'WhatsApp и бот руководителям', health: 'Ошибки и задачи сервера', ai: 'Сколько тратит ИИ',
    settings: 'Договор и тарифы',
  },
}

function withHints(page: Page, subs: Sub[]): Sub[] {
  const hints = SUB_HINTS[page]
  const shorts = SUB_SHORT[page]
  const hinted = hints ? subs.map((s) => (s.hint || !hints[s.key] ? s : { ...s, hint: hints[s.key] })) : subs
  return shorts ? hinted.map((s) => (shorts[s.key] ? { ...s, short: shorts[s.key] } : s)) : hinted
}

/** Числа у подразделов («Вопросы» — ждут ответа, «Лист ожидания» — сколько ждут, «Задачи» — просроченные и кому перезвонить). */
export type Counts = Partial<Record<string, number>>

/**
 * Заметное число — красная точка-счётчик (с 2026-11-20, шаг 6А; раньше бирюзовое): новое, что ждёт действия;
 * остальные — серым. Всегда заметные — вопросы пациентов, просроченные задачи и необработанные обращения (2026-12-03,
 * владелец: «обращения легко забываются… пока вопрос не решён, красным отображать эту вкладку»):
 * - «Записаны» — заявки пациентов из бота и с сайта ждут «Подтвердить» (сервер: /api/appointments/requests/count);
 * - «Вопросы» — вопросы из бота без ответа и (с 2026-12-09, бывшая вкладка «Запросы») «Запросы города» города без ответа;
 * - «Задачи» — мои просроченные и (с 2026-12-09, бывшая вкладка «Перезвонить») новые обращения «Не записался» и
 *   «перезвонить» сегодня или раньше (/api/leads/summary);
 * - «Платформа → Обратная связь» — обращения клиник ждут ответа и запросы на удаление клиники; «Платформа → Клиники» —
 *   новые заявки с /join и оплаты на проверке (/api/platform/attention).
 * - «Расписание» (раздел без подразделов, ключ — имя раздела) — те же заявки на запись (2026-12-03, владелец: «заявки
 *   позаметнее, чтобы сразу их увидеть»): число у раздела, плашка над расписанием (schedule/RequestsBanner).
 * - «Лаборатория» (раздел без подразделов, 2026-12-03) — работы, у которых срок у техника прошёл (lab/labCount.ts).
 * - «Касса» регистратуры и «Касса → Должники» руководителя (2026-12-09) — просрочили платёж по графику рассрочки
 *   (cash/InstallmentsDue).
 * «Лист ожидания» — красный, когда есть кого позвать (patientsCounts.ts); «Дни рождения» — когда есть кого поздравить.
 */
export const LOUD: ReadonlySet<string> = new Set(['patients/questions', 'patients/tasks', 'patients/booked',
  'platform/feedback', 'platform/clinics', 'schedule', 'lab', 'cash', 'cash/debtors'])

/**
 * Числа «сколько всего», а не «что сделать»: серыми видны у подраздела, в сумму у раздела идут, только когда заметные
 * (красные) — «Лист ожидания» с теми, кого пора позвать (patientsCounts.ts). Иначе давний лист держал бы число у
 * «Пациентов» неделями.
 */
const QUIET_TOTALS: ReadonlySet<string> = new Set(['patients/waitlist', 'patients/comeback'])

/** Заметное ли число у подраздела: `loud` — набор от Shell (LOUD + то, что заметно сейчас), без него — LOUD. */
export function isLoud(loud: ReadonlySet<string> | undefined, page: Page, key: string): boolean {
  return (loud ?? LOUD).has(`${page}/${key}`)
}

/** «Склад → Заказ» — список к закупке у поставщиков. «Лаборатория» с 2026-12-03 — свой раздел меню (Shell). */
const PURCHASE_SUB: Sub = { key: 'purchase', title: 'Заказ' }
/** «Склад → Инвентаризация» (V540) — пересчёт склада документом; всем, кто ведёт склад (права проверяет сервер). */
const STOCKTAKE_SUB: Sub = { key: 'stocktake', title: 'Инвентаризация' }
/** «Склад → Стерилизация» — журнал циклов автоклава; всем сотрудникам клиники. */
const STERILIZATION_SUB: Sub = { key: 'sterilization', title: 'Стерилизация' }

/**
 * Подразделы раздела — те же, что были вкладками сверху, по тем же правам (сервер всё равно
 * проверяет сам). Первый — подраздел по умолчанию. Пусто — у раздела подразделов нет.
 */
export function subsOf(page: Page, me: Me): Sub[] {
  return withHints(page, rawSubsOf(page, me))
}

function rawSubsOf(page: Page, me: Me): Sub[] {
  switch (page) {
    case 'patients': {
      // Две группы по смыслу (2026-12-09, владелец: «расположи по названию и смыслу»): списки пациентов — сверху, как и были;
      // ниже — что ждёт ответа или дела. Подзаголовки — в листе на телефоне и в меню слева.
      // Ушли 2026-12-09 (старые адреса — lib/route): «Перезвонить» — в «Задачи» (обращения сверху списка задач), «Запросы» —
      // в «Вопросы» (переключатель «Из бота / Запросы города»), «До и после» — в «Клинику» (фото и работы клиники, не список
      // пациентов). Раньше: «Позвать снова» вобрала «Бросили лечение» и «Группы» (2026-11-24); ассистенту — «Профосмотр»
      const lists = 'Списки пациентов'
      const reply = 'Ответить и сделать'
      // Журналы клиники — не списки пациентов (владелец, 2026-12-29: «в пациентах почему имплант, рентген?»): своя группа, адреса прежние
      const journals = 'Журналы'
      return [{ key: 'all', title: 'Все', group: lists }, { key: 'booked', title: 'Записаны', group: lists },
        // «Позвать снова» — третьим (2026-12-11, владелец): сразу после «Записаны», выше «Листа ожидания»
        isAssistant(me) ? { key: 'recall', title: 'Профосмотр', group: lists } : { key: 'comeback', title: 'Позвать снова', group: lists },
        { key: 'waitlist', title: 'Лист ожидания', group: lists },
        // «Дни рождения» (2026-12-02, владелец: из «Расписания» — сюда, с числом, пока кого-то не поздравили)
        { key: 'birthdays', title: 'Дни рождения', group: lists },
        // «Без бота» (2026-11-20) — кого пригласить в бот клиники: напоминания станут бесплатными
        { key: 'nobot', title: 'Без бота', group: lists },
        // «Вопросы» — из бота клиники и (с 2026-12-09) «Запросы города» пациентов Tish города: пациент написал — надо ответить
        { key: 'questions', title: 'Вопросы', group: reply },
        // «Задачи» — свои дела и (с 2026-12-09) кому перезвонить по обращениям «Не записался»
        { key: 'tasks', title: 'Задачи', group: reply },
        // «Оценки» (2026-11-19) — в конце: смотрят реже, чем записывают и отвечают; кто чьи оценки видит — lib/roles
        ...(seesRatings(me) ? [{ key: 'ratings', title: 'Оценки', group: reply }] : []),
        // «Журнал рентгена» (V541) — медданные: регистратуре не показываем (сервер ей ответит 403)
        ...(me.reception ? [] : [{ key: 'xray', title: 'Рентген', group: journals }]),
        // «Импланты» (V572) — у клиник, где есть имплантация (услуга в прайсе или уже есть записи): решает сервер (me.implants)
        ...(me.implants ? [{ key: 'implants', title: 'Импланты', group: journals }] : []),
        // «Ортодонтия» (2027-01-01) — все на брекетах, элайнерах и в ретенции одним списком: у клиник, где есть ортодонтия
        // (услуга в прайсе или уже ведут журнал дуг, план, ретенцию), — решает сервер (me.ortho); регистратуре не показывает
        ...(me.ortho ? [{ key: 'ortho', title: 'Ортодонтия', group: journals }] : [])]
    }
    case 'cash': {
      // Без денег (регистратура без кресла) — «К оплате на кассе» и, с 2026-12-29, «Касса дня»: ящик у неё
      if (!seesAllMoney(me) && me.doctorId == null) {
        return seesCashDay(me) ? [{ key: 'money', title: 'К оплате', hint: 'Кто платит сейчас' }, { key: 'day', title: 'Касса дня' }] : []
      }
      // «Касса дня» (шаг 3Б) — наличные в ящике за день: деньги всей клиники, как выручка клиники (сервер: seesAllDoctors)
      const subs: Sub[] = [{ key: 'money', title: 'Деньги' }, { key: 'day', title: 'Касса дня' }, { key: 'earnings', title: 'Мой заработок' }, { key: 'analytics', title: 'Аналитика' },
        { key: 'expenses', title: 'Расходы' }, { key: 'debtors', title: 'Должники' }, { key: 'gifts', title: 'Сертификаты' }, { key: 'salary', title: 'Зарплата' },
        { key: 'report', title: 'Приёмы за месяц' }, { key: 'month', title: 'Отчёт за месяц' }]
      // «Мой заработок» — у врача со своим креслом (заработок других врачей руководитель смотрит из «Зарплаты» —
      // «Как видит врач»). «Отчёт за месяц» (2026-12-05) —
      // деньги всей клиники, руководителю и платформе (сервер: Staff.seesAllDoctors); «Касса дня» — ещё и регистратуре
      return subs
        .filter((s) => (s.key !== 'earnings' || seesOwnEarnings(me)) && (s.key !== 'day' || seesCashDay(me)) && (s.key !== 'month' || seesAllMoney(me))
          // «Сертификаты» (V465) — продают регистратура и руководитель (сервер: как «Внести аванс»)
          && (s.key !== 'gifts' || takesAdvance(me)))
    }
    case 'stock':
      // «Расходы на склад» (покупки по месяцам) — тому, кто видит деньги всех врачей (сервер: seesAllDoctors):
      // админ-врач при «врачи работают независимо» закупок чужих складов не видит. Врачу в независимой
      // клинике со своим складом — «Мои закупки»: тот же экран по его складу; остальным — только материалы
      // «Заказ» (что купить у поставщиков) — всем, кто ведёт склад: права как у поставки
      if (seesAllMoney(me)) return [{ key: 'materials', title: 'Остатки' }, { key: 'spending', title: 'Расходы на склад' }, PURCHASE_SUB, STOCKTAKE_SUB, STERILIZATION_SUB]
      return seesOwnPurchases(me)
        ? [{ key: 'materials', title: 'Остатки' }, { key: 'spending', title: 'Мои закупки' }, PURCHASE_SUB, STOCKTAKE_SUB, STERILIZATION_SUB]
        : [{ key: 'materials', title: 'Остатки' }, PURCHASE_SUB, STOCKTAKE_SUB, STERILIZATION_SUB]
    case 'platform':
      // 14 вкладок в строку не влезали — с 2026-11-14 их 9 (с 2026-11-27 — 8, «Маркетинг» убран): «Обратная связь»
      // (обращения + опросы), «Рассылка клиникам» (по одной в WhatsApp + всем сразу в бот); «Договор» и «Тарифы» — в
      // «Настройках». Старые адреса — lib/route (PLATFORM_MOVED). Менеджеру — «Клиники», «Лаборатории» и «Обратная связь» (опросы и «До и после», V468; сервер: остальное 403)
      // Вошёл по короткому паролю (me.platformPasswordShort, ADR 0009 бэкенда): раздел — одна подсказка, без подразделов
      if (!me.platform) return []
      if (!me.owner) return [{ key: 'clinics', title: 'Клиники' }, { key: 'labs', title: 'Лаборатории' }, { key: 'feedback', title: 'Обратная связь' }]
      return [['clinics', 'Клиники'], ['labs', 'Лаборатории'], ['analytics', 'Аналитика'], ['goals', 'Цели врачей'], ['finance', 'Финансы'], ['feedback', 'Обратная связь'],
        ['mailing', 'Рассылка клиникам'], ['health', 'Здоровье'], ['ai', 'Расход ИИ'], ['settings', 'Настройки']]
        .map(([key, title]) => ({ key: key!, title: title! }))
    case 'clinic':
      // «Клиника» (с 2026-11-10 — раздел меню): о клинике, персонал, услуги, рабочее время, кресла
      return CLINIC_ITEMS.filter((i) => !i.hidden && i.show(me)).map((i) => ({ key: i.key, title: i.title, hint: i.hint }))
    case 'settings':
      // Пусто (у роли нет ни одного пункта) — раздела «Настройки» в меню нет (Shell)
      return SETTINGS_GROUPS.flatMap(([group, items]) => items
        .filter((i) => !i.hidden && i.show(me))
        .map((i) => ({ key: i.key, title: i.title, group, hint: i.hint })))
    default:
      return []
  }
}

/** Открытый подраздел: из адреса, если он есть в списке; иначе первый. */
export function currentSub(subs: Sub[], chosen: string | null | undefined): string | null {
  if (!subs.length) return null
  return subs.some((s) => s.key === chosen) ? chosen! : subs[0]!.key
}

/** Число у подраздела и сумма у свёрнутого раздела. */
export function countOf(counts: Counts, page: Page, key: string): number {
  return counts[`${page}/${key}`] ?? 0
}

export function sumOf(counts: Counts, page: Page, subs: Sub[], loudSet?: ReadonlySet<string>): { total: number; loud: boolean } {
  let total = 0
  let loud = false
  // У раздела без подразделов («Расписание») число — его собственное, ключ — имя раздела
  if (subs.length === 0) {
    const own = counts[page] ?? 0
    return { total: own, loud: own > 0 && (loudSet ?? LOUD).has(page) }
  }
  for (const s of subs) {
    const n = countOf(counts, page, s.key)
    const isLoudHere = n > 0 && isLoud(loudSet, page, s.key)
    if (!isLoudHere && QUIET_TOTALS.has(`${page}/${s.key}`)) continue
    total += n
    if (isLoudHere) loud = true
  }
  return { total, loud }
}

/**
 * Подпись числа для читалок экрана: что именно ждёт («Вопросы: 3 без ответа»). Неизвестное — «Название · 3».
 * `key` — подраздел; null — сам раздел (у кнопки раздела в меню).
 */
export function countLabel(page: Page, key: string | null, title: string, n: number): string {
  switch (key == null ? page : `${page}/${key}`) {
    case 'patients/questions': return `${title}: ${n} без ответа`
    case 'patients/booked': return `${title}: заявок ждут подтверждения — ${n}`
    case 'schedule': return `${title}: заявок ждут подтверждения — ${n}`
    case 'lab': return `${title}: срок у техника прошёл — ${n}`
    case 'community': return `${title}: непрочитанных — ${n}`
    case 'patients/tasks': return `${title}: ждут — ${n}`
    case 'platform/feedback': return `${title}: обращений без ответа — ${n}`
    case 'platform/clinics': return `${title}: ждут решения — ${n}`
    default: return key == null ? `${title}: новое — ${n}` : `${title} · ${n}`
  }
}

/**
 * Без команды (2026-11-30, владелец: «скрыть вещи, которые нужны только клиникам… слишком много вкладок для начала путает»):
 * - `solo` — частная практика: вошёл врач, и он в клинике один (один работающий врач, нет регистратуры, ассистента,
 *   руководителя без кресла — `team` из /api/tasks/assignees: все, кто входит);
 * - `independent` — врач (не руководитель) в клинике, где врачи работают отдельно (`clinic.independentDoctors`).
 * null — обычная клиника. Появился второй сотрудник — режим уходит сам, вкладки возвращаются.
 */
export type Lean = 'solo' | 'independent' | null

/** Сотрудников клиники со входом (null — ещё не знаем: тогда судим по врачам и регистратуре из me). */
export function leanOf(me: Me, team: number | null | undefined): Lean {
  if (!me.doctor || me.doctorId == null || isAssistant(me) || me.reception) return null
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false).length
  if (me.admin && doctors <= 1 && !me.hasReception && (team == null || team <= 1)) return 'solo'
  if (!me.admin && me.clinic?.independentDoctors) return 'independent'
  return null
}

/**
 * Что нужно только команде — без неё прячем: «Касса дня» (наличные в ящике за смену), «Зарплата», «Кресла» (общие
 * кресла врачей); частной практике ещё «Мой заработок» (все деньги — его: хватает «Денег»). «Задачи» — только если они есть.
 */
const TEAM_ONLY: ReadonlySet<string> = new Set(['cash/day', 'cash/salary', 'clinic/chairs'])
const SOLO_ONLY: ReadonlySet<string> = new Set(['cash/earnings'])

export function hiddenLean(lean: Lean, page: Page, key: string, hasTasks: boolean): boolean {
  if (!lean) return false
  const id = `${page}/${key}`
  if (id === 'patients/tasks') return !hasTasks
  return TEAM_ONLY.has(id) || (lean === 'solo' && SOLO_ONLY.has(id))
}

/**
 * Подразделы на виду: все по порядку (порядок не меняется никогда, открытый просто подсвечен), кроме спрятанных без
 * команды (`hiddenLean`). Открытый спрятанный (пришли по адресу #/cash/salary) — на своём месте, чтобы было видно, где ты.
 * Полный список (`subsOf`) не меняется: адреса работают всегда (useSection берёт его).
 */
export function visibleSubs(page: Page, subs: Sub[], o: { active?: string | null; lean?: Lean; hasTasks?: boolean; emptyStock?: boolean } = {}): Sub[] {
  if (!o.lean && !o.emptyStock) return subs
  return subs.filter((s) => s.key === o.active
    || (!hiddenLean(o.lean ?? null, page, s.key, o.hasTasks ?? false) && !(o.emptyStock && page === 'stock' && EMPTY_STOCK_HIDDEN.has(s.key))))
}

/**
 * Пустой склад (ни одного материала — на «Материалах» мастер «Заполнить склад за минуту»): «Расходы на склад»
 * («Мои закупки»), «Заказ» и «Инвентаризация» пустые и только уводят от мастера — прячем, пока склад не заполнят (QA 2026-12-03).
 */
const EMPTY_STOCK_HIDDEN: ReadonlySet<string> = new Set(['spending', 'purchase', 'stocktake'])

/**
 * Вкладки «Настроек», нужные только команде (2026-11-30): частной практике (`solo`) не показываем «Скидки» (кто из
 * сотрудников даёт скидку и сколько) и «Правка приёмов» (что можно менять врачам) — врач в клинике один, решает сам.
 */
const SOLO_SETTINGS: ReadonlySet<string> = new Set(['discounts', 'visit-edit'])

/**
 * WhatsApp, банк (пока нет договоров с Meta и банками) и кнопка записи на свой сайт — во вкладках не предлагаем
 * (владелец 2026-12-30: «не надо усложнять программу»); экраны открываются по адресу, уже стоящие кнопки работают.
 */
const LATER_SETTINGS: ReadonlySet<string> = new Set(['whatsapp', 'bank', 'site-widget'])

export function hiddenLeanSetting(lean: Lean, tab: string): boolean {
  return lean === 'solo' && SOLO_SETTINGS.has(tab)
}

/** Вкладки пункта «Настроек» этой роли (права вкладки, без нужных только команде); выбранная (`chosen`) — всегда на месте. */
export function settingsTabsOf(item: SettingsItem, me: Me, lean: Lean, chosen?: string | null): SettingsTab[] {
  return (item.tabs ?? []).filter((t) => t.show(me) && (t.key === chosen || !(hiddenLeanSetting(lean, t.key) || LATER_SETTINGS.has(t.key))))
}

/**
 * Вкладка внутри подраздела: подпись и кусок адреса после подраздела (`slug`; null — вкладка по умолчанию, адрес без него).
 * Адрес — #/раздел/подраздел/slug.
 */
export type InnerTab = { key: string; title: string; slug: string | null }

/**
 * Вкладки внутри подраздела — для листа подразделов на телефоне (layout/NavSheet: «Позвать снова ⌄» раскрывает
 * карточки, 2026-11-30, владелец: «может тут добавим возможность раскрыть подвкладки?»). Один источник со страницами:
 * - «Настройки → пункт» — вкладки пункта (settings/items, те же права и `hiddenLeanSetting`, что у SettingsPage);
 * - «Пациенты → Позвать снова» — постоянные карточки (patients/comebackCards; свои группы — данные, их в листе нет);
 * - «Клиника → Рабочее время» — виды (settings/workViews).
 * Только вкладки со своим адресом. Меньше двух — пусто (раскрывать нечего). `active` — вкладка из адреса: спрятанная
 * без команды, но открытая по ссылке, остаётся на месте (как на странице).
 */
export function innerTabsOf(page: Page, sub: string, me: Me, o: { lean?: Lean; active?: string | null } = {}): InnerTab[] {
  let tabs: InnerTab[] = []
  if (page === 'settings') {
    const item = SETTINGS_GROUPS.flatMap(([, list]) => list).find((i) => i.key === sub && !i.hidden && i.show(me))
    tabs = item ? settingsTabsOf(item, me, o.lean ?? null, o.active).map((t) => ({ key: t.key, title: t.title, slug: t.key })) : []
  } else if (page === 'patients' && sub === 'comeback' && !isAssistant(me)) {
    tabs = COMEBACK_CARDS.map((c) => ({ key: c.key, title: c.name, slug: slugOf(c.key) }))
  } else if (page === 'clinic' && sub === 'hours' && CLINIC_ITEMS.some((i) => i.key === 'hours' && i.show(me))) {
    tabs = WORK_VIEWS.map((v) => ({ key: v.key, title: v.title, slug: v.slug }))
  }
  return tabs.length > 1 ? tabs : []
}

/**
 * Какая вкладка подраздела открыта по адресу: undefined — адрес не этого подраздела; null — вкладка по умолчанию (без
 * куска после подраздела); иначе — кусок адреса (slug). «Рабочее время» — и по старым #/clinic/shifts, /timeoff.
 */
export function innerTabInHash(page: Page, sub: string): string | null | undefined {
  if (page === 'clinic' && sub === 'hours') {
    const view = workViewInHash()
    return view == null ? undefined : WORK_VIEWS.find((v) => v.key === view)?.slug ?? null
  }
  const [name, item, slug] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (name !== page || item !== sub) return undefined
  return slug || null
}
