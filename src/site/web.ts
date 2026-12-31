import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'

/**
 * Ответы открытых адресов /web/* (страницы сайта без входа) — из контракта docs/api/openapi.json, как и /api.
 * ClinicPage: phones — номера для звонка (первый — главный), whatsapp — свой номер или null: тогда кнопки
 * WhatsApp нет; settingUp — новая клиника ещё настраивается (V95): записи нет, telegramUrl пуст; bookingUrl —
 * запись на сайте без Telegram (/c/<код>#book), null — самозапись выключена или клиника настраивается.
 */
export type ClinicPage = Schemas['ClinicPageControllerPage']
export type SiteDoctor = Schemas['ClinicPageControllerDoctor']

/** city — город из списка (V121), по нему фильтр «по городам»; null — не указан. */
export type DirectoryClinic = Schemas['DirectoryControllerClinic']

/**
 * Запись на сайте без Telegram (GET /web/booking?code=). available — можно записаться; нет — unavailable:
 * off, setting-up или paused (тогда «позвоните»). telegramUrl — мягкая подсказка «там бот напомнит»,
 * whatsapp — «Удобнее в WhatsApp?».
 */
export type WebBookingInfo = Schemas['WebBookingServiceInfo']

/** Заявка принята: что показать на экране «Заявка отправлена» (whatsapp — готовый текст без имени и телефона). */
export type WebBooked = Schemas['WebBookingServiceBooked']

/** Ссылка «Записаться» из чата WhatsApp клиники: /c/<код>?wa=<секрет>#book (ADR 0012 бэкенда); секрет — 43 символа base64url. */
export function waTokenFromUrl(search = window.location.search): string | null {
  const token = new URLSearchParams(search).get('wa')
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null
}

/** Ответ-ошибка открытого адреса (Problem Details): code — для своих слов, errors — под полями. */
export type SiteProblem = { code?: string; detail?: string; errors?: { field: string; message: string }[] }

/** Контакты платформы: supportPhones — телефоны по порядку, supportWhatsapp — свой номер или null. */
export type Links = Schemas['LinksControllerLinks']


/** /join?ref=…: какая клиника пригласила («Клиника приводит клинику», V231; freeMonths с 2026-11-25 не показываем). */
export type ReferralInvite = Schemas['ClinicReferralsInvite']

/**
 * «Посмотреть демо» (демо-клиника без регистрации, ADR 0005 бэкенда): кнопка — только если демо включено на сервере
 * (GET /web/demo). Пока не ответил или выключено — кнопки нет, а не «демо выключено» после нажатия.
 */
export function useDemoEnabled(): boolean {
  return useDemoState() === true
}

/**
 * То же, но с «ещё не знаем» (null), пока сервер не ответил: на /about место под кнопку держим заранее — иначе она
 * появлялась через полсекунды и сдвигала страницу на 64px (2026-12-18).
 */
export function useDemoState(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    void getJson<Schemas['DemoControllerInfo']>('/web/demo').then(({ data }) => setEnabled(Boolean(data?.enabled)))
  }, [])
  return enabled
}

/** GET открытого адреса: ответ, null — ошибка; status — чтобы отличить 404 от «нет связи». */
export async function getJson<T>(path: string): Promise<{ status: number; data: T | null }> {
  try {
    const response = await fetch(path)
    return { status: response.status, data: response.ok ? (await response.json()) as T : null }
  } catch {
    return { status: 0, data: null }
  }
}

/** POST JSON на открытый адрес: ответ или ошибка (Problem Details); status 0 — нет связи. */
export async function postJson<T>(path: string, body: unknown): Promise<{ status: number; data: T | null; problem: SiteProblem | null }> {
  try {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (response.ok) return { status: response.status, data: response.status === 204 ? null : (await response.json()) as T, problem: null }
    return { status: response.status, data: null, problem: (await response.json().catch(() => ({}))) as SiteProblem }
  } catch {
    return { status: 0, data: null, problem: null }
  }
}

/** Язык страниц сайта: русский, кыргызский и (с 2026-12-04) English — для туристов и экспатов в Бишкеке. */
export type SiteLang = 'ru' | 'ky' | 'en'

const isSiteLang = (v: unknown): v is SiteLang => v === 'ru' || v === 'ky' || v === 'en'

