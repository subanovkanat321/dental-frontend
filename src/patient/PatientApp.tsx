import { DateInput } from '../layout/DateInput'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput } from '../clinic/phone'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { api, ApiError, botUsername, isUpdatingError, logout, type Schemas, unwrap, upload, WEB_CONFIG_KEY, webConfig } from '../api/client'
import { usePatientPlatformInfo } from '../api/platform'
import { download } from '../lib/download'
import { ask } from '../lib/confirm'
import { Festive } from '../lib/Festive'
import { LOGO_TOOTH } from '../lib/logo'
import { dateOf, formatPhone, slotInstant, todayIn } from '../lib/time'
import { OfflineNotice } from '../layout/OfflineNotice'
import { updateAtSafeMoment } from '../pwa/version'
import { haptic, openLink, telegram } from '../lib/telegram'
import { useBlobUrl } from '../lib/useBlobUrl'
import { launchSearch } from '../lib/deepLink'
import { setThemeChoice, themeChoice } from '../lib/theme'
import { ContactLinks } from '../lib/ContactLinks'
import { DeleteMyData } from './DeleteMyData'
import { BackButton, MainButton } from '../lib/MainButton'
import { bookingDays, initials, normalizeLang, serviceEmoji, translator, whenAt, type Lang, type T } from './i18n'
import { DayStrip, SlotGrid } from './SlotPicker'
import { FriendCard } from '../refer/FriendCard'
import { BookingPlate, BookingWizard, type AskArgs, type Chosen, type ContactsArgs } from './Wizard'
import { CommentField, TimeWishFields } from './TimeAsk'
import { wishText, type TimeWish } from './timeWish'
import { PlanView } from './PlanView'
import { ClinicAbout } from './ClinicAbout'
import { SmileScreen } from './SmileScreen'
import { BonusesScreen } from './BonusCard'
import { TeethScreen } from './care/TeethScreen'
import { BrushScreen } from './care/BrushScreen'
import { BrushReminder } from './care/BrushReminder'
import { ForYou } from './care/ForYou'
import type { TopicSlug } from '../learn/catalog'

const LessonDialog = lazy(() => import('../learn/LessonDialog'))
import { FindScreen, type FindPreset } from './FindScreen'
import { OpinionScreen } from './OpinionScreen'
import { PatientPushCard } from './PatientPushCard'
import { disablePush } from './patientPush'
import { FamilyVisits } from './FamilyVisits'
import { DoctorsScreen, HomeScreen } from './HomeScreen'
import { BookingLinks } from './BookingLinks'
import { TicketScreen } from './TicketScreen'
import { NextBraces } from './NextBraces'
import { minutesOf, stripLength } from './slots'
import './patient.css'
import '../ui-v3-tokens.css'
import './patientV3.css'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']
type Relation = NonNullable<Schemas['RelativesRelative']['relation']>

type Screen =
  /** Главная (2026-12-02): ближайший приём и быстрые действия — первый экран, когда есть запись */
  | { name: 'home' }
  /** «Врачи клиники» с главной */
  | { name: 'doctors' }
  /** «О клинике» с главной: адрес, связаться, план, новости */
  | { name: 'clinic' }
  /** «🔎 Найти врача» (этап 2а, п. 6): свободно сегодня, поиск по услуге и цене, фильтры — ?screen=find из бота */
  | { name: 'find'; back: Screen | null }
  /**
   * Пошаговая запись (Wizard); doctorId — «Записаться снова» к этому врачу; preset — окно «Свободно сегодня» из поиска
   * (услуга, врач и время уже выбраны); back — куда «Назад» с первого шага
   */
  | { name: 'book'; doctorId?: number; serviceId?: number; preset?: FindPreset; forName?: string; back?: Screen
    /** личная ссылка врача (бот, start=d_<код>_<id> → ?doctor=<id>&only=1): запись только к doctorId — без шага «Врач» */
    only?: boolean }
  /** Без id: одна запись — она, несколько — список «Мои записи» */
  | { name: 'booking'; id?: number }
  /** «Талон на приём» сразу после записи (2026-12-21): лента как чек и «Скачать талон» */
  | { name: 'ticket'; id: number }
  | { name: 'reschedule'; id: number }
  | { name: 'news'; back: Screen }
  | { name: 'privacy'; back: Screen }
  /** План лечения с ценами от врача (V140): кнопка бота «📋 Открыть план» — ?screen=plan */
  | { name: 'plan'; back: Screen; id?: number }
  /** «Моя улыбка» (бэклог 2026-11-30, п. 7): визиты во всех клиниках, профосмотр семьи — ?screen=smile из бота */
  | { name: 'smile'; back: Screen | null }
  /** «💬 Второе мнение / сравнить цены» (п. 8): запросы и предложения клиник — ?screen=opinion из бота */
  | { name: 'opinion'; back: Screen | null }
  /** «🦷 Мои зубы» (2026-12-02): зубная формула по визитам и плану, история зуба — из «Моей улыбки» и «Для вас» */
  | { name: 'teeth'; back: Screen | null }
  /** «🪥 Чистка зубов» (2026-12-02): таймер на 2 минуты, серия дней и вечернее напоминание по согласию — ?screen=brush из бота */
  | { name: 'brush'; back: Screen | null }
  /** «👤 Профиль» (бэклог 2026-12-14, п. 2): имя, телефон, язык, семья, выход — кнопкой в шапке */
  | { name: 'profile'; back: Screen }
  /** «🎁 Карта бонусов» (V307): остаток, история, QR для кассы — из «Моей улыбки» и кнопкой бота «🎁 Мои бонусы» (?screen=bonuses) */
  | { name: 'bonuses'; back: Screen | null; cardId?: number }

/** go и reload — с подтверждением что вышло («Запись отменена»): без него экран просто сменился, и непонятно, получилось ли. */
type Ctx = { me: Me; t: T; lang: Lang; cabinet?: () => void; go: (s: Screen, notice?: string) => void; reload: (notice?: string) => void; screen: Screen }


/** «Мои записи»: свои и родственников, ближайшие первыми (старый сервер присылал только booking). */
function bookingsOf(me: Me): Booking[] {
  return me.bookings?.length ? me.bookings : me.booking ? [me.booking] : []
}

/** Записаться (ещё раз): пошаговая запись с первого шага. */
function bookStart(): Screen {
  return { name: 'book' }
}

/**
 * С какого экрана начать: клиник несколько и не выбрана (пришёл в бот без ссылки клиники) или кнопка бота «🔎 Найти
 * стоматолога» (?screen=find) — поиск стоматолога; есть записи — «Ваша
 * запись» или «Мои записи» (кнопка бота «Перенести» — ?screen=reschedule, ближайшая); «Записаться
 * снова» — ?doctor=ID; иначе — запись.
 */
function firstScreen(me: Me): Screen {
  const params = new URLSearchParams(launchSearch())
  if (params.get('screen') === 'opinion') return { name: 'opinion', back: { name: 'find', back: null } }
  if (me.clinicChoices?.length || params.get('screen') === 'find') return { name: 'find', back: null }
  const again = (me.doctors ?? []).find((d) => d.id === Number(params.get('doctor')))
  const nearest = bookingsOf(me)[0]
  const home: Screen = nearest ? { name: 'home' } : again ? { name: 'book', doctorId: again.id } : bookStart()
  // Личная ссылка врача (?doctor=<id>&only=1): сразу запись только к нему, даже если есть другая запись; «Назад» — главная
  if (again && params.get('only') === '1') return { name: 'book', doctorId: again.id, only: true, back: nearest ? { name: 'home' } : undefined }
  if (params.get('screen') === 'plan') return { name: 'plan', back: home }
  if (params.get('screen') === 'smile') return { name: 'smile', back: home }
  if (params.get('screen') === 'brush') return { name: 'brush', back: home }
  if (params.get('screen') === 'teeth') return { name: 'teeth', back: home }
  if (params.get('screen') === 'bonuses') return { name: 'bonuses', back: home }
  // «📅 Записаться на 1-й этап» под планом — сразу запись, даже если уже есть другая
  if (params.get('screen') === 'book') return bookStart()
  if (nearest && params.get('screen') === 'reschedule') return { name: 'reschedule', id: nearest.id }
  if (nearest) return { name: 'home' }
  if (again) return { name: 'book', doctorId: again.id }
  return bookStart()
}

/** Запись поменялась (перенос, предоплата, лист ожидания) — та же правка в booking и в bookings. */
function patchBooking(me: Me, id: number, patch: (b: Booking) => Booking): Me {
  const own = (b?: Booking) => (b && b.id === id ? patch(b) : b)
  return { ...me, booking: own(me.booking), bookings: me.bookings?.map((b) => own(b)!) }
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
  'no-booking': ['errNoBooking', false],
  'already-waiting': ['errAlreadyWaiting', false],
  'deposit-closed': ['errDepositClosed', false],
  'time-taken': ['taken', false],
  'opinion-limit': ['errOpinionLimit', false],
}

/** «Позвоните в клинику: …» — только с номером; номера нет — «Свяжитесь с клиникой». */
function callText(t: T, phone?: string | null): string {
  return phone ? t('callClinic', { phone }) : t('contactClinic')
}

/**
 * Ошибка для пациента: известный код — своими словами на его языке (сервер пишет по-русски, а в
 * «позвоните в клинику: » номер бывает пустым); нет записи (404) — что её уже нет; нет связи — на
 * его языке; остальное — текст сервера.
 */
function errorText(t: T, e: unknown, phone?: string | null): string {
  if (!(e instanceof ApiError) || e.status === 0) return t('noConnection')
  if (isUpdatingError(e)) return t('updating')
  const known = e.code ? ERRORS[e.code] : undefined
  if (known) return known[1] ? `${t(known[0])} ${callText(t, phone)}` : t(known[0])
  if (e.status === 404) return t('errBookingGone')
  return e.message
}

/** Сколько дней в ленте: столько, на сколько вперёд сервер даёт записаться. */
const daysOf = (me: Me) => stripLength(me.daysAhead)

/**
 * Самозапись пациента в Telegram (этап 3 ADR 0002): всё, что видит не-сотрудник. Язык — русский
 * или кыргызский: выбор уходит на сервер, на нём пишет и бот. Перенесено из static/js/patient.js.
 */
