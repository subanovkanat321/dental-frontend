import { useEffect, useState, useSyncExternalStore } from 'react'

import { SETTINGS_ALIAS } from '../settings/items'

/**
 * Разделы CRM. Адрес — во фрагменте (#/patients): CRM отдаёт nginx одним index.html.
 * «Клиника» (#/clinic/<пункт>) — раздел меню с 2026-11-10 (бывшая группа «Настроек»). «Я» (#/me/<пункт>)
 * и «Помощь» (#/help/<пункт>) в дереве меню не раздел: их открывает блок «Я» и «Помощь» внизу меню.
 * «Ещё» (#/more, с 2026-12-09) — сетка значков остальных разделов (телефон: кнопка «Ещё» внизу; layout/MoreGrid.tsx).
 */
export type Page = 'schedule' | 'patients' | 'learn' | 'cash' | 'stock' | 'lab' | 'community' | 'clinic' | 'settings' | 'platform' | 'me' | 'help' | 'more'

const PAGES: readonly Page[] = ['schedule', 'patients', 'learn', 'cash', 'stock', 'lab', 'community', 'clinic', 'settings', 'platform', 'me', 'help', 'more']

/**
 * Пункты, переехавшие из «Настроек» (2026-11-10): старый адрес #/settings/<пункт> (закладки, кнопки
 * бота, руководство) — куда он ведёт теперь. «Персонал» стал staff (был doctors, ещё раньше members).
 */
const MOVED: Record<string, string> = {
  about: 'clinic/about', doctors: 'clinic/staff', members: 'clinic/staff', staff: 'clinic/staff', services: 'clinic/services',
  hours: 'clinic/hours', chairs: 'clinic/chairs', shifts: 'clinic/shifts', timeoff: 'clinic/timeoff',
  profile: 'me/profile', appearance: 'me/appearance', calendar: 'me/calendar', notifications: 'me/notifications', install: 'me/install',
  guide: 'help/guide', support: 'help/support', help: 'help/chat', survey: 'help/survey', privacy: 'help/privacy',
  // «Показать пациенту» стал разделом «Для пациента»
  learn: 'learn',
}

/**
 * Вкладки «Платформы», объединённые 2026-11-14 (их было 14 — не влезали в строку): старый адрес
 * #/platform/<вкладка> (закладки, «⌄», руководство, кнопки) — новая вкладка и её режим (третий кусок адреса).
 * «Договор» и «Тарифы» стали разделами «Настроек» платформы — третий кусок там — якорь раздела.
 */
export const PLATFORM_MOVED: Record<string, string> = {
  outreach: 'mailing/one', broadcast: 'mailing/all',
  tickets: 'feedback/tickets', support: 'feedback/tickets', surveys: 'feedback/surveys',
  agreements: 'settings/contract', contract: 'settings/contract', tariffs: 'settings/tariffs',
}

/**
 * «Бросили лечение» и «Группы» стали карточками вкладки «Позвать снова» (2026-11-24): старые адреса (закладки, плитки
 * «Аналитики», советы) — сюда; карточка — третий кусок адреса ({@link comebackCardInHash}).
 */
export const PATIENTS_MOVED: Record<string, string> = {
  dropped: 'patients/comeback/dropped', groups: 'patients/comeback',
  // 2026-12-09 (владелец: «пройдись по вкладкам и расположи по смыслу», «убери дубли»): «Перезвонить» и старые «Обращения» —
  // в «Задачи» (обращения сверху списка), «Запросы» — в «Вопросы» на «Второе мнение», «До и после» — в «Клинику»
  calls: 'patients/tasks', leads: 'patients/tasks', opinions: 'patients/questions/opinions', beforeafter: 'clinic/beforeafter',
}

/** Совсем старые разделы (закладки до «Настроек»): «Команда», «Аккаунт». */
const OLD: Record<string, string> = { team: 'clinic/staff', account: 'help/support' }

/**
 * Адрес как части [раздел, пункт]. Старый адрес заменяем новым на месте (replaceState — без лишнего
 * шага «назад»): дальше и меню, и раздел читают уже новый. Зовут все, кто читает адрес, — кто бы ни
 * прочитал первым после hashchange, увидит одно и то же.
 */