/**
 * Язык при открытии: ?lang= в адресе (ссылка «на английском», hreflang) → выбранный раньше (только «ru»/«ky»/«en» в localStorage —
 * не личные данные) → язык браузера: кыргызский — ky, иначе ru. English по языку браузера сам не включаем: в Бишкеке у многих
 * телефон на английском, а читают по-русски — English только по выбору или по ссылке с ?lang=en.
 */
export function initialSiteLang(search = window.location.search, languages: readonly string[] = navigator.languages ?? [navigator.language],
  path = window.location.pathname): SiteLang {
  // Главная на кыргызском и английском — свои адреса /ky и /en (их находит поисковик, hreflang в index.html)
  const fromPath = homeLangOf(path)
  if (fromPath) return fromPath
  const fromUrl = new URLSearchParams(search).get('lang')
  if (isSiteLang(fromUrl)) return fromUrl
  try {
    const saved = localStorage.getItem('clinic.lang')
    if (isSiteLang(saved)) return saved
  } catch {
    // приватный режим, фрейм с заблокированным хранилищем
  }
  return languages[0]?.toLowerCase().startsWith('ky') ? 'ky' : 'ru'
}

/** Язык по адресу главной: /ky → ky, /en → en (и со слешем в конце); остальные адреса — null. */
export function homeLangOf(path: string): 'ky' | 'en' | null {
  const m = /^\/(ky|en)\/?$/i.exec(path)
  return m?.[1] ? (m[1].toLowerCase() as 'ky' | 'en') : null
}

/** Адрес главной на языке: «/», «/ky», «/en». */
export function homePath(lang: SiteLang): string {
  return lang === 'ru' ? '/' : `/${lang}`
}

/**
 * Язык страницы и его смена (сохраняется в localStorage, как и раньше для ru/ky). Страница с английским — useSiteLang(true);
 * без него (оплата, отзыв, снимок, правовые страницы) English показывается по-русски, а выбор в хранилище не трогаем.
 */
export function useSiteLang(): ['ru' | 'ky', (l: SiteLang) => void]
export function useSiteLang(withEnglish: true): [SiteLang, (l: SiteLang) => void]
export function useSiteLang(withEnglish = false): [SiteLang, (l: SiteLang) => void] {
  const [chosen, setChosen] = useState<SiteLang>(() => initialSiteLang())
  const lang: SiteLang = chosen === 'en' && !withEnglish ? 'ru' : chosen
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return [lang, (next) => {
    setChosen(next)
    try {
      localStorage.setItem('clinic.lang', next)
    } catch {
      // приватный режим
    }
  }]
}

/**
 * Язык страницы по личной ссылке пациента (/s — «Подписать дома», /x — снимок или PDF): сервер отдаёт язык пациента из Tish
 * (бот, Mini App, приглашение), страница говорит на нём. Пока ответа нет (и у устаревшей ссылки) — как остальные страницы
 * сайта: выбор на телефоне или язык браузера. Пациент переключил сам — его выбор в адресе (?lang=ky, фрагмент с секретом
 * цел): переживёт перезагрузку, но не меняет язык других страниц. Язык — не личные данные, но в localStorage его тут не
 * пишем: это выбор на один документ.
 */
export function usePatientLinkLang(patientLang: string | null | undefined): ['ru' | 'ky', (l: 'ru' | 'ky') => void] {
  const [picked, setPicked] = useState<'ru' | 'ky' | null>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('lang')
    return fromUrl === 'ru' || fromUrl === 'ky' ? fromUrl : null
  })
  const [fallback] = useState<'ru' | 'ky'>(() => (initialSiteLang() === 'ky' ? 'ky' : 'ru'))
  const lang = picked ?? (patientLang === 'ky' || patientLang === 'ru' ? patientLang : fallback)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return [lang, (next) => {
    setPicked(next)
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('lang', next)
      window.history.replaceState(window.history.state, '', url)
    } catch {
      // адрес не поменять (фрейм) — язык всё равно сменится до перезагрузки
    }
  }]
}

/** «Айгерим Сапарова Бакытовна» → «Айгерим Сапарова»: в карточке — коротко. */
export function shortName(fullName: string): string {
  return fullName.trim().split(/\s+/).slice(0, 2).join(' ')
}

export function initials(name = ''): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('')
}

/** Код клиники: из адреса /c/<код> (на проде) или ?code= (проверка до переключения nginx). */
export function clinicCode(): string | null {
  return window.location.pathname.match(/^\/c\/([a-z0-9]+)/)?.[1] ?? new URLSearchParams(window.location.search).get('code')
}