export default function PatientApp({ me, onCabinet }: { me: Me; onCabinet?: () => void }) {
  const client = useQueryClient()
  const [lang, setLangState] = useState<Lang>(() => normalizeLang(me.lang || telegram()?.initDataUnsafe?.user?.language_code))
  const [screen, setScreen] = useState<Screen | null>(null)
  const [notice, setNotice] = useState('')
  const t = useMemo(() => translator(lang), [lang])
  const saved = useRef(false)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  // Язык ещё не сохранён (первый вход) — сохраняем язык Telegram, чтобы бот писал так же
  useEffect(() => {
    if (me.lang || saved.current) return
    saved.current = true
    void api.PUT('/api/patient/language', { body: { lang } }).catch(() => {})
  }, [me.lang, lang])

  const setLang = (next: Lang) => {
    if (next === lang) return
    setLangState(next)
    // Не сохранилось — экран уже на новом языке, бот напишет на старом; при следующем входе повторим
    void api.PUT('/api/patient/language', { body: { lang: next } }).catch(() => {})
  }

  if (!me.bookingEnabled) {
    return (
      <div className="patient center">
        <PatientTop me={me} t={t} lang={lang} onLang={setLang} />
        <p>{t('serviceBot')}</p>
        {me.clinicContact && <p>{t('bookBy', { phone: me.clinicContact })}</p>}
      </div>
    )
  }
  // Новая клиника ещё настраивается (пришёл по прямой ссылке): записи пока нет
  const bookings = bookingsOf(me)
  if (me.clinic?.settingUp && !bookings.length) {
    return (
      <div className="patient center">
        <PatientTop me={me} t={t} lang={lang} onLang={setLang} />
        <p role="status">{t('settingUp')}</p>
        {me.clinicContact && <p>{t('callClinic', { phone: me.clinicContact })}</p>}
      </div>
    )
  }
  const current = screen ?? firstScreen(me)
  const ctx: Ctx = {
    me, t, lang, screen: current, cabinet: onCabinet,
    go: (s, done = '') => {
      setScreen(s)
      setNotice(done)
      window.scrollTo(0, 0)
      // Другой экран — безопасный момент для тихого обновления (после отрисовки: проверит, что ничего не вводят)
      setTimeout(updateAtSafeMoment, 0)
    },
    // Запись или клиника поменялись — свежий me, и экран заново по нему
    reload: (done = '') => {
      setScreen(null)
      setNotice(done)
      window.scrollTo(0, 0)
      void client.invalidateQueries({ queryKey: ['me'] })
      // Записи в других клиниках и «Моя улыбка» берут данные оттуда же — без этого до 30 с видны старые
      void client.invalidateQueries({ queryKey: ['patient-smile'] })
    },
  }
  // Какая запись открыта: id с экрана, а без него — единственная
  const opened = current.name === 'booking' || current.name === 'reschedule' || current.name === 'ticket'
    ? current.id == null ? (bookings.length === 1 ? bookings[0] : undefined) : bookings.find((b) => b.id === current.id)
    : undefined

  return (
    <div className="patient with-tabs">
      {/* Новогоднее оформление с 1.12 по 10.01 (lib/Festive); клиника может выключить в «О клинике» */}
      <Festive clinicOff={me.clinic?.festiveOff} />
      {current.name !== 'privacy' && <PatientTop me={me} t={t} lang={lang} onLang={setLang}
        onProfile={current.name === 'profile' ? undefined : () => ctx.go({ name: 'profile', back: current })} />}
      <OfflineNotice text={t('offline')} updatingText={t('updatingNotice')} />
      {notice && <p className="notice tone-ok" role="status">{notice}</p>}
      {me.elsewhere?.booking?.startAt && current.name !== 'privacy' && current.name !== 'find' && <Elsewhere ctx={ctx} />}
      {current.name === 'home' && <HomeView ctx={ctx} bookings={bookings} />}
      {current.name === 'doctors' && <DoctorsScreen t={t} lang={lang} me={me} top={<ClinicSwitch ctx={ctx} />} onBack={() => ctx.go({ name: 'home' })}
        onBook={(doctorId) => ctx.go({ name: 'book', doctorId, back: { name: 'doctors' } })} />}
      {current.name === 'clinic' && <ClinicScreen ctx={ctx} />}
      {current.name === 'find' && <FindView ctx={ctx} back={current.back} />}
      {current.name === 'book' && <BookScreen key={JSON.stringify(current.preset ?? null)} ctx={ctx} initialDoctor={current.doctorId} initialService={current.serviceId} preset={current.preset} forName={current.forName} back={current.back}
        only={current.only} />}
      {current.name === 'booking' && (opened ? <BookingScreen key={opened.id} ctx={ctx} b={opened} />
        : bookings.length > 0 ? <MyBookingsScreen ctx={ctx} bookings={bookings} /> : <NoBookingsScreen ctx={ctx} />)}
      {current.name === 'ticket' && opened && <TicketScreen t={t} lang={lang} b={opened} clinic={me.clinic}
        doctorName={(me.doctors ?? []).find((d) => d.id === opened.doctorId)?.fullName ?? opened.doctorName} onDone={() => ctx.go({ name: 'booking', id: opened.id })} />}
      {current.name === 'reschedule' && opened && <RescheduleScreen ctx={ctx} b={opened} />}
      {current.name === 'news' && <NewsScreen ctx={ctx} back={current.back} />}
      {current.name === 'privacy' && <PrivacyScreen ctx={ctx} back={current.back} />}
      {current.name === 'profile' && <ProfileScreen ctx={ctx} back={current.back} onLang={setLang} />}
      {current.name === 'plan' && <PlanScreen ctx={ctx} back={current.back} id={current.id} />}
      {current.name === 'smile' && <SmileView ctx={ctx} back={current.back} />}
      {current.name === 'opinion' && <OpinionView ctx={ctx} back={current.back} />}
      {current.name === 'brush' && <BrushScreen t={t} lang={lang} back={current.back ? () => ctx.go(current.back!) : null}
        reminder={<BrushReminder t={t} errorText={(e) => errorText(t, e, me.clinicContact)} />} />}
      {current.name === 'bonuses' && <BonusesScreen key={current.cardId ?? 'all'} lang={lang} cardId={current.cardId}
        back={current.back ? () => ctx.go(current.back!) : null} />}
      {current.name === 'teeth' && <TeethScreen t={t} lang={lang} back={current.back ? () => ctx.go(current.back!) : null}
        onPlan={(id) => ctx.go({ name: 'plan', back: current, id })} onBook={() => ctx.go({ name: 'book', back: current })} />}
      {current.name !== 'privacy' && <TabBar ctx={ctx} />}
    </div>
  )
}

type Tab = 'home' | 'find' | 'bookings' | 'cabinet'

/**
 * Какая вкладка подсвечена: главная (и её «Врачи», «Клиника»), поиск, «Моя улыбка» или записи (запись, перенос).
 * Новая запись (мастер) — не «Мои записи» (путало, где ты; бэклог 2026-12-14, п. 4): вкладка того экрана, откуда
 * пришли, а без него (первый экран нового пациента, «Записаться» с главной) — «Главная». Новости и политика — тоже
 * по экрану, откуда открыли. План лечения — «Кабинет» (рядом «Мои зубы»), откуда бы его ни открыли (2026-12-20).
 */
function tabOf(s: Screen): Tab {
  if (s.name === 'home' || s.name === 'doctors' || s.name === 'clinic') return 'home'
  if (s.name === 'plan') return 'cabinet'
  if (s.name === 'book' || s.name === 'news' || s.name === 'privacy' || s.name === 'profile') return s.back ? tabOf(s.back) : 'home'
  return s.name === 'find' || s.name === 'opinion' ? 'find' : s.name === 'smile' || s.name === 'teeth' || s.name === 'brush' || s.name === 'bonuses' ? 'cabinet' : 'bookings'
}

/**
 * Нижние вкладки Mini App, как в приложениях Telegram: «🏠 Главная», «🔎 Найти врача», «📅 Мои записи», «🌐 Кабинет». Высота 60px
 * и отступ безопасной зоны iPhone; открытая — цветом и полоской. Пока внизу своя главная кнопка («Записаться»,
 * «Перенести») — вкладки прячутся (patient.css, :has): две полосы внизу путают. «Назад» Telegram — у каждого экрана свой.
 */
function TabBar({ ctx }: { ctx: Ctx }) {
  const { t } = ctx
  const active = tabOf(ctx.screen)
  const go = (tab: Tab) => {
    if (tab === 'home') ctx.go({ name: 'home' })
    else if (tab === 'find') ctx.go({ name: 'find', back: null })
    else if (tab === 'cabinet') { if (ctx.cabinet) ctx.cabinet(); else ctx.go({ name: 'smile', back: null }) }
    // Записей нет — «Записей пока нет» с «Записаться» (клиника выбрана) или «Найти врача», а не сразу мастер записи
    else ctx.go({ name: 'booking' })
  }
  const tabs: [Tab, string, string][] = [['home', '🏠', t('tabHome')], ['find', '🔎', t('tabFind')], ['bookings', '📅', t('tabBookings')], ['cabinet', '🌐', t('tabCabinet')]]
  return (
    <nav className="tab-bar" aria-label={t('tabs')}>
      {tabs.map(([tab, icon, label]) => (
        <button key={tab} type="button" className="tab" aria-current={tab === active ? 'page' : undefined} onClick={() => go(tab)}>
          <span className="tab-icon" aria-hidden="true">{icon}</span>
          <span className="tab-label">{label}</span>
        </button>
      ))}
    </nav>
  )
}

/** Из «Семьи»: открыть запись человека или записать его (вернуться — туда, откуда нажали). */
function familyActions(ctx: Ctx) {
  return {
    onOpen: (id: number) => ctx.go({ name: 'booking', id }),
    onBook: (forName: string | null) => ctx.go({ name: 'book', forName: forName ?? undefined, back: ctx.screen }),
  }
}

/** Главная: экран — в HomeScreen, здесь — переходы. */
function HomeView({ ctx, bookings }: { ctx: Ctx; bookings: Booking[] }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  return (
    <HomeScreen t={t} lang={lang} me={me} bookings={bookings} top={<><ClinicSwitch ctx={ctx} /><TimeRequestCard ctx={ctx} /><PatientPushCard t={t} patientLogin={me.patientLogin} />
        <NextBraces t={t} lang={lang} me={me} bookings={bookings}
          onBook={({ preset, forName }) => ctx.go({ name: 'book', preset, forName, back: { name: 'home' } })} /></>}
      family={((me.relatives ?? []).length > 0 || (me.wards ?? []).length > 0) && (
        <section className="booking-card home-family" aria-label={t('profileFamily')}>
          <h2>{t('profileFamily')}</h2>
          <FamilyVisits t={t} lang={lang} me={me} bookings={bookings} {...familyActions(ctx)} />
        </section>
      )}
      bottom={<ForYouView ctx={ctx} />} actions={{
      open: (id) => ctx.go({ name: 'booking', id }),
      move: (id) => ctx.go({ name: 'reschedule', id }),
      ticket: (id) => ctx.go({ name: 'ticket', id }),
      all: () => ctx.go({ name: 'booking' }),
      book: () => ctx.go({ name: 'book', back: { name: 'home' } }),
      brush: () => ctx.go({ name: 'brush', back: { name: 'home' } }),
      doctors: () => ctx.go({ name: 'doctors' }),
      clinic: () => ctx.go({ name: 'clinic' }),
      cancelled: (id) => {
        client.setQueryData<Me>(['me'], (old) => {
          if (!old) return old
          const rest = bookingsOf(old).filter((x) => x.id !== id)
          return { ...old, booking: rest[0], bookings: rest, waiting: rest[0]?.waiting ?? false }
        })
        ctx.reload(t('cancelled'))
      },
      errorText: (e) => errorText(t, e, me.clinicContact),
    }} />
  )
}

/** «Для вас» на главной: экран — в care/ForYou, здесь — переходы (запись в другой клинике — сначала выбрать её). */
function ForYouView({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const next = useBookNext(ctx)
  const checkup = useMutation<void, ApiError, Schemas['MySmileCheckup']>({
    mutationFn: async (c) => {
      if (!c.current) {
        await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId: c.clinicId } }))
        await client.invalidateQueries({ queryKey: ['me'] })
      }
      ctx.go({ name: 'book', back: ctx.screen })
    },
    onError: () => haptic('error'),
  })
  const error = next.error ?? checkup.error
  // Урок открываем внутри приложения: ссылка через openLink на iPhone в Mini App бывала «глухой»
  const [lesson, setLesson] = useState<TopicSlug | null>(null)
  return (
    <>
      <ForYou t={t} lang={lang} actions={{
        teeth: () => ctx.go({ name: 'teeth', back: ctx.screen }),
        openPlan: (id) => ctx.go({ name: 'plan', back: ctx.screen, id }),
        bookNext: (plan) => next.mutate(plan),
        bookCheckup: (c) => checkup.mutate(c),
        learn: (slug) => setLesson(slug as TopicSlug),
      }} />
      {lesson && <Suspense fallback={null}><LessonDialog topic={lesson} lang={lang} onClose={() => setLesson(null)} /></Suspense>}
      {error && <p className="error" role="alert">{errorText(t, error, me.clinicContact)}</p>}
    </>
  )
}