export function hashParts(): [string, string | undefined] {
  const [name = '', item, tab] = window.location.hash.replace(/^#\/?/, '').split('/')
  let to: string | undefined
  if (name === 'settings' && item && MOVED[item]) to = MOVED[item]
  // Вкладка переехала в другой пункт (2026-12-12: WhatsApp, Instagram, сайт и карты — в «Интеграции»):
  // #/settings/messages/whatsapp → #/settings/integrations/whatsapp
  else if (name === 'settings' && item && tab && SETTINGS_ALIAS[tab] && SETTINGS_ALIAS[tab] !== item && !SETTINGS_ALIAS[item]) to = `settings/${SETTINGS_ALIAS[tab]}/${tab}`
  // Пункт «Настроек», ставший вкладкой (2026-11-26): #/settings/reminder → #/settings/messages/reminder
  else if (name === 'settings' && item && SETTINGS_ALIAS[item]) to = `settings/${SETTINGS_ALIAS[item]}/${item}`
  else if (OLD[name]) to = OLD[name]
  else if (name === 'clinic' && (item === 'doctors' || item === 'members')) to = 'clinic/staff'
  else if (name === 'platform' && item && PLATFORM_MOVED[item]) to = `platform/${PLATFORM_MOVED[item]}`
  else if (name === 'patients' && item && PATIENTS_MOVED[item]) to = PATIENTS_MOVED[item]
  // Окно «📞 Перезвонить» в расписании (кнопка бота «Пора перезвонить», старые закладки) — с 2026-12-09 те же обращения в «Задачах»
  else if (name === 'schedule' && item === 'calls') to = 'patients/tasks'
  // «Склад → Лаборатория» стала своим разделом (2026-12-03, аудит: под «Складом» её не находили): закладки, руководство
  else if (name === 'stock' && item === 'lab') to = 'lab'
  // «Касса → Статистика» убрали (2026-12-05): неявки — в «Аналитике», оценки — «Пациенты → Оценки»
  else if (name === 'cash' && item === 'stats') to = 'cash/analytics'
  if (!to) return [name, item]
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/${to}`)
  const [n = '', i] = to.split('/')
  return [n, i]
}

function current(): Page {
  const [name] = hashParts()
  return (PAGES as readonly string[]).includes(name) ? (name as Page) : 'schedule'
}

/** Пункт раздела из адреса: #/settings/messages → 'messages', #/me/profile → 'profile'; без пункта — null. */
export function itemOf(page: Page): string | null {
  const [name, item] = hashParts()
  return name === page && item ? item : null
}

function onHashChange(fn: () => void): () => void {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

/** {@link itemOf} со слежением за адресом: #/help → null, #/help/guide → 'guide' (страница-список «Помощи» на телефоне). */
export function useItemOf(page: Page): string | null {
  return useSyncExternalStore(onHashChange, () => itemOf(page))
}

/** Страница из сетки «Ещё» на телефоне (#/more/bell — «Уведомления») — новой записью: «‹» и «назад» вернут в сетку. */
export function openMoreItem(item: string): void {
  window.location.hash = `/more/${item}`
}

/** Разделы, у которых на телефоне без пункта в адресе — страница-список пунктов (layout/ItemsList.tsx). */
const ITEMS_LISTS = ['settings', 'clinic', 'platform']

/** Запись истории — пункт, открытый из приложения (список «Настроек», блок «Я», «Помощь»): назад — шаг по истории. */
type FromApp = { tishFromSettings?: boolean }

function fromSettingsList(): boolean {
  return Boolean((window.history.state as FromApp | null)?.tishFromSettings)
}

/** Перейти и пометить новую запись (тот же адрес, только state), если открыли из приложения: из списка «Настроек»,
 *  «Клиники» или «Платформы» (#/settings без пункта — телефон, layout/ItemsList). */
function go(hash: string, mark = ITEMS_LISTS.includes(window.location.hash.replace(/^#\/?/, ''))): void {
  window.location.hash = hash
  if (mark) window.history.replaceState({ ...(window.history.state as object | null), tishFromSettings: true }, '')
}

/**
 * Открыть пункт «Настроек» — отдельной записью в истории: «Назад» вернёт. null — назад в список:
 * пришли из него — шагом назад по истории (иначе «Назад» телефона потом снова открыл бы пункт),
 * по ссылке (бот, закладка) — новой записью. Переехавший пункт (#/settings/doctors) — по новому адресу.
 */
export function openSettings(item: string | null): void {
  if (item == null && fromSettingsList()) window.history.back()
  else if (item == null) window.location.hash = '/settings'
  else if (MOVED[item]) go(`/${MOVED[item]}`)
  else go(`/settings/${item}`)
}

/**
 * Пункт из списка раздела на телефоне (layout/ItemsList: «Настройки», «Клиника», «Платформа») — новой записью: «‹ Пункт» в
 * шапке и «назад» телефона вернут в список.
 */
export function openListItem(page: Page, item: string): void {
  go(`/${page}/${item}`, true)
}

/**
 * «‹ Пункт» в шапке пункта на телефоне — в список раздела: открыли из списка — шагом назад по истории (иначе «назад»
 * телефона потом снова открыл бы пункт), по ссылке (поиск, кнопка бота, закладка) — заменой адреса на список.
 */
export function backToList(page: Page): void {
  if (fromSettingsList()) window.history.back()
  else window.location.replace(`${window.location.pathname}${window.location.search}#/${page}`)
}

/** Пункт раздела «Клиника»: #/clinic/staff. Внутри раздела — как подраздел (lib/sub). */
export function openClinic(item: string): void {
  window.location.hash = `/clinic/${item}`
}

/**
 * «Клиника → Рабочее время → График» с раскрытым редактором недели человека: #/clinic/hours/d12 (врач) или
 * #/clinic/hours/s555 (сотрудник, Telegram id). Единственное место, где меняют часы работы: карточка в
 * «Персонале» и «Мой профиль» ведут сюда. Новой записью — «Назад» вернёт в карточку.
 */
export function openWeekOf(person: string): void {
  window.location.hash = `/clinic/hours/${person}`
}

/** Чей редактор недели открыть по адресу (#/clinic/hours/d12 → 'd12'); иначе null. */
export function weekPersonInHash(): string | null {
  const [name, item, person] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'clinic' && item === 'hours' && person && /^[ds]-?\d+$/.test(person) ? person : null
}

/**
 * «Платформа → Клиники» с открытой карточкой клиники: #/platform/clinics/12. Строки «Аналитики» («Кому звонить»,
 * «Кто может уйти») ведут сюда — новой записью: «Назад» вернёт в аналитику.
 */
export function openPlatformClinic(id: number): void {
  window.location.hash = `/platform/clinics/${id}`
}

/** Чью карточку клиники открыть по адресу (#/platform/clinics/12 → 12); иначе null. */
export function platformClinicInHash(): number | null {
  const [name, item, id] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'platform' && item === 'clinics' && id && /^\d+$/.test(id) ? Number(id) : null
}

/** Карточку закрыли — адрес снова просто «Клиники» (заменой: без лишнего шага «назад»). */
export function clearPlatformClinic(): void {
  if (platformClinicInHash() == null) return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/platform/clinics`)
}

/** Третий кусок адреса «Платформы»: режим вкладки (#/platform/mailing/all → 'all') или якорь «Настроек»; иначе null. */
export function platformModeInHash(sub: string): string | null {
  hashParts()
  const [name, item, mode] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'platform' && item === sub && mode ? mode : null
}

/** Вкладка пункта «Настроек» из адреса: #/settings/messages/debt → 'debt'; нет — null. */
export function settingsTabInHash(item: string): string | null {
  hashParts()
  const [name, sub, tab] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'settings' && sub === item && tab ? tab : null
}

/** Выбрали вкладку пункта «Настроек» — адрес заменой (как режимы «Платформы»): обновили страницу — та же вкладка. */
export function setSettingsTabInHash(item: string, tab: string): void {
  const [name, sub] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (name !== 'settings' || (sub && sub !== item)) return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/settings/${item}/${tab}`)
}