/** Браузер внутри Instagram, Facebook, TikTok и т. п.: ссылка t.me там часто не открывает Telegram. */
export const inAppBrowser = () => /Instagram|FBAN|FBAV|Line\/|TikTok|musical_ly/i.test(navigator.userAgent)

/**
 * Запасная ссылка в приложение Telegram для https://t.me/<бот>?start=<…>: tg://resolve с тем же
 * start — встроенный браузер Instagram открывает её сразу в Telegram. Не t.me — null.
 */
export function tgLink(url?: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const domain = u.pathname.split('/').filter(Boolean)[0]
    if (u.hostname !== 't.me' || !domain || !/^\w+$/.test(domain)) return null
    const start = u.searchParams.get('start')
    return `tg://resolve?domain=${domain}${start ? `&start=${encodeURIComponent(start)}` : ''}`
  } catch {
    return null
  }
}

/** Промокод рекламы из адреса (?promo=ZUBY10) — только латиница и цифры: их пропускает start бота. */
export function promoCode(): string | null {
  const code = new URLSearchParams(window.location.search).get('promo') ?? ''
  return /^[A-Za-z0-9]{3,20}$/.test(code) ? code.toUpperCase() : null
}

/**
 * Ссылка на бота с промокодом: t.me/<бот>?start=c_<клиника> → c_<клиника>-<ПРОМОКОД> (бот запомнит
 * код и подставит его в форму записи). Нет кода или ссылка не клиники — как была.
 */
export function withPromo(url: string | null | undefined, promo: string | null): string | null {
  if (!url) return null
  if (!promo) return url
  try {
    const u = new URL(url)
    const start = u.searchParams.get('start')
    // Ссылка клиники c_<код> и личная ссылка врача d_<код>_<id> — метка канала через «_» в конце
    if (!start?.startsWith('c_') && !start?.startsWith('d_')) return url
    u.searchParams.set('start', `${start}-${promo}`)
    return u.toString()
  } catch {
    return url
  }
}

/**
 * Метка канала из адреса (/c/<код>?from=instagram, V232): откуда пришли — Instagram, 2ГИС, QR… Только латиница и
 * цифры (их пропускает start бота); какие метки бывают, решает сервер — незнакомую он просто не учтёт.
 */
export function channelSlug(): string | null {
  const slug = (new URLSearchParams(window.location.search).get('from') ?? '').toLowerCase()
  const known = /^[a-z0-9]{1,16}$/.test(slug)
  // Внутри сайта клиники (страница врача, услуги, «ближайшее время») метки в адресе уже нет — помним её до закрытия вкладки,
  // иначе пришедший из Instagram или с tish.kg записывался бы просто «с сайта»
  const key = `tish.from.${clinicCode() ?? ''}`
  try {
    if (known) sessionStorage.setItem(key, slug)
    else return sessionStorage.getItem(key)
  } catch {
    // приватный режим — метка живёт только в адресе
  }
  return known ? slug : null
}

/** Метка «пришли с tish.kg» (BookingChannel.TISH бэкенда): главная, каталог, цены, статьи. */
const TISH = 'tish'

/**
 * Ссылка каталога на страницу клиники или в её бота — с меткой: клиника увидит в заявке «с tish.kg» (владелец, 2026-12-31:
 * «откуда пришёл — добавить от tish.kg»). Свой сайт клиники и другие адреса — как есть.
 */