/** «О клинике» с главной: адрес и 2ГИС, позвонить и WhatsApp, план лечения, новости, «Приведи друга». */
function ClinicScreen({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const c = me.clinic
  return (
    <section className="screen">
      <BackButton onBack={() => ctx.go({ name: 'home' })} />
      <h1>{t('clinicTitle')}</h1>
      <ClinicSwitch ctx={ctx} />
      {(c?.brandName || c?.name) && <p className="big clinic-name">🏥 {c.brandName || c.name}</p>}
      <ClinicCard ctx={ctx} />
      <ClinicContacts ctx={ctx} />
      <ClinicAbout code={c?.code} lang={lang} t={t} onDoctor={(doctorId) => ctx.go({ name: 'book', doctorId, back: { name: 'clinic' } })}
        onBook={() => ctx.go({ name: 'book', back: { name: 'clinic' } })} />
      <Footer ctx={ctx} />
    </section>
  )
}

/**
 * Вкладка «Мои записи», а записей нет: клиника выбрана — «Записаться» в ней, не выбрана — в поиск. Ниже — «Прошедшие
 * визиты» («Моя улыбка»): история там, а ищут её здесь.
 */
function NoBookingsScreen({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const here: Screen = { name: 'booking' }
  const action = me.clinicChoices?.length
    ? <button type="button" className="btn primary" onClick={() => ctx.go({ name: 'find', back: null })}><span aria-hidden="true">🔎 </span>{t('findTitle')}</button>
    : <button type="button" className="btn primary" onClick={() => ctx.go({ name: 'book', back: here })}><span aria-hidden="true">📅 </span>{t('qBook')}</button>
  return (
    <section className="screen">
      <BackButton onBack={null} />
      <h1>{t('myBookings')}</h1>
      <TimeRequestCard ctx={ctx} />
      <EmptyState title={t('noBookings')} action={action}>{me.clinicChoices?.length ? t('noBookingsHint') : t('homeNoneHint')}</EmptyState>
      <OtherClinicBookings ctx={ctx} />
      <PastVisitsLink ctx={ctx} />
    </section>
  )
}

/** «🕘 Прошедшие визиты ›» под списком записей (бэклог 2026-12-14, п. 6): история — в «Моей улыбке», с «Назад» сюда. */
function PastVisitsLink({ ctx }: { ctx: Ctx }) {
  return (
    <button type="button" className="past-visits" onClick={() => ctx.go({ name: 'smile', back: ctx.screen })}>
      <span aria-hidden="true">🕘</span>
      <span className="past-visits-text"><strong>{ctx.t('pastVisits')}</strong><span className="hint">{ctx.t('pastVisitsHint')}</span></span>
      <span className="chevron" aria-hidden="true">›</span>
    </button>
  )
}

/**
 * Запись в другой клинике (в этой записи нет): напомнить о ней и одной кнопкой вернуться в ту
 * клинику — иначе пациент думает, что запись пропала, и записывается заново.
 */
function Elsewhere({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const e = me.elsewhere!
  const open = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patient/clinic', { body: { clinicId: e.clinicId } })),
    onSuccess: () => {
      haptic('success')
      ctx.reload()
    },
  })
  return (
    <div className="deposit-card elsewhere" role="status">
      <span>📅 {t('elsewhere', { clinic: e.clinicName ?? '', when: whenAt(lang, e.booking!.startAt!) })}</span>
      <button type="button" className="btn" disabled={open.isPending} onClick={() => open.mutate()}>{t('elsewhereOpen')}</button>
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </div>
  )
}

/**
 * Шапка на каждом экране: язык и — если вошёл на сайте или в приложении (ADR 0011 бэкенда, me.patientLogin) —
 * «Выйти» с подтверждением. В Telegram Mini App вход — сам Telegram, выходить некуда: кнопки нет.
 * После выхода — /my: там экран входа пациента и ссылка «Вход для клиник» (сотрудник вернётся в CRM).
 */
function PatientTop({ me, t, lang, onLang, onProfile }: {
  me: Me; t: T; lang: Lang; onLang: (l: Lang) => void
  /** «👤 Профиль» (бэклог 2026-12-14, п. 2); нет — уже на нём */
  onProfile?: () => void
}) {
  return (
    <div className="patient-top">
      <LangSwitch lang={lang} onChange={onLang} />
      {onProfile && (
        <button type="button" className="patient-profile" onClick={onProfile} aria-label={t('profileTitle')}>
          <span aria-hidden="true">👤</span><span className="patient-profile-label">{t('profileTitle')}</span>
        </button>
      )}
      {me.patientLogin && <button type="button" className="patient-logout" onClick={() => leave(t)}>{t('logout')}</button>}
    </div>
  )
}

/** «Выйти» на этом устройстве — с подтверждением. Сначала гасим уведомления устройства: следующий человек на нём не получит чужих. */
function leave(t: T) {
  void ask(t('logoutAsk'), { ok: t('logout'), cancel: t('stay'), danger: true })
    .then((ok) => {
      if (ok) void disablePush().catch(() => null).then(() => logout()).finally(() => window.location.assign('/my'))
    })
}

/**
 * «👤 Профиль» (бэклог 2026-12-14, п. 2): своё в одном месте — имя и телефон, язык, семья (кого записывали), «Выйти» и
 * «Выйти на всех устройствах» (вход на сайте или в приложении: в Telegram выход — сам Telegram). Имя и телефон здесь не
 * меняются: телефон подтверждает Telegram, а карточку ведёт клиника — подсказка, как попросить её. «Удалить мои данные» —
 * после шага 8 (согласие, закон о ПДн): решение владельца.
 */
function ProfileScreen({ ctx, back, onLang }: { ctx: Ctx; back: Screen; onLang: (l: Lang) => void }) {
  const { me, t, lang } = ctx
  const relatives = me.relatives ?? []
  const wards = me.wards ?? []
  const everywhere = useMutation<unknown, ApiError>({
    mutationFn: async () => {
      await unwrap(api.POST('/api/patient/logout-all'))
      await disablePush().catch(() => null)
    },
    onSuccess: () => window.location.assign('/my'),
    onError: () => haptic('error'),
  })
  const leaveAll = () => void ask(t('logoutAllAsk'), { ok: t('logoutAll'), cancel: t('stay'), danger: true })
    .then((ok) => { if (ok) everywhere.mutate() })
  return (
    <section className="screen profile">
      <BackButton onBack={() => ctx.go(back)} />
      <h1>{t('profileTitle')}</h1>
      <div className="booking-card profile-card">
        <ProfileEdit ctx={ctx} />
        <div className="profile-row"><span className="hint">{t('phone')}</span>
          <strong className="num">{me.phone ? formatPhone(me.phone) : '—'}</strong></div>
        {me.phone && <p className="hint">{t('phoneFromTelegram')}</p>}
        <div className="profile-row"><span className="hint">{t('profileLang')}</span><LangSwitch lang={lang} onChange={onLang} /></div>
        <div className="profile-row"><span className="hint">{t('profileTheme')}</span><ThemeSwitch t={t} /></div>
      </div>
      <h2>{t('profileFamily')}</h2>
      {/* Семья — кого записываете из приложения (relatives) и, ниже, кому клиника указала вас представителем (wards, 2026-12-18:
          мама ребёнка, заведённого в клинике, видела «Пока никого») — их записывает клиника */}
      {relatives.length || wards.length ? (
        <FamilyVisits t={t} lang={lang} me={me} bookings={bookingsOf(me)} {...familyActions(ctx)} />
      ) : <p className="hint">{t('profileFamilyNone')}</p>}
      {wards.length > 0 && <p className="hint">{t('profileWardsNote')}</p>}
      <p className="hint">{t('profileChange')}</p>
      <ClinicContacts ctx={ctx} />
      <AboutTish t={t} />
      {me.patientLogin && (
        <div className="profile-exit">
          <button type="button" className="btn" onClick={() => leave(t)}>{t('logout')}</button>
          <button type="button" className="btn danger" disabled={everywhere.isPending} onClick={leaveAll}>{t('logoutAll')}</button>
          <p className="hint">{t('logoutAllHint')}</p>
          {everywhere.error && <p className="error" role="alert">{errorText(t, everywhere.error, me.clinicContact)}</p>}
        </div>
      )}
      <button type="button" className="link privacy-link" onClick={() => ctx.go({ name: 'privacy', back: ctx.screen })}>{t('privacy')}</button>
      <DeleteMyData lang={lang} className="link delete-my-data-link" />
    </section>
  )
}

/** «О Tish»: сайт и техподдержка платформы — данные задаёт владелец платформы («Платформа → Настройки»); пустых строк нет. */
function AboutTish({ t }: { t: T }) {
  const info = usePatientPlatformInfo().data
  const phones = (info?.supportPhones?.length ? info.supportPhones : info?.supportPhone ? [info.supportPhone] : []).filter(Boolean)
  const tg = info?.supportUrl || (info?.supportTelegram ? `https://t.me/${info.supportTelegram.replace(/^@/, '')}` : '')
  const wa = (info?.supportWhatsapp ?? '').replace(/\D/g, '')
  return (
    <>
      <h2>{t('aboutTish')}</h2>
      <div className="booking-card about-tish">
        <p className="hint">{t('aboutTishHint')}</p>
        <div className="actions">
          <button type="button" className="btn" onClick={() => openLink('https://tish.kg')}>{t('aboutSite')}</button>
          {tg && <button type="button" className="btn" onClick={() => openLink(tg)}>{t('aboutSupportTg')}</button>}
          {wa && <button type="button" className="btn" onClick={() => openLink(`https://wa.me/${wa}`)}>{t('aboutSupportWa')}</button>}
        </div>
        {phones.length > 0 && <p className="hint">{t('aboutPhone')}: {phones.map((p) => <a key={p} className="num" href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p} </a>)}</p>}
        {info?.supportEmail && <p className="hint">{t('aboutEmail')}: <a href={`mailto:${info.supportEmail}`}>{info.supportEmail}</a></p>}
      </div>
    </>
  )
}

/**
 * Имя и дата рождения правит сам пациент: сервер обновляет карточку в клиниках, где этот Telegram — своя карточка, —
 * врач видит то же самое. Карточки ещё нет (первая запись впереди) — поля скрыты: править нечего.
 */
function ProfileEdit({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const client = useQueryClient()
  const [name, setName] = useState(me.fullName ?? '')
  const [birth, setBirth] = useState(me.birthDate ?? '')
  const [saved, setSaved] = useState(false)
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patient/profile', { body: { fullName: name.trim() || undefined, birthDate: birth || undefined } })),
    onSuccess: async () => {
      setSaved(true)
      haptic('success')
      await client.invalidateQueries({ queryKey: ['me'] })
    },
    onError: () => haptic('error'),
  })
  if (!me.hasCard) {
    return <div className="profile-row"><span className="hint">{t('profileName')}</span><strong>{me.fullName || '—'}</strong></div>
  }
  const changed = name.trim() !== (me.fullName ?? '') || birth !== (me.birthDate ?? '')
  return (
    <form className="profile-edit" onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate() }}>
      <label>{t('profileName')}
        <input value={name} maxLength={200} autoComplete="name" onChange={(e) => { setName(e.target.value); setSaved(false) }} /></label>
      <label>{t('profileBirth')}
        <DateInput birth locale={ctx.lang} min="1900-01-01" max={todayIn()} value={birth}
          onChange={(e) => { setBirth(e.target.value); setSaved(false) }} /></label>
      <button type="submit" className="btn primary" disabled={!changed || save.isPending || name.trim().length < 2}>{t('profileSave')}</button>
      {saved && !changed && <p className="hint" role="status">{t('profileSaved')}</p>}
      {save.error && <p className="error" role="alert">{errorText(t, save.error, me.clinicContact)}</p>}
    </form>
  )
}