/** «Вопросы»: какие открыты — «Второе мнение» (#/patients/questions/opinions) или из бота (без третьего куска). */
export function questionsKindInHash(): 'opinions' | null {
  hashParts()
  const [name, item, kind] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'patients' && item === 'questions' && kind === 'opinions' ? 'opinions' : null
}

/** Переключили «Из бота / Второе мнение» — адрес заменой: обновили страницу — тот же список. */
export function setQuestionsKindInHash(kind: 'bot' | 'opinions'): void {
  const [name, item] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (name !== 'patients' || (item && item !== 'questions')) return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/patients/questions${kind === 'opinions' ? '/opinions' : ''}`)
}

/** Карточка «Позвать снова» из адреса: #/patients/comeback/dropped → 'dropped'; нет — null. */
export function comebackCardInHash(): string | null {
  hashParts()
  const [name, item, card] = window.location.hash.replace(/^#\/?/, '').split('/')
  return name === 'patients' && item === 'comeback' && card ? card : null
}

/** Выбрали карточку — адрес заменой (как режимы «Платформы»): обновили страницу или поделились ссылкой — та же карточка. */
export function setComebackCardInHash(card: string | null): void {
  const [name, item] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (name !== 'patients' || item !== 'comeback') return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/patients/comeback${card ? `/${card}` : ''}`)
}

/**
 * Чей заработок открыт в «Касса → Зарплата» (руководитель, «Как видит врач»): #/cash/salary/12 — экран врача 12 так,
 * как его видит сам врач (только номер, без имени); иначе null — список «Зарплаты».
 */
export function salaryDoctorInHash(): number | null {
  const [name, item, who] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (name !== 'cash' || item !== 'salary' || !who) return null
  return /^\d{1,12}$/.test(who) ? Number(who) : null
}