export function fromTish<T extends string | null | undefined>(url: T): T {
  if (!url) return url
  if (url.startsWith('https://t.me/')) return withChannel(url, TISH) as T
  const [, path, query = '', hash = ''] = /^((?:https?:\/\/[^/?#]+)?\/c\/[^?#]+)(\?[^#]*)?(#.*)?$/.exec(url) ?? []
  if (!path || /[?&]from=/.test(query)) return url
  return `${path}${query ? `${query}&` : '?'}from=${TISH}${hash}` as T
}

/** Каталог клиник Tish: все ссылки записи — уже с меткой «с tish.kg». null — не загрузился. */
export async function loadClinics(): Promise<DirectoryClinic[] | null> {
  const { data } = await getJson<DirectoryClinic[]>('/web/clinics')
  if (!Array.isArray(data)) return null
  return data.map((c) => ({
    ...c, pageUrl: fromTish(c.pageUrl), bookingUrl: fromTish(c.bookingUrl), telegramUrl: fromTish(c.telegramUrl),
    doctors: c.doctors.map((d) => ({ ...d, pageUrl: fromTish(d.pageUrl) })),
  }))
}

/** «Свободно сегодня» по всем клиникам города (GET /web/free-today): ссылки — с меткой «с tish.kg», как в каталоге. */
export async function loadFreeToday(city: string): Promise<Schemas['FreeTodayWindow'][]> {
  const { data } = await getJson<Schemas['FreeTodayWindow'][]>(city ? `/web/free-today?city=${encodeURIComponent(city)}` : '/web/free-today')
  return Array.isArray(data) ? data.map((w) => ({ ...w, pageUrl: fromTish(w.pageUrl), bookingUrl: fromTish(w.bookingUrl) })) : []
}

/**
 * Код личной ссылки пациента «Приведи друга» (/c/<код>?ref=K7M4PQ2X, V260 бэкенда): кто пригласил, сайт не знает и не
 * показывает — сервер по коду запишет «пригласил» в карточку нового пациента. Не код — null.
 */
export function referralCode(): string | null {
  const ref = (new URLSearchParams(window.location.search).get('ref') ?? '').toUpperCase()
  return /^[2-9A-HJ-NP-Z]{6,16}$/.test(ref) ? ref : null
}

/**
 * Ссылка на бота с меткой канала: start=c_<клиника>[-ПРОМОКОД] → …_<метка> (бот запомнит канал до записи). Нет
 * метки или ссылка не клиники — как была.
 */
export function withChannel(url: string | null | undefined, slug: string | null): string | null {
  if (!url) return null
  if (!slug) return url
  try {
    const u = new URL(url)
    const start = u.searchParams.get('start')
    // Ссылка клиники c_<код> и личная ссылка врача d_<код>_<id> — метка канала через «_» в конце
    if (!start?.startsWith('c_') && !start?.startsWith('d_')) return url
    u.searchParams.set('start', `${start}_${slug}`)
    return u.toString()
  } catch {
    return url
  }
}

/** Главная страница сайта — ссылка из Instagram (/go): с неё приходят на остальные страницы. */
export const SITE_HOME = '/go'

/**
 * Пришли сюда с нашей же страницы (/go → /join): тогда «Назад» — шаг назад в истории, со своей
 * прокруткой. Открыли по ссылке снаружи (Instagram, WhatsApp) — истории нет, «Назад» ведёт на /go.
 */
export function cameFromSite(): boolean {
  try {
    return window.history.length > 1 && new URL(document.referrer).origin === window.location.origin
  } catch {
    return false
  }
}

/** POST или DELETE без тела с заголовком сайта (вход лаборатории): ответ, null — ошибка; 204 — тоже null. */
export async function sendSite<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; data: T | null; problem: SiteProblem | null }> {
  try {
    // Файл уходит формой: границу частей в Content-Type браузер ставит сам
    const response = await fetch(path, body === undefined || body instanceof FormData ? { method, headers: { 'X-Dental-Web': '1' }, body }
      : { method, headers: { 'Content-Type': 'application/json', 'X-Dental-Web': '1' }, body: JSON.stringify(body) })
    if (response.ok) return { status: response.status, data: response.status === 204 ? null : (await response.json()) as T, problem: null }
    return { status: response.status, data: null, problem: (await response.json().catch(() => ({}))) as SiteProblem }
  } catch {
    return { status: 0, data: null, problem: null }
  }
}

/**
 * PATCH JSON на открытый адрес с заголовком сайта X-Dental-Web (защита от CSRF: чужая страница его не поставит без CORS) —
 * отметки поставщика по ссылке (/web/o/…). Ответ или ошибка (Problem Details); status 0 — нет связи.
 */
export async function patchJson<T>(path: string, body: unknown): Promise<{ status: number; data: T | null; problem: SiteProblem | null }> {
  try {
    const response = await fetch(path, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Dental-Web': '1' }, body: JSON.stringify(body),
    })
    if (response.ok) return { status: response.status, data: response.status === 204 ? null : (await response.json()) as T, problem: null }
    return { status: response.status, data: null, problem: (await response.json().catch(() => ({}))) as SiteProblem }
  } catch {
    return { status: 0, data: null, problem: null }
  }
}