/** «Оформление»: светлая, тёмная или как в Telegram — только на этом устройстве (lib/theme). */
function ThemeSwitch({ t }: { t: T }) {
  const [choice, setChoice] = useState(themeChoice)
  const items: ['light' | 'dark' | 'auto', string][] = [['light', t('themeLight')], ['dark', t('themeDark')], ['auto', t('themeAuto')]]
  return (
    <div className="lang-switch" role="group" aria-label={t('profileTheme')}>
      {items.map(([code, label]) => (
        <button key={code} type="button" aria-pressed={choice === code} onClick={() => { setThemeChoice(code); setChoice(code) }}>{label}</button>
      ))}
    </div>
  )
}

function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div className="lang-switch" role="group" aria-label="Тил / Язык">
      <button type="button" aria-pressed={lang === 'ru'} onClick={() => onChange('ru')}>Русский</button>
      <button type="button" aria-pressed={lang === 'ky'} onClick={() => onChange('ky')}>Кыргызча</button>
    </div>
  )
}

/** Шапка: фото врача (если загрузил) или логотип, заголовок, имя врача и пара слов о нём. */
function Hero({ title, subtitle, doctor, t }: { title: string; subtitle: string; doctor?: { photoUrl?: string; fullName?: string; about?: string }; t: T }) {
  return (
    <div className="hero">
      <img src={doctor?.photoUrl || LOGO_TOOTH} alt={doctor?.photoUrl ? t('doctorPhoto') : ''} width={72} height={72}
        className={doctor?.photoUrl ? 'hero-photo' : undefined} />
      <div>
        <h1>{title}</h1>
        {doctor?.fullName && <div className="hero-doctor">{doctor.fullName}</div>}
        <p>{doctor?.about || subtitle}</p>
      </div>
    </div>
  )
}

/** «Бишкек, ул. Шевченко 6 · Открыть в 2ГИС» — если админ заполнил «О клинике». */
function ClinicCard({ ctx }: { ctx: Ctx }) {
  const c = ctx.me.clinic
  if (!c?.address && !c?.mapUrl) return null
  return (
    <div className="clinic-card">
      <span aria-hidden="true">📍</span>
      <span className="clinic-address">{c.address || ctx.t('findUs')}</span>
      {c.mapUrl && <button type="button" className="btn map-btn" onClick={() => openLink(c.mapUrl!)}>{ctx.t('open2gis')}</button>}
    </div>
  )
}

/**
 * Связаться с клиникой: «Позвонить» на каждый её номер и WhatsApp — только если клиника его задала
 * (он может быть другим номером). Номеров нет — прежняя строка с телефоном из настроек сервера.
 */
function ClinicContacts({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const c = me.clinic
  if (!c?.phones?.length && !c?.whatsappPhone) {
    return me.clinicContact ? <p className="hint">{t('clinicPhone', { phone: me.clinicContact })}</p> : null
  }
  return <ContactLinks phones={c.phones} whatsapp={c.whatsappPhone} texts={{ call: t('call'), whatsapp: t('writeWhatsapp') }} />
}

/** Вверху экрана: в какой клинике записываемся и «другая клиника» — внизу её не замечали. */
function ClinicSwitch({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  if (!me.canChangeClinic) return null
  const c = me.clinic
  return (
    <button type="button" className="clinic-switch" onClick={() => ctx.go({ name: 'find', back: ctx.screen })}>
      <span aria-hidden="true">🏥</span>
      <span className="clinic-switch-name">{c?.brandName || c?.name || ''}</span>
      <span className="clinic-switch-other">{t('otherClinic')} ›</span>
    </button>
  )
}

/** Низ экрана: план лечения, новости клиники, техподдержка («Моя улыбка» — во вкладках внизу). */
function Footer({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const c = me.clinic
  // Врач прислал план с ценами — он здесь же, одной кнопкой
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  return (
    <>
      {(plans.data?.length ?? 0) > 0 && (
        <button type="button" className="btn" onClick={() => ctx.go({ name: 'plan', back: ctx.screen })}><span aria-hidden="true">📋 </span>{t('planMy')}</button>
      )}
      <button type="button" className="btn" onClick={() => ctx.go({ name: 'news', back: ctx.screen })}><span aria-hidden="true">📰 </span>{t('news')}</button>
      {/* «🎁 Приведи друга» (2026-11-24) — только если клиника включила */}
      <FriendCard t={t} />
      {(c?.supportUrl || c?.supportPhone) && (
        <p className="support-footer">{t('cantBook')}
          <button type="button" className="link" onClick={() => openLink(c.supportUrl || `${window.location.origin}/call.html#${c.supportPhone}`)}>{t('support')}</button>
        </p>
      )}
    </>
  )
}

/**
 * «🔎 Найти врача»: экран — в FindScreen, здесь — переходы. Выбрали клинику (или окно «Свободно сегодня») — она
 * выбирается на сервере, как «Другая клиника» (дальше и бот, и запись — в ней), ждём свежий me — и открываем запись;
 * у окна — сразу с услугой, врачом и временем.
 */
function FindView({ ctx, back }: { ctx: Ctx; back: Screen | null }) {
  const client = useQueryClient()
  const here: Screen = { name: 'find', back }
  return (
    <FindScreen t={ctx.t} lang={ctx.lang} me={ctx.me} actions={{
      back: back ? () => ctx.go(back) : null,
      open: async (clinicId, preset) => {
        await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } }))
        await client.invalidateQueries({ queryKey: ['me'] })
        ctx.go({ name: 'book', preset, back: here })
      },
      opinion: () => ctx.go({ name: 'opinion', back: here }),
      errorText: (e) => errorText(ctx.t, e, ctx.me.clinicContact),
    }} />
  )
}

/**
 * «💬 Второе мнение»: экран — в OpinionScreen, здесь — «Записаться» по предложению: сервер выбирает клинику (с каналом
 * «второе мнение»), ждём свежий me и открываем запись — сразу к врачу из предложения, если он указан.
 */
function OpinionView({ ctx, back }: { ctx: Ctx; back: Screen | null }) {
  const client = useQueryClient()
  const here: Screen = { name: 'opinion', back }
  return (
    <OpinionScreen t={ctx.t} lang={ctx.lang} actions={{
      back: back ? () => ctx.go(back) : null,
      choose: async (offerId) => {
        const chosen = await unwrap(api.POST('/api/patient/opinions/offers/{offerId}/choose', { params: { path: { offerId } } }))
        await client.invalidateQueries({ queryKey: ['me'] })
        void client.invalidateQueries({ queryKey: ['patient-opinions'] })
        ctx.go({ name: 'book', doctorId: chosen.doctorId ?? undefined, back: here })
      },
      errorText: (e) => errorText(ctx.t, e, ctx.me.clinicContact),
    }} />
  )
}

/** Кого записываем: себя, родственника из списка (его id) или нового. */
type Who = 'self' | 'new' | number

/** Новый родственник — поля формы; телефон пустой — номер записывающего. */
type NewRelative = { fullName: string; birthDate: string; relation: Relation; phone: string }

const RELATIONS: Relation[] = ['CHILD', 'SPOUSE', 'PARENT', 'SIBLING', 'OTHER']

/**
 * Кого записать по умолчанию: себя, если у себя записи нет; иначе — первого незаписанного
 * родственника или нового (мама с записью пришла записать ребёнка).
 */
function defaultWho(me: Me): Who {
  const booked = new Set(bookingsOf(me).map((b) => b.patientId))
  // Детская клиника (V310 бэкенда): записывают ребёнка — первого незаписанного из семьи или нового
  if (me.audience === 'KIDS') return (me.relatives ?? []).find((r) => !booked.has(r.id))?.id ?? 'new'
  if (!bookingsOf(me).some((b) => b.self !== false)) return 'self'
  return (me.relatives ?? []).find((r) => !booked.has(r.id))?.id ?? 'new'
}

/**
 * Запись — пошаговый мастер (Wizard): услуга → врач (или «любой свободный») → дата → время →
 * кого записываем, имя, телефон из Telegram, согласие → «Записаться».
 */
function BookScreen({ ctx, initialDoctor, initialService, preset, forName, back, only = false }: {
  ctx: Ctx; initialDoctor?: number; initialService?: number; preset?: FindPreset; back?: Screen
  /** кого записываем — имя родственника («следующая коррекция» ребёнка) */
  forName?: string
  /** только к initialDoctor (личная ссылка врача): других врачей в записи нет — шаг «Врач» пропадает сам */
  only?: boolean
}) {
  const { me, t, lang } = ctx
  const all = me.doctors ?? []
  const locked = only ? all.filter((d) => d.id === initialDoctor) : []
  const doctors = locked.length ? locked : all
  const loadSlots = (date: string, doctorId: number | null, serviceTypeId: number) =>
    unwrap(api.GET('/api/patient/slots', { params: { query: { date, serviceTypeId, ...(doctorId == null ? {} : { doctorId }) } } }))
  const loadFreeDays = (doctorId: number | null, serviceTypeId: number) =>
    unwrap(api.GET('/api/patient/free-days', { params: { query: { serviceTypeId, ...(doctorId == null ? {} : { doctorId }) } } }))
  return (
    <BookingWizard t={t} lang={lang} audience={me.audience} services={me.services ?? []} doctors={doctors} doctorServices={me.doctorServices}
      length={daysOf(me)} initialDoctor={initialDoctor} initialService={initialService} initial={preset} onExit={back ? () => ctx.go(back) : null}
      loadFreeDays={loadFreeDays} loadSlots={loadSlots}
      noneSoon={`${t('noFreeSoon')} ${callText(t, me.clinicContact)}`} errorText={(e) => errorText(t, e, me.clinicContact)}
      askTime={(args) => <AskTimeMini ctx={ctx} {...args} />}
      loadShortDays={(doctorId, serviceTypeId) => unwrap(api.GET('/api/patient/short-days', { params: { query: { serviceTypeId, ...(doctorId == null ? {} : { doctorId }) } } }))}
      intro={<><ClinicSwitch ctx={ctx} /><TimeRequestCard ctx={ctx} />
        {/* Без записи впереди приложение открывается сразу здесь, а не на главной */}
        {!preset && <NextBraces t={t} lang={lang} me={me} bookings={bookingsOf(me)}
          onBook={(next) => ctx.go({ name: 'book', preset: next.preset, forName: next.forName, back: ctx.screen })} />}<Hero t={t} title={t('bookTitle')} subtitle={doctors.length > 1 ? t('pickDoctorSub') : t('pickServiceSub')}
        doctor={doctors.length === 1 ? doctors[0] : undefined} />{doctors.length === 1 && <ClinicCard ctx={ctx} />}</>}
      outro={<>{doctors.length > 1 && <ClinicCard ctx={ctx} />}<Footer ctx={ctx} /></>}
      contacts={(args) => <BookContacts ctx={ctx} {...args} forName={forName} />} />
  )
}