/** «Как видит врач» из «Зарплаты» и «Итога месяца по врачам» — новой записью: «Назад» вернёт в таблицу. */
export function openDoctorEarnings(doctorId: number): void {
  window.location.hash = `/cash/salary/${doctorId}`
}

/** Сменили режим вкладки — адрес заменой (переключатель, как вкладки, не копит шаги «назад»). */
export function setPlatformModeInHash(sub: string, mode: string): void {
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/platform/${sub}/${mode}`)
}

/** Пункт блока «Я» (#/me/profile) или «Помощи» (#/help/guide) — новой записью: «‹ Назад» вернёт, откуда открыли. */
export function openMine(page: 'me' | 'help', item: string): void {
  go(`/${page}/${item}`, true)
}

/** «‹ Назад» из пункта «Я» или «Помощи»: открыли из приложения — шаг назад, по ссылке — в расписание. */
export function backFromMine(): void {
  if (fromSettingsList()) window.history.back()
  else window.location.hash = '/schedule'
}

/** Перейти в раздел меню (из пункта «Настроек»-ссылки). */
export function openSection(page: Page): void {
  go(`/${page}`)
}

/**
 * Раздел из адреса: обновили страницу или нажали «Назад» в браузере — остаёмся где были.
 * Своя маленькая «маршрутизация» вместо React Router: разделов пока немного, библиотека — лишний вес.
 */
export function usePage(): [Page, (page: Page) => void] {
  const [page, setPage] = useState(current)
  useEffect(() => {
    const onHash = () => setPage(current())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return [page, (next) => { window.location.hash = `/${next}` }]
}

/**
 * Страница входа: «/login» в любом виде, как его набирают — «/login/», «/Login», «/вход», «/crm», «/admin».
 * Раньше «/login/» уводил на каталог для пациентов.
 */
export function isLoginPath(path = window.location.pathname): boolean {
  let p = path
  try {
    p = decodeURIComponent(path)
  } catch {
    // кривой адрес — как есть
  }
  return /^\/(login|вход|crm|admin)\/?$/i.test(p)
}

/** «Мои записи» пациента вне Telegram (ADR 0011 бэкенда): tish.kg/my — вход подтверждением в боте, потом экраны пациента. */
export function isMyPath(path = window.location.pathname): boolean {
  return /^\/my\/?$/i.test(path)
}

/**
 * «Мой кабинет» пациента (ADR 0011 бэкенда, дополнение): tish.kg/me — ссылка из бота /me#t=<секрет> в браузере; в Telegram —
 * кнопка Mini App «🌐 Мой кабинет» (/?screen=cabinet).
 */
export function isCabinetPath(path = window.location.pathname): boolean {
  return /^\/me\/?$/i.test(path)
}

/**
 * Секрет из ссылки «Мой кабинет» (#t=…) — забрать и сразу стереть из адреса (history.replaceState): не остаётся ни в
 * истории браузера, ни в закладке, ни в скриншоте адресной строки. Нет секрета — null.
 */
export function takeCabinetToken(): string | null {
  if (!isCabinetPath()) return null
  const match = /^#t=([A-Za-z0-9_-]{20,100})$/.exec(window.location.hash)
  if (!match) return null
  window.history.replaceState(window.history.state, '', window.location.pathname)
  return match[1]!
}

/** Страница «Скачать Tish» (PWA): tish.kg/app, а также /app/, /download, /скачать. */
export function isDownloadPath(path = window.location.pathname): boolean {
  let p = path
  try {
    p = decodeURIComponent(path)
  } catch {
    // кривой адрес — как есть
  }
  return /^\/(app|download|скачать)\/?$/i.test(p)
}

/** Самостоятельная регистрация клиники («Регистрация клиники»): /start — без входа. */
export function isSignupPath(path = window.location.pathname): boolean {
  return /^\/start\/?$/i.test(path)
}

/** «Посмотреть демо»: /demo — вход гостем в демо-клинику, без входа (lib/demo.ts). */
export function isDemoPath(path = window.location.pathname): boolean {
  return /^\/demo\/?$/i.test(path)
}

/** Ссылка из шапки Instagram: tish.kg/ig → /start?from=instagram (на сервере — редирект nginx; это — запасной путь SPA). */
export function isInstagramPath(path = window.location.pathname): boolean {
  return /^\/ig\/?$/i.test(path)
}

/** Ссылка «Подтвердить и открыть Tish» из письма регистрации: /start/confirm?t=… — без входа. */
export function isSignupConfirmPath(path = window.location.pathname): boolean {
  return /^\/start\/confirm\/?$/i.test(path)
}

/** Страница по ссылке-приглашению (врач, сотрудник): /invite#join_… или /invite#staff_… — без входа. */
export function isInvitePath(path = window.location.pathname): boolean {
  return /^\/invite\/?$/i.test(path)
}