/** Шаг «Контакты»: кого записываем, имя (из Telegram — уже известно), телефон из Telegram, комментарий, промокод, согласие. */
function BookContacts({ ctx, chosen, active, onTaken, forName }: { ctx: Ctx; forName?: string } & ContactsArgs) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const [who, setWho] = useState<Who>(() => (me.relatives ?? []).find((r) => r.fullName === forName)?.id ?? defaultWho(me))
  const [relative, setRelative] = useState<NewRelative>({ fullName: '', birthDate: '', relation: 'CHILD', phone: '' })
  const relativeName = who === 'new' ? relative.fullName.trim() : (me.relatives ?? []).find((r) => r.id === who)?.fullName ?? ''
  // Своё имя нужно для себя и для первой записи ребёнка, когда своей карточки ещё нет
  const askOwnName = who === 'self' || (who === 'new' && !me.hasCard)
  const [name, setName] = useState(me.fullName ?? '')
  // Имя уже известно (Telegram, прошлая запись) — строкой с «Изменить», а не полем
  const [nameOpen, setNameOpen] = useState(!me.fullName)
  const [comment, setComment] = useState('')
  const [consent, setConsent] = useState(false)
  // «Откуда вы о нас узнали?» — только новому пациенту (сервер прислал варианты), необязательно
  const [sourceId, setSourceId] = useState<number | null>(null)
  // Промокод из рекламы: из ссылки (бот запомнил — me.promoCode; Mini App по ссылке с ?promo=) или вписал сам
  const [promo, setPromo] = useState(() => me.promoCode ?? promoFromUrl())
  const [promoOpen, setPromoOpen] = useState(() => promo !== '')
  const [phone, setPhone] = useState(me.phone ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sourceOpen, setSourceOpen] = useState(false)

  const book = useMutation<Schemas['BookingViewsBooking'], ApiError, Chosen>({
    mutationFn: (c) => unwrap(api.POST('/api/patient/booking', {
      body: { ...(c.doctorId == null ? {} : { doctorId: c.doctorId }), serviceTypeId: c.service.id, startAt: c.startAt, fullName: name, consent: true,
        comment: comment.trim(), sourceId: sourceId ?? undefined,
        promoCode: promo.trim() || undefined,
        patientId: typeof who === 'number' ? who : undefined,
        relative: who === 'new' ? { fullName: relative.fullName, birthDate: relative.birthDate || undefined, relation: relative.relation, phone: phoneFromInput(relative.phone) || undefined } : undefined },
    })),
    onSuccess: (booking) => {
      haptic('success')
      // Сразу «Ваша запись» (ближайшая остаётся в booking); новый родственник и порядок — со свежим me
      client.setQueryData<Me>(['me'], (old) => (old ? { ...old, booking: old.booking ?? booking, bookings: [...(old.bookings ?? []), booking], phone } : old))
      void client.invalidateQueries({ queryKey: ['me'] })
      ctx.go({ name: 'ticket', id: booking.id }, t('bookedNotice'))
    },
    onError: (e) => {
      haptic('error')
      if (e.code === 'time-taken') {
        // Время успели занять (в том числе гонка в базе — 409): к шагу «Время» со свежей сеткой
        setErrors({})
        onTaken()
      } else if (e.code === 'already-booked') {
        ctx.reload()
      } else {
        // Ошибки полей — своими словами на языке пациента (сервер отвечает по-русски)
        const f = e.fieldErrors
        const own = (key: string, fallback: string) => (f[key] ? (lang === 'ru' ? f[key] : t(fallback)) : '')
        const next = { name: own('fullName', 'nameRequired'), phone: own('phone', 'phoneRequired'), consent: own('consent', 'consentRequired'),
          promo: own('promoCode', 'promoInvalid'), relName: own('relative.fullName', 'relativeNameRequired'),
          relBirth: own('relative.birthDate', 'relativeBirthInvalid'), relPhone: own('relative.phone', 'relativePhoneInvalid'),
          relRelation: own('relative.relation', 'relativeRelationRequired'), comment: f.comment ?? '' }
        if (next.promo) setPromoOpen(true)
        if (next.name) setNameOpen(true)
        setErrors(Object.values(next).some(Boolean) ? next : { form: errorText(t, e, me.clinicContact) })
      }
    },
  })

  const submit = () => {
    if (!chosen) return
    haptic('warning')
    if (who === 'new' && !relativeName) setErrors({ relName: t('relativeNameRequired') })
    else if (askOwnName && !name.trim()) {
      setNameOpen(true)
      setErrors({ name: t('nameRequired') })
    } else if (!phone) setErrors({ phone: t('phoneRequired') })
    else if (!consent) setErrors({ consent: t('consentRequired') })
    else {
      setErrors({})
      book.mutate(chosen)
    }
  }

  const { sharing, sharePhone } = useSharePhone(t, (fresh) => {
    setPhone(fresh.phone ?? '')
    if (!name && fresh.fullName) setName(fresh.fullName)
  }, (message) => setErrors(message ? { phone: message } : {}))

  return (
    <div className="contacts-step">
      <WhoField ctx={ctx} who={who} onChange={(w) => { setWho(w); setErrors({}) }} />
      {who === 'new' && <RelativeFields ctx={ctx} value={relative} errors={errors}
        onChange={(r) => { setRelative(r); setErrors({}) }} />}
      {askOwnName && (nameOpen ? (
        <label className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
          <input value={name} maxLength={200} autoComplete="name" enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onChange={(e) => { setName(e.target.value); setErrors({}) }} /></label>
      ) : (
        <div className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
          <div className="picked picked-row"><span>{name}</span>
            <button type="button" className="link" aria-label={t('nameEdit')} onClick={() => setNameOpen(true)}>{t('wizChange')}</button></div>
        </div>
      ))}
      {errors.name && <p className="error">{errors.name}</p>}
      <div className="field"><span>{who === 'self' ? t('phone') : t('yourPhone')}</span>
        {phone ? (
          <div className="picked"><span className="num">{formatPhone(phone)}</span><br /><span className="hint">{t('phoneFromTelegram')}</span></div>
        ) : <button type="button" className="btn" disabled={sharing} onClick={sharePhone}>{sharing ? t('gettingPhone') : t('sharePhone')}</button>}
      </div>
      {errors.phone && <p className="error">{errors.phone}</p>}
      {/* Необязательное — свёрнуто: запись короче, кто хочет — раскроет */}
      <CommentField t={t} value={comment} onChange={setComment} error={errors.comment} />
      <PromoField ctx={ctx} value={promo} open={promoOpen} error={errors.promo}
        onOpen={() => setPromoOpen(true)} onChange={(v) => { setPromo(v); setErrors({}) }} />
      {(me.sourceChoices ?? []).length > 0 && !sourceOpen && (
        <button type="button" className="link promo-open" onClick={() => setSourceOpen(true)}>＋ {t('sourceQuestion')}</button>
      )}
      {(me.sourceChoices ?? []).length > 0 && sourceOpen && (
        <div className="field">
          <span>{t('sourceQuestion')}</span>
          <div className="source-chips" role="group" aria-label={t('sourceQuestion')}>
            {(me.sourceChoices ?? []).map((c) => (
              <button key={c.id} type="button" className="source-chip" aria-pressed={sourceId === c.id}
                onClick={() => setSourceId(sourceId === c.id ? null : c.id)}>
                <span aria-hidden="true">{c.emoji}</span> {(lang === 'ky' && c.titleKy) || c.title}
              </button>
            ))}
          </div>
          <span className="hint">{t('sourceOptional')}</span>
        </div>
      )}
      {/* Итог — над согласием: кнопка «Записаться» в Telegram внизу экрана (MainButton) и плашку под собой не закрывает */}
      {chosen && <BookingPlate t={t} lang={lang} chosen={chosen} via="telegram" />}
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}) }} />
        {' '}{who === 'self' ? t('consent', { holder: me.clinic?.legalName || t('holderDefault') })
          : t('consentFor', { name: relativeName || t('relativeDefault'), holder: me.clinic?.legalName || t('holderDefault') })}</label>
      <button type="button" className="link privacy-link" onClick={() => ctx.go({ name: 'privacy', back: ctx.screen })}>{t('privacy')}</button>
      {errors.consent && <p className="error">{errors.consent}</p>}
      {errors.form && <p className="error" role="alert">{errors.form}</p>}
      {active && <MainButton busy={book.isPending} onClick={submit} text={t('book')} />}
    </div>
  )
}

/** Ждём номер в /api/patient/me: tries раз через every мс. @return пришёл */
async function waitPhone(tries: number, every: number, onPhone: (fresh: Me) => void): Promise<boolean> {
  for (let i = 0; i < tries; i += 1) {
    await new Promise((r) => setTimeout(r, every))
    try {
      const fresh = await unwrap(api.GET('/api/patient/me'))
      if (fresh.phone) {
        onPhone(fresh)
        return true
      }
    } catch {
      // повторим
    }
  }
  return false
}

/**
 * Телефон — из Telegram: requestContact отдаёт номер боту, сервер сохраняет, ждём его в /api/patient/me.
 * В браузере и приложении Tish (вход «через Telegram», ADR 0011 бэкенда) requestContact нет: открываем бота по ссылке
 * «?start=pphone» — он присылает кнопку «📱 Поделиться номером», номер подтверждает сам Telegram; ждём его здесь до 2 минут.
 * Поля для номера руками нет: чужой номер не подставить, а сервер и так берёт номер только из Telegram.
 * @param onPhone номер пришёл (и имя из Telegram, если есть)
 * @param onError текст ошибки на языке пациента; '' — ошибок нет (начали заново)
 */
function useSharePhone(t: T, onPhone: (fresh: Me) => void, onError: (message: string) => void) {
  const [sharing, setSharing] = useState(false)
  // Имя бота — заранее: окно Telegram открываем прямо по нажатию, иначе браузер его заблокирует
  const bot = useQuery({ queryKey: WEB_CONFIG_KEY, queryFn: webConfig, staleTime: Infinity, enabled: !telegram(), select: botUsername })
  const viaBot = async () => {
    if (!bot.data) {
      onError(t('openFromBot'))
      return
    }
    openLink(`https://t.me/${bot.data}?start=pphone`)
    setSharing(true)
    onError(t('phoneInBot'))
    const got = await waitPhone(60, 2000, (fresh) => { onError(''); onPhone(fresh) })
    setSharing(false)
    if (!got) onError(t('phoneLost'))
  }
  const sharePhone = () => {
    onError('')
    const app = telegram()
    if (!app) {
      void viaBot()
      return
    }
    if (!app.requestContact) {
      onError(t('openFromBot'))
      return
    }
    // requestContact — с Bot API 6.9: на старом Telegram вызов молча не срабатывает или падает
    if (app.isVersionAtLeast && !app.isVersionAtLeast('6.9')) {
      onError(t('oldTelegram'))
      return
    }
    const received = async (shared: boolean) => {
      if (!shared) {
        onError(t('needPhone'))
        return
      }
      setSharing(true)
      const got = await waitPhone(10, 800, onPhone)
      setSharing(false)
      if (!got) onError(t('phoneLost'))
    }
    try {
      app.requestContact((shared) => void received(shared))
    } catch {
      onError(t('oldTelegram'))
    }
  }
  return { sharing, sharePhone }
}

/**
 * «Подберите мне время» в Mini App (V289 бэкенда): день, часть дня, комментарий врачу; для кого — тот же выбор, что у
 * записи (себя, родственника или нового, 2026-12-17); имя и телефон из Telegram, согласие. Это не запись — заявка в лист
 * ожидания клиники: она подберёт окно и пришлёт его кнопкой «Записаться».
 */
function AskTimeMini({ ctx, service, doctorId, date, onDone }: { ctx: Ctx } & AskArgs) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const [wish, setWish] = useState<TimeWish>({ date, part: 'ANY', comment: '' })
  const [who, setWho] = useState<Who>(() => defaultWho(me))
  const [relative, setRelative] = useState<NewRelative>({ fullName: '', birthDate: '', relation: 'CHILD', phone: '' })
  const relativeName = who === 'new' ? relative.fullName.trim() : (me.relatives ?? []).find((r) => r.id === who)?.fullName ?? ''
  // Своё имя — для себя и для нового родственника, пока своей карточки нет (как у записи)
  const askOwnName = who === 'self' || (who === 'new' && !me.hasCard)
  const [name, setName] = useState(me.fullName ?? '')
  const [phone, setPhone] = useState(me.phone ?? '')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const { sharing, sharePhone } = useSharePhone(t, (fresh) => {
    setPhone(fresh.phone ?? '')
    if (!name && fresh.fullName) setName(fresh.fullName)
  }, (message) => setErrors(message ? { phone: message } : {}))
  const send = useMutation<Schemas['BookingViewsTimeRequest'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/time-request', {
      body: { serviceTypeId: service.id, ...(doctorId == null ? {} : { doctorId }), ...(wish.date ? { date: wish.date } : {}), part: wish.part,
        fullName: name, consent: true, comment: wish.comment.trim() || undefined,
        patientId: typeof who === 'number' ? who : undefined,
        relative: who === 'new' ? { fullName: relative.fullName, birthDate: relative.birthDate || undefined, relation: relative.relation, phone: phoneFromInput(relative.phone) || undefined } : undefined },
    })),
    onSuccess: (request) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? {
        ...old, timeRequests: [...(old.timeRequests ?? []).filter((r) => r.patientId !== request.patientId), request],
      } : old))
      onDone()
      ctx.reload(`${t('askSentTitle')}. ${t('askSentTg')}`)
    },
    onError: (e) => {
      haptic('error')
      const f = e.fieldErrors
      const own = (key: string, fallback: string) => (f[key] ? (lang === 'ru' ? f[key] : t(fallback)) : '')
      const next = { name: own('fullName', 'nameRequired'), phone: own('phone', 'phoneRequired'), consent: own('consent', 'consentRequired'),
        comment: f.comment ?? '', date: f.date ?? '', relName: own('relative.fullName', 'relativeNameRequired'),
        relBirth: own('relative.birthDate', 'relativeBirthInvalid'), relPhone: own('relative.phone', 'relativePhoneInvalid'),
        relRelation: own('relative.relation', 'relativeRelationRequired') }
      setErrors(Object.values(next).some(Boolean) ? next : { form: errorText(t, e, me.clinicContact) })
    },
  })
  const submit = () => {
    haptic('warning')
    if (who === 'new' && !relativeName) setErrors({ relName: t('relativeNameRequired') })
    else if (askOwnName && !name.trim()) setErrors({ name: t('nameRequired') })
    else if (!phone) setErrors({ phone: t('phoneRequired') })
    else if (!consent) setErrors({ consent: t('consentRequired') })
    else {
      setErrors({})
      send.mutate()
    }
  }
  const err = (k: string) => errors[k] && <p className="error" role="alert">{errors[k]}</p>
  return (
    <div className="contacts-step time-ask">
      <TimeWishFields t={t} lang={lang} length={daysOf(me)} value={wish} onChange={(v) => { setWish(v); setErrors({}) }} />
      {err('date')}
      {err('comment')}
      <WhoField ctx={ctx} who={who} onChange={(w) => { setWho(w); setErrors({}) }} />
      {who === 'new' && <RelativeFields ctx={ctx} value={relative} errors={errors}
        onChange={(r) => { setRelative(r); setErrors({}) }} />}
      {askOwnName && <label className="field"><span>{who === 'self' ? t('patientName') : t('yourName')}</span>
        <input value={name} maxLength={200} autoComplete="name" onChange={(e) => { setName(e.target.value); setErrors({}) }} /></label>}
      {err('name')}
      <div className="field"><span>{who === 'self' ? t('phone') : t('yourPhone')}</span>
        {phone ? (
          <div className="picked"><span className="num">{formatPhone(phone)}</span><br /><span className="hint">{t('phoneFromTelegram')}</span></div>
        ) : <button type="button" className="btn" disabled={sharing} onClick={sharePhone}>{sharing ? t('gettingPhone') : t('sharePhone')}</button>}
      </div>
      {err('phone')}
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}) }} />
        {' '}{who === 'self' ? t('consent', { holder: me.clinic?.legalName || t('holderDefault') })
          : t('consentFor', { name: relativeName || t('relativeDefault'), holder: me.clinic?.legalName || t('holderDefault') })}</label>
      {err('consent')}
      {err('form')}
      <MainButton busy={send.isPending} onClick={submit} text={t('askSend')} />
    </div>
  )
}

/**
 * Заявки «Подберите мне время» — «Ждёт подбора времени»: что, какой день и часть дня, для кого (родственник — с именем);
 * «Отменить заявку». Это не запись, поэтому отдельными карточками над записями.
 */
function TimeRequestCard({ ctx }: { ctx: Ctx }) {
  const { me } = ctx
  // Старый ответ сервера — только своя заявка
  const all = me.timeRequests ?? (me.timeRequest ? [me.timeRequest] : [])
  return <>{all.map((r) => <OneTimeRequest key={r.id} ctx={ctx} r={r} />)}</>
}

function OneTimeRequest({ ctx, r }: { ctx: Ctx; r: Schemas['BookingViewsTimeRequest'] }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const cancel = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patient/time-request', { params: { query: r.patientName ? { patientId: r.patientId } : {} } })),
    onSuccess: () => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? {
        ...old, timeRequest: r.patientName ? old.timeRequest : undefined, timeRequests: (old.timeRequests ?? []).filter((x) => x.id !== r.id),
      } : old))
      ctx.reload(t('askCancelled'))
    },
  })
  return (
    <section className="booking-card time-request" aria-label={t('askWaiting')}>
      <p><span className="status tone-wait">⏳ {t('askWaiting')}</span></p>
      {r.patientName && <div>👤 {r.patientName}</div>}
      <div>{serviceEmoji(r.serviceName)} {r.serviceName || t('defaultService')}{r.doctorName ? ` · ${r.doctorName}` : ''}</div>
      <div>📅 {wishText(t, lang, r.date, r.part)}</div>
      <p className="hint">{t('askWaitingHint')}</p>
      {cancel.error && <p className="error" role="alert">{errorText(t, cancel.error, me.clinicContact)}</p>}
      <button type="button" className="link" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t('askCancel')}</button>
    </section>
  )
}

/**
 * «Кого записываем?» — «Себя», родственники этого Telegram (дети и др. из семьи в клинике) и
 * «＋ Ребёнка или родственника». У кого уже есть запись — не выбрать: одна запись на человека.
 */
function WhoField({ ctx, who, onChange }: { ctx: Ctx; who: Who; onChange: (w: Who) => void }) {
  const { me, t } = ctx
  const booked = new Set(bookingsOf(me).map((b) => b.patientId))
  const selfBooked = bookingsOf(me).some((b) => b.self !== false)
  const relatives = me.relatives ?? []
  const chip = (key: Who, label: string, isBooked: boolean) => (
    <button key={String(key)} type="button" className="source-chip who-chip" aria-pressed={who === key} disabled={isBooked}
      onClick={() => onChange(key)}>{label}{isBooked && <small> · {t('whoBooked')}</small>}</button>
  )
  return (
    <div className="field">
      <span id="who-title">{t('whoTitle')}</span>
      <div className="source-chips" role="group" aria-labelledby="who-title">
        {me.audience !== 'KIDS' && chip('self', t('whoSelf'), selfBooked)}
        {relatives.map((r) => chip(r.id, r.fullName ?? '', booked.has(r.id)))}
        {relatives.length < me.maxRelatives && chip('new', t('whoAdd'), false)}
      </div>
    </div>
  )
}

/** Новый родственник: имя, дата рождения (необязательно), кем приходится, телефон (необязательно). */
function RelativeFields({ ctx, value, errors, onChange }: {
  ctx: Ctx; value: NewRelative; errors: Record<string, string>; onChange: (v: NewRelative) => void
}) {
  const { t } = ctx
  return (
    <div className="relative-fields">
      <label className="field"><span>{t('relativeName')}</span>
        <input value={value.fullName} maxLength={200} autoComplete="off" onChange={(e) => onChange({ ...value, fullName: e.target.value })} /></label>
      {errors.relName && <p className="error">{errors.relName}</p>}
      <div className="field">
        <span id="relation-title">{t('relativeRelation')}</span>
        <div className="source-chips" role="group" aria-labelledby="relation-title">
          {RELATIONS.map((r) => (
            <button key={r} type="button" className="source-chip" aria-pressed={value.relation === r}
              onClick={() => onChange({ ...value, relation: r })}>{t(`rel${r}`)}</button>
          ))}
        </div>
      </div>
      {errors.relRelation && <p className="error">{errors.relRelation}</p>}
      <label className="field"><span>{t('relativeBirth')}</span>
        <DateInput birth locale={ctx.lang} min="1900-01-01" max={todayIn()} value={value.birthDate} onChange={(e) => onChange({ ...value, birthDate: e.target.value })} /></label>
      {errors.relBirth && <p className="error">{errors.relBirth}</p>}
      <label className="field"><span>{t('relativePhone')}</span>
        {/* Код страны — списком (KG, KZ, RU, UZ, TJ, TR, AE, US, другая): родственник может жить не в Кыргызстане */}
        <PhoneInput label={t('relativePhone')} value={value.phone} onChange={(phone) => onChange({ ...value, phone })} />
        <span className="hint">{t('relativePhoneHint')}</span></label>
      {errors.relPhone && <p className="error">{errors.relPhone}</p>}
    </div>
  )
}

/** ?promo=КОД в адресе Mini App (ссылка из рекламы); нет — пусто. Код — не личные данные. */
function promoFromUrl(): string {
  try {
    const code = new URLSearchParams(window.location.search).get('promo') ?? ''
    return /^[\p{L}\d]{3,20}$/u.test(code) ? code.toUpperCase() : ''
  } catch {
    return ''
  }
}

/**
 * «Промокод (если есть)»: свёрнут ссылкой «У меня есть промокод», из ссылки рекламы — сразу открыт
 * с кодом. «Проверить» — сервер скажет, подходит ли, и покажет скидку-подсказку: её применяет
 * клиника на приёме. Неподходящий код не даст записаться — его исправляют или убирают.
 */
function PromoField({ ctx, value, open, error, onOpen, onChange }: {
  ctx: Ctx; value: string; open: boolean; error?: string; onOpen: () => void; onChange: (v: string) => void
}) {
  const { t, lang } = ctx
  const check = useMutation<Schemas['BookingViewsPromo'], ApiError, string>({
    mutationFn: (code) => unwrap(api.GET('/api/patient/promo-code', { params: { query: { code } } })),
  })
  if (!open) return <button type="button" className="link promo-open" onClick={onOpen}>{t('promoHave')}</button>
  const accepted = check.data && check.data.code === value.trim().toUpperCase() ? check.data : null
  const failed = check.error && check.variables === value ? (lang === 'ru' ? check.error.fieldErrors.promoCode ?? check.error.message : t('promoInvalid')) : ''
  const discount = accepted ? [accepted.discountPercent ? `−${accepted.discountPercent}%` : '', accepted.discountText ?? ''].filter(Boolean).join(' · ') : ''
  return (
    <div className="field promo-field">
      <label htmlFor="promo-code">{t('promoLabel')}</label>
      <div className="promo-row">
        <input id="promo-code" value={value} maxLength={20} autoComplete="off" autoCapitalize="characters" placeholder={t('promoPlaceholder')}
          enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (value.trim()) check.mutate(value) } }}
          onChange={(e) => { check.reset(); onChange(e.target.value.toUpperCase()) }} />
        <button type="button" className="btn" disabled={!value.trim() || check.isPending} onClick={() => check.mutate(value)}>{t('promoCheck')}</button>
        {value && <button type="button" className="link" onClick={() => { check.reset(); onChange('') }}>{t('promoRemove')}</button>}
      </div>
      {accepted && <p className="tone-ok" role="status">✓ {t('promoAccepted')}{discount ? `: ${discount}` : ''}. {t('promoClinicApplies')}</p>}
      {(failed || error) && <p className="error" role="alert">{failed || error}</p>}
    </div>
  )
}

const STATUS: Record<string, string> = { REQUESTED: 'requested', SCHEDULED: 'scheduled' }

/** «Аружан» в «Моих записях»; своя запись — «Вы». Старый сервер не присылал self — значит, своя. */
function whose(t: T, b: Booking): string {
  return b.self === false ? b.patientName ?? '' : t('forMe')
}

/**
 * «Мои визиты»: записи в ДРУГИХ клиниках (в текущей они в списке выше). Нажал — клиника переключается сама и открывается
 * запись: там «Перенести» и «Отменить» (они работают в выбранной клинике). Данные — «Моя улыбка», отдельного запроса нет.
 */
function OtherClinicBookings({ ctx }: { ctx: Ctx }) {
  const { t, lang } = ctx
  const client = useQueryClient()
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const open = useMutation<void, ApiError, { clinicId: number; id: number }>({
    mutationFn: async ({ clinicId, id }) => {
      await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } }))
      await Promise.all([client.invalidateQueries({ queryKey: ['me'] }), client.invalidateQueries({ queryKey: ['patient-smile'] })])
      ctx.go({ name: 'booking', id })
    },
    onError: () => haptic('error'),
  })
  const others = (smile.data?.clinics ?? []).filter((c) => !c.current && (c.upcoming?.length ?? 0) > 0)
  if (!others.length) return null
  return (
    <section className="other-bookings" aria-label={t('otherClinicBookings')}>
      <h2>{t('otherClinicBookings')}</h2>
      {others.map((c) => (
        <div key={c.clinicId}>
          <p className="hint">🏥 {c.name}</p>
          {c.upcoming!.map((u) => (
            <button key={u.id} type="button" className="doctor-card my-booking" disabled={open.isPending} onClick={() => open.mutate({ clinicId: c.clinicId, id: u.id })}>
              <span className="doctor-card-text">
                <strong>📅 {whenAt(lang, u.startAt!)}</strong>
                <span className="hint">{u.self ? t('forMe') : u.patientName} · {serviceEmoji(u.serviceName)} {u.serviceName || t('defaultService')} · {u.doctorName}</span>
              </span>
              <span className="chevron" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      ))}
      {open.error && <p className="error" role="alert">{errorText(t, open.error, ctx.me.clinicContact)}</p>}
    </section>
  )
}

/** «Мои записи»: несколько записей — свои и детей; нажать — открыть запись. */
function MyBookingsScreen({ ctx, bookings }: { ctx: Ctx; bookings: Booking[] }) {
  const { t, lang } = ctx
  return (
    <section className="screen my-bookings-screen">
      <BackButton onBack={null} />
      <ClinicSwitch ctx={ctx} />
      <Hero t={t} title={t('myBookings')} subtitle={t('waitingYou')} />
      <TimeRequestCard ctx={ctx} />
      <ul className="my-bookings">
        {bookings.map((b) => (
          <li key={b.id}>
            <button type="button" className="doctor-card my-booking" onClick={() => ctx.go({ name: 'booking', id: b.id })}>
              <span className="doctor-initials" aria-hidden="true">{b.self === false ? initials(b.patientName) : '🙂'}</span>
              <span className="doctor-card-text">
                <strong>{whose(t, b)}</strong>
                <span>📅 {whenAt(lang, b.startAt!)}</span>
                <span className="hint">{serviceEmoji(b.serviceName)} {b.serviceName || t('defaultService')} · {b.doctorName}</span>
                <span className={b.status === 'SCHEDULED' ? 'status tone-ok' : 'status tone-wait'}>{STATUS[b.status ?? ''] ? t(STATUS[b.status!]!) : b.status}</span>
              </span>
              <span className="chevron" aria-hidden="true">›</span>
            </button>
            <BookingLinks t={t} b={b} clinic={ctx.me.clinic} doctorName={b.doctorName} onTicket={() => ctx.go({ name: 'ticket', id: b.id! })} />
          </li>
        ))}
      </ul>
      <OtherClinicBookings ctx={ctx} />
      <PastVisitsLink ctx={ctx} />
      <button type="button" className="btn" onClick={() => ctx.go({ name: 'book', back: ctx.screen })}>{t('bookAnother')}</button>
      <ClinicCard ctx={ctx} />
      <ClinicContacts ctx={ctx} />
      <Footer ctx={ctx} />
    </section>
  )
}

/** Одна запись (своя или ребёнка): когда, что, подтверждена ли; предоплата, «хочу раньше», перенести, отменить. */
function BookingScreen({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const doctor = (me.doctors ?? []).find((d) => d.id === b.doctorId)
  const many = bookingsOf(me).length > 1
  const query = { params: { query: { appointmentId: b.id } } }
  // Старый сервер: «в листе ожидания» — общий флаг me.waiting
  const waiting = b.waiting ?? me.waiting
  const [sure, setSure] = useState(false)
  // «Точно отменить?» — ненадолго: через 5 секунд кнопка снова обычная, случайное второе нажатие позже не отменит
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 5000)
    return () => clearTimeout(timer)
  }, [sure])
  const cancel = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/booking/cancel', query)),
    onSuccess: () => {
      haptic('success')
      // Сразу без этой записи (а не «Ваша запись» с «Запись отменена», пока me не пришёл заново)
      client.setQueryData<Me>(['me'], (old) => {
        if (!old) return old
        const rest = bookingsOf(old).filter((x) => x.id !== b.id)
        return { ...old, booking: rest[0], bookings: rest, waiting: rest[0]?.waiting ?? false }
      })
      ctx.reload(t('cancelled'))
    },
  })
  const waitlist = useMutation<unknown, ApiError, boolean>({
    mutationFn: (join) => unwrap(join ? api.POST('/api/patient/waitlist', query) : api.DELETE('/api/patient/waitlist', query)),
    onSuccess: (_r, join) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? { ...patchBooking(old, b.id, (x) => ({ ...x, waiting: join })),
        waiting: old.booking?.id === b.id ? join : old.waiting } : old))
    },
  })
  const error = cancel.error ?? waitlist.error
  return (
    <section className="screen">
      <BackButton onBack={many ? () => ctx.go({ name: 'booking' }) : null} />
      {many && <button type="button" className="link" onClick={() => ctx.go({ name: 'booking' })}>{t('allBookings')}</button>}
      <ClinicSwitch ctx={ctx} />
      <Hero t={t} title={b.self === false ? t('bookingOf', { name: b.patientName ?? '' }) : t('yourBooking')} subtitle={t('waitingYou')}
        doctor={doctor ?? { fullName: b.doctorName }} />
      <TimeRequestCard ctx={ctx} />
      <div className="booking-card">
        <p className="big">📅 {whenAt(lang, b.startAt!)}</p>
        <div>{serviceEmoji(b.serviceName)} {b.serviceName || t('defaultService')}</div>
        {b.comment && <p className="hint booking-comment">💬 {b.comment}</p>}
        {b.promoCode && <p className="hint">🎟 {t('promoBooking', { code: b.promoCode })}</p>}
        <p><span className={b.status === 'SCHEDULED' ? 'status tone-ok' : 'status tone-wait'}>{STATUS[b.status ?? ''] ? t(STATUS[b.status!]!) : b.status}</span></p>
        <BookingLinks t={t} b={b} clinic={me.clinic} doctorName={doctor?.fullName ?? b.doctorName} full />
      </div>
      {b.depositStatus && <PatientDeposit ctx={ctx} b={b} />}
      <button type="button" className="btn" onClick={() => ctx.go({ name: 'reschedule', id: b.id })}><span aria-hidden="true">🗓️ </span>{t('moveOther')}</button>
      {waiting ? (
        <div className="waitlist-on">
          <p className="hint">{t('waitlistOn')}</p>
          <button type="button" className="link" disabled={waitlist.isPending} onClick={() => waitlist.mutate(false)}>{t('waitlistLeave')}</button>
        </div>
      ) : <button type="button" className="btn" disabled={waitlist.isPending} onClick={() => waitlist.mutate(true)}><span aria-hidden="true">🔔 </span>{t('waitlistJoin')}</button>}
      <button type="button" className="btn" onClick={() => ctx.go({ name: 'book', back: ctx.screen })}>{t('bookAnother')}</button>
      <ClinicCard ctx={ctx} />
      <ClinicContacts ctx={ctx} />
      {error && <p className="error" role="alert">{errorText(t, error, ctx.me.clinicContact)}</p>}
      <Footer ctx={ctx} />
      <div className="danger-zone">
        {/* Отмена — вторым нажатием: случайно отменить запись к врачу обидно */}
        <button type="button" className="btn danger" disabled={cancel.isPending}
          onClick={() => (sure ? cancel.mutate() : setSure(true))}>{sure ? t('cancelSure') : t('cancel')}</button>
      </div>
    </section>
  )
}

/** Предоплата, которую просит клиника: сумма, QR и «как перевести», «Я оплатил(а)» с чеком по желанию. */
function PatientDeposit({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { t } = ctx
  const client = useQueryClient()
  const sum = new Intl.NumberFormat('ru-RU').format(b.depositSom ?? 0)
  const asked = b.depositStatus !== 'RECEIVED' && b.depositStatus !== 'REPORTED'
  const info = useQuery({
    queryKey: ['patient-deposit', b.id],
    queryFn: () => unwrap(api.GET('/api/patient/deposit', { params: { query: { appointmentId: b.id } } })),
    enabled: asked,
  })
  const qr = useBlobUrl(asked && info.data?.hasQr ? '/api/patient/deposit/qr' : null)
  const [file, setFile] = useState<File | null>(null)
  const paid = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const body = new FormData()
      if (file) body.append('file', file)
      return upload(`/api/patient/deposit/report?appointmentId=${b.id}`, body)
    },
    onSuccess: () => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? patchBooking(old, b.id, (x) => ({ ...x, depositStatus: 'REPORTED' })) : old))
    },
  })
  if (b.depositStatus === 'RECEIVED') return <div className="deposit-card tone-ok">✅ {t('depositReceived', { sum })}</div>
  if (b.depositStatus === 'REPORTED') return <div className="deposit-card tone-wait">⏳ {t('depositReported', { sum })}</div>
  return (
    <div className="deposit-card">
      <strong>💳 {t('depositAsk', { sum })}</strong>
      <p className="hint">{t('depositWhy')}</p>
      {info.data?.details && <p className="deposit-details">{info.data.details}</p>}
      {qr && qr !== 'error' && <img className="pay-qr" src={qr.url} alt="QR" />}
      <label className="btn"><span aria-hidden="true">📎 </span>{file ? file.name : t('depositReceipt')}
        <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      {paid.error && <p className="error" role="alert">{errorText(t, paid.error, ctx.me.clinicContact)}</p>}
      <button type="button" className="btn primary" disabled={paid.isPending} onClick={() => paid.mutate()}>{t('depositPaid')}</button>
    </div>
  )
}

/** Перенос записи (своей или ребёнка): другой день и время у того же врача; новое время врач подтвердит. */
function RescheduleScreen({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  // День записи — если он есть в ленте; запись дальше ленты (или в прошлом) — первый день ленты
  const [date, setDate] = useState(() => {
    const days = bookingDays(lang, todayIn(), daysOf(me)).map((d) => d.date)
    const day = dateOf(b.startAt!)
    return days.includes(day) ? day : days[0]!
  })
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState('')
  const slots = useQuery({
    queryKey: ['patient-reschedule-slots', b.id, date],
    queryFn: () => unwrap(api.GET('/api/patient/booking/slots', { params: { query: { date, appointmentId: b.id } } })),
  })
  const move = useMutation<Booking, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/booking/reschedule', { body: { startAt: slotInstant(date, minutesOf(chosen)), appointmentId: b.id } })),
    onSuccess: (moved) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? patchBooking(old, b.id, () => moved) : old))
      ctx.go({ name: 'booking', id: b.id }, t('moved'))
    },
    onError: (e) => {
      haptic('error')
      if (e.code === 'time-taken') {
        setError(t('taken'))
        setChosen('')
        void slots.refetch()
      } else setError(errorText(t, e, ctx.me.clinicContact))
    },
  })
  return (
    <section className="screen">
      <BackButton onBack={() => ctx.go({ name: 'booking', id: b.id })} />
      <h1>{t('moveTitle')}</h1>
      {b.self === false && <p className="who-line">👤 {b.patientName}</p>}
      <p className="hint">{t('moveNow', { when: whenAt(lang, b.startAt!) })}</p>
      <div className="field"><span>{t('day')}</span>
        <DayStrip t={t} lang={lang} length={daysOf(me)} date={date} onPick={(d) => { setDate(d); setChosen(''); setError('') }} /></div>
      <div className="field"><span>{t('time')}</span>
        {error && <p className="error" role="alert">{error}</p>}
        {slots.isPending ? <Loading text={t('loading')} offlineText={t('offlineWait')} /> : slots.error ? <p className="error">{errorText(t, slots.error, ctx.me.clinicContact)}</p>
          : <SlotGrid key={date} t={t} lang={lang} slots={slots.data} chosen={chosen} onPick={(time) => { setChosen(time); setError('') }}
            empty={slots.data.dayOff ? t('otherDay') : slots.data.workingDay ? t('noFree') : t('dayOff')} />}
      </div>
      <MainButton text={t('move')} busy={move.isPending} onClick={() => (chosen ? move.mutate() : setError(t('pickTime')))} />
    </section>
  )
}

/**
 * «План лечения» (V140): последний действующий план, который врач отправил в этот чат, — этапы и
 * цены, «Согласен», «Есть вопрос», «Записаться на 1-й этап». Согласие и вопрос — врачу уведомлением.
 */
function PlanScreen({ ctx, back, id }: { ctx: Ctx; back: Screen; id?: number }) {
  const { t } = ctx
  const client = useQueryClient()
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  // Из «Моей улыбки» — выбранный план (их может быть несколько, в разных клиниках); иначе — последний
  const plan = (id != null ? plans.data?.find((p) => p.id === id) : undefined) ?? plans.data?.[0]
  const next = useBookNext(ctx)
  // variant — выбранный вариант плана (V254), если врач прислал несколько
  const answer = useMutation<Schemas['PlanOffersPatientPlan'], ApiError, { kind: 'agree' | 'question'; variant?: number }>({
    mutationFn: ({ kind, variant }) => unwrap(kind === 'agree'
      ? api.POST('/api/patient/plans/{id}/agree', { params: { path: { id: plan!.id }, query: variant != null ? { variant } : undefined } })
      : api.POST('/api/patient/plans/{id}/question', { params: { path: { id: plan!.id } } })),
    onSuccess: (fresh) => {
      haptic('success')
      client.setQueryData(['patient-plans'], (old?: Schemas['PlanOffersPatientPlan'][]) => (old ?? []).map((p) => (p.id === fresh.id ? fresh : p)))
    },
    onError: () => haptic('error'),
  })
  return (
    <section className="screen">
      <BackButton onBack={() => ctx.go(back)} />
      {plans.isPending && <p className="hint">…</p>}
      {plans.error && <p className="error">{errorText(t, plans.error, ctx.me.clinicContact)}</p>}
      {plans.isSuccess && !plan && <><h1>{t('planTitle')}</h1><p className="hint">{t('planNone')}</p></>}
      {plan && (
        <PlanView plan={plan} t={t} lang={ctx.lang} busy={answer.isPending} onAgree={(variant) => answer.mutate({ kind: 'agree', variant })} onAsk={() => answer.mutate({ kind: 'question' })}
          onBook={() => ctx.go({ name: 'book', back: ctx.screen })} onBookNext={() => next.mutate(plan)}
          onFile={(f) => download(`/api/patient/plans/${plan.id}/files/${f.id}`, `plan-etap-${f.stage}.pdf`)}
          error={next.error ? errorText(t, next.error, ctx.me.clinicContact)
            : answer.error ? (answer.error.status === 404 ? t('planGone') : errorText(t, answer.error, ctx.me.clinicContact)) : null} />
      )}
    </section>
  )
}

/**
 * «Записаться на следующий шаг» плана: запись — в клинике плана (выбрана другая — сначала переключаем, как «Моя улыбка»),
 * с услугой и врачом этапа; чего-то нет в записи клиники — мастер просто спросит это сам.
 */
function useBookNext(ctx: Ctx) {
  const client = useQueryClient()
  return useMutation<void, ApiError, Schemas['PlanOffersPatientPlan']>({
    mutationFn: async (plan) => {
      const p = plan.progress
      if (!p) return
      const smile = await client.fetchQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
      const current = smile.clinics?.find((c) => c.clinicId === p.clinicId)?.current ?? true
      if (!current) {
        await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId: p.clinicId } }))
        await client.invalidateQueries({ queryKey: ['me'] })
      }
      ctx.go({ name: 'book', serviceId: p.next?.serviceTypeId, doctorId: p.next?.doctorId, back: ctx.screen })
    },
    onError: () => haptic('error'),
  })
}

/**
 * «Моя улыбка»: экран — в SmileScreen, здесь — переходы. Записаться и открыть запись можно только в клинике,
 * выбранной в боте: другую сначала выбираем (как «Другая клиника»), ждём свежий me — и открываем.
 */
function SmileView({ ctx, back }: { ctx: Ctx; back: Screen | null }) {
  const client = useQueryClient()
  const next = useBookNext(ctx)
  const switchTo = async (clinicId: number, current: boolean) => {
    if (current) return
    await unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } }))
    await client.invalidateQueries({ queryKey: ['me'] })
  }
  return (
    <SmileScreen t={ctx.t} lang={ctx.lang} actions={{
      back: back ? () => ctx.go(back) : null,
      find: () => ctx.go({ name: 'find', back: ctx.screen }),
      book: async (clinicId, current) => {
        await switchTo(clinicId, current)
        ctx.go({ name: 'book', back: ctx.screen })
      },
      again: async (clinicId, current, doctorId, serviceId) => {
        await switchTo(clinicId, current)
        ctx.go({ name: 'book', doctorId, serviceId, back: ctx.screen })
      },
      openBooking: async (clinicId, id, current) => {
        await switchTo(clinicId, current)
        ctx.go({ name: 'booking', id })
      },
      openPlan: (id) => ctx.go({ name: 'plan', back: ctx.screen, id }),
      teeth: () => ctx.go({ name: 'teeth', back: ctx.screen }),
      brush: () => ctx.go({ name: 'brush', back: ctx.screen }),
      bonus: (cardId) => ctx.go({ name: 'bonuses', back: ctx.screen, cardId }),
      bookNext: (plan) => next.mutateAsync(plan),
      errorText: (e) => errorText(ctx.t, e, ctx.me.clinicContact),
    }} />
  )
}

/** Новости клиники: видны всем пациентам клиники; в бот — только если пациент сам включил. */
function NewsScreen({ ctx, back }: { ctx: Ctx; back: Screen }) {
  const { t, lang } = ctx
  const client = useQueryClient()
  const news = useQuery({ queryKey: ['patient-news'], queryFn: () => unwrap(api.GET('/api/patient/news')) })
  const toggle = useMutation<unknown, ApiError, boolean>({
    mutationFn: (subscribed) => unwrap(api.PUT('/api/patient/news/subscription', { body: { subscribed } })),
    onSuccess: () => {
      haptic('success')
      void client.invalidateQueries({ queryKey: ['patient-news'] })
    },
  })
  const d = news.data
  return (
    <section className="screen">
      <BackButton onBack={() => ctx.go(back)} />
      <h1>{t('news')}</h1>
      {news.error && <p className="error">{errorText(t, news.error, ctx.me.clinicContact)}</p>}
      {d && (
        <>
          <p className="hint">{d.subscribed ? t('newsSubscribed') : t('newsOffer')}</p>
          <button type="button" className={d.subscribed ? 'btn' : 'btn primary'} disabled={toggle.isPending}
            onClick={() => toggle.mutate(!d.subscribed)}>{d.subscribed ? t('newsOff') : t('newsOn')}</button>
          {toggle.error && <p className="error" role="alert">{errorText(t, toggle.error, ctx.me.clinicContact)}</p>}
          {d.news?.length ? (
            <ul className="news-list">
              {d.news.map((n, i) => <li key={i} className="news-item"><p className="hint">📰 {n.createdAt ? whenAt(lang, n.createdAt) : ''}</p><p>{n.text}</p></li>)}
            </ul>
          ) : <EmptyState compact title={t('newsNone')} />}
        </>
      )}
    </section>
  )
}

/** Политика обработки данных: кто отвечает, какие данные, зачем, где, права — простыми словами. */
function PrivacyScreen({ ctx, back }: { ctx: Ctx; back: Screen }) {
  const { me, t } = ctx
  const c: Partial<NonNullable<Me['clinic']>> = me.clinic ?? {}
  const holder = [c.legalName || t('holderDefault'), c.address].filter(Boolean).join(', ')
  const section = (title: string, text: ReactNode) => <><h2>{title}</h2><p>{text}</p></>
  return (
    <section className="screen privacy">
      <BackButton onBack={() => ctx.go(back)} />
      <button type="button" className="link" onClick={() => ctx.go(back)}>{t('back')}</button>
      <h1>{t('privacyTitle')}</h1>
      {section(t('privacyWho'), holder)}
      {section(t('privacyWhat'), t('privacyWhatText'))}
      {section(t('privacyWhy'), t('privacyWhyText'))}
      {section(t('privacyWhere'), t('privacyWhereText'))}
      {section(t('privacyRights'), t('privacyRightsText'))}
      {me.clinicContact && <p>{t('privacyContact', { phone: me.clinicContact })}</p>}
      {/* Полная политика Tish — страница сайта: в Telegram открывается его браузером */}
      <p><button type="button" className="link" onClick={() => openLink(`${window.location.origin}/privacy?lang=${ctx.lang}`)}>{t('privacyFull')}</button></p>
    </section>
  )
}
