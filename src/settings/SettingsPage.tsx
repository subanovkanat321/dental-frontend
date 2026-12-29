import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'

import { PaintSwitch } from '../schedule/PaintSwitch'
import type { AccountTab } from '../account/AccountPage'
import { logout, logoutEverywhere, type Schemas } from '../api/client'
import type { ClinicTab } from '../clinic/ClinicPage'
import { festiveHidden, setFestiveHidden } from '../lib/season'
import { isUiV3, setUiV3 } from '../lib/uiVersion'
import { backFromMine, itemOf, setSettingsTabInHash, settingsTabInHash, useItemOf } from '../lib/route'
import { ask, notify } from '../lib/confirm'
import { telegram } from '../lib/telegram'
import { ACCENTS, accentChoice, setAccentChoice, setTextSize, setThemeChoice, TEXT_SIZES, textSize, themeChoice, THEMES } from '../lib/theme'
import type { TeamTab } from '../team/TeamPage'
import { InstallApp } from '../pwa/InstallApp'
import { Notifications } from '../pwa/Notifications'
import { Loading } from '../layout/Loading'
import { noticeSound, playNotice, setNoticeSound, setSplashSound, splashSound } from '../welcome/buzz'
import { useSub } from '../lib/sub'
import { leanOf, settingsTabsOf } from '../layout/nav'
import { useAssignees } from '../tasks/api'
import { useMedia } from '../lib/useMedia'
import { CLINIC_ALIAS, CLINIC_ITEMS, HELP_ITEMS, ME_ITEMS, SETTINGS_ALIAS, SETTINGS_GROUPS, type SettingsItem } from './items'
import { ItemChrome, ItemHost, type ItemHostKind } from './itemHost'
import { ItemTabs } from './ItemTabs'
import { SubHeader } from './SubHeader'
import { MineList } from '../layout/MeMenu'
import { ItemsList } from '../layout/ItemsList'
import { useItemsList } from '../layout/itemPages'
import { getWaApp, isAndroid, setWaApp, type WaApp } from '../lib/whatsappApp'
import { useVisitLayout, VISIT_LAYOUTS } from '../lib/visitLayout'
import { MyStatsPage } from '../more/MyStats'
import { MySalaryPage } from '../more/MySalary'
import { ClinicGoalsPage } from '../more/DoctorGoals'

// Экраны пунктов — своими чанками: список «Настроек» открывается сразу (~10 КБ вместо ~110 КБ),
// код «Договора» или «Услуг» скачивается, только когда пункт открыли
const AccountPage = lazy(() => import('../account/AccountPage').then((m) => ({ default: m.AccountPage })))
const ClinicPage = lazy(() => import('../clinic/ClinicPage').then((m) => ({ default: m.ClinicPage })))
const TeamPage = lazy(() => import('../team/TeamPage').then((m) => ({ default: m.TeamPage })))
const WorkTimePage = lazy(() => import('./WorkTimePage').then((m) => ({ default: m.WorkTimePage })))
const GuidePage = lazy(() => import('./GuidePage').then((m) => ({ default: m.GuidePage })))
const CalendarPage = lazy(() => import('./CalendarPage').then((m) => ({ default: m.CalendarPage })))
const ClinicsPage = lazy(() => import('./ClinicsPage').then((m) => ({ default: m.ClinicsPage })))
const ProfilePage = lazy(() => import('./ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ReviewTimingPage = lazy(() => import('./ReviewTimingPage').then((m) => ({ default: m.ReviewTimingPage })))
const MapsLinksPage = lazy(() => import('./MapsLinksPage').then((m) => ({ default: m.MapsLinksPage })))
const IntegrationsPage = lazy(() => import('./IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })))
const InstagramPage = lazy(() => import('./InstagramPage').then((m) => ({ default: m.InstagramPage })))
const SiteWidgetPage = lazy(() => import('./SiteWidgetPage').then((m) => ({ default: m.SiteWidgetPage })))
const ReferralPage = lazy(() => import('./ReferralPage').then((m) => ({ default: m.ReferralPage })))
const BankPage = lazy(() => import('./BankPage').then((m) => ({ default: m.BankPage })))
const WhatsAppPage = lazy(() => import('./WhatsAppPage').then((m) => ({ default: m.WhatsAppPage })))
const CashbackPage = lazy(() => import('./CashbackPage').then((m) => ({ default: m.CashbackPage })))
const OpinionSettingsPage = lazy(() => import('./OpinionSettingsPage').then((m) => ({ default: m.OpinionSettingsPage })))
const ComebackAutoPage = lazy(() => import('./ComebackAutoPage').then((m) => ({ default: m.ComebackAutoPage })))
const BirthdaysPage = lazy(() => import('./BirthdaysPage').then((m) => ({ default: m.BirthdaysPage })))
const DebtTextPage = lazy(() => import('./DebtTextPage').then((m) => ({ default: m.DebtTextPage })))
const ReminderTextPage = lazy(() => import('./ReminderTextPage').then((m) => ({ default: m.ReminderTextPage })))
const VisitTemplatesPage = lazy(() => import('./VisitTemplatesPage').then((m) => ({ default: m.VisitTemplatesPage })))
const PlanTemplatesPage = lazy(() => import('./PlanTemplatesPage').then((m) => ({ default: m.PlanTemplatesPage })))
const ProtocolsPage = lazy(() => import('./ProtocolsPage').then((m) => ({ default: m.ProtocolsPage })))
const AiPage = lazy(() => import('./AiPage').then((m) => ({ default: m.AiPage })))
const ContractTemplatePage = lazy(() => import('../contract/ContractTemplatePage').then((m) => ({ default: m.ContractTemplatePage })))
const TagsPage = lazy(() => import('./TagsPage').then((m) => ({ default: m.TagsPage })))
const DiscountsPage = lazy(() => import('./DiscountsPage').then((m) => ({ default: m.DiscountsPage })))
const VisitChecklistPage = lazy(() => import('./VisitChecklistPage').then((m) => ({ default: m.VisitChecklistPage })))
const VisitEditPage = lazy(() => import('./VisitEditPage').then((m) => ({ default: m.VisitEditPage })))
const ChairsPage = lazy(() => import('./ChairsPage').then((m) => ({ default: m.ChairsPage })))
const SettingsHome = lazy(() => import('./SettingsHome').then((m) => ({ default: m.SettingsHome })))
const BeforeAfterTab = lazy(() => import('../beforeafter/BeforeAfterTab').then((m) => ({ default: m.BeforeAfterTab })))
const SurveyPage = lazy(() => import('../survey/SurveyPage').then((m) => ({ default: m.SurveyPage })))

type Me = Schemas['BookingViewsMe']

type Render = (me: Me, back: () => void, extra: { ticketId?: number }) => ReactNode

const team = (only: TeamTab, title: string): Render => (me, back) => <TeamPage me={me} only={only} title={title} onBack={back} />
const clinic = (only: ClinicTab, title: string): Render => (me, back) => <ClinicPage me={me} only={only} title={title} onBack={back} />
const account = (only: AccountTab, title: string): Render => (me, back, extra) =>
  <AccountPage me={me} only={only} title={title} onBack={back} initialTicket={extra.ticketId} />

/**
 * Экраны пунктов «Настроек», «Клиники», «Я» и «Помощи» (названия, группы и права — settings/items.ts,
 * их же показывает меню).
 */
const RENDER: Record<string, (title: string) => Render> = {
  main: () => (me, back) => <SettingsHome me={me} onBack={back} />,
  about: (t) => clinic('about', t),
  staff: (t) => team('doctors', t),
  services: (t) => clinic('services', t),
  hours: () => (me, back) => <WorkTimePage me={me} onBack={back} initial="hours" />,
  chairs: () => (me, back) => <ChairsPage me={me} onBack={back} />,
  beforeafter: (t) => (me, back) => <div className="settings"><SubHeader title={t} onBack={back} /><BeforeAfterTab me={me} /></div>,
  shifts: () => (me, back) => <WorkTimePage me={me} onBack={back} initial="shifts" />,
  timeoff: () => (me, back) => <WorkTimePage me={me} onBack={back} initial="timeoff" />,
  reminder: () => (me, back) => <ReminderTextPage me={me} onBack={back} />,
  debt: () => (_me, back) => <DebtTextPage onBack={back} />,
  reviews: () => (_me, back) => <ReviewTimingPage onBack={back} />,
  birthdays: () => (_me, back) => <BirthdaysPage onBack={back} />,
  'comeback-auto': () => (_me, back) => <ComebackAutoPage onBack={back} />,
  'second-opinion': () => (_me, back) => <OpinionSettingsPage onBack={back} />,
  cashback: () => (_me, back) => <CashbackPage onBack={back} />,
  referral: () => (_me, back) => <ReferralPage onBack={back} />,
  whatsapp: () => (_me, back) => <WhatsAppPage onBack={back} />,
  bank: () => (me, back) => <BankPage me={me} onBack={back} />,
  questions: (t) => clinic('questions', t),
  contract: () => (me, back) => <ContractTemplatePage me={me} onBack={back} />,
  memos: (t) => clinic('memos', t),
  'patient-news': (t) => clinic('news', t),
  sources: (t) => clinic('sources', t),
  promo: (t) => clinic('promo', t),
  maps: () => (me, back) => <MapsLinksPage me={me} onBack={back} />,
  'site-widget': () => (me, back) => <SiteWidgetPage me={me} onBack={back} />,
  instagram: () => (me, back) => <InstagramPage me={me} onBack={back} />,
  overview: () => (me, back) => <IntegrationsPage me={me} onBack={back} />,
  tags: () => (me, back) => <TagsPage me={me} onBack={back} />,
  discounts: () => (me, back) => <DiscountsPage me={me} onBack={back} />,
  'visit-edit': () => (me, back) => <VisitEditPage me={me} onBack={back} />,
  'visit-checklist': () => (me, back) => <VisitChecklistPage me={me} onBack={back} />,
  plan: (t) => account('plan', t),
  agreement: (t) => account('agreement', t),
  data: (t) => account('data', t),
  ai: () => (_me, back) => <AiPage onBack={back} />,
  'visit-templates': () => (me, back) => <VisitTemplatesPage me={me} onBack={back} />,
  'plan-templates': () => (me, back) => <PlanTemplatesPage me={me} onBack={back} />,
  protocols: () => (_me, back) => <ProtocolsPage onBack={back} />,
  // «Выйти на всех устройствах» — внизу «Моего профиля» (обычный «Выйти» — в блоке «Я»)
  profile: () => (me, back) => <ProfilePage me={me} onBack={back} footer={<LogoutSection />} />,
  appearance: (t) => (_me, back) => <AppearancePage title={t} onBack={back} />,
  salary: (t) => (_me, back) => <div className="settings mine-page"><SubHeader title={t} onBack={back} /><MySalaryPage /></div>,
  stats: (t) => (me, back) => <div className="settings mine-page"><SubHeader title={t} onBack={back} /><MyStatsPage me={me} /></div>,
  goals: (t) => (_me, back) => <div className="settings mine-page"><SubHeader title={t} onBack={back} /><ClinicGoalsPage /></div>,
  notifications: (t) => (_me, back) => <div className="settings mine-page"><SubHeader title={t} onBack={back} /><Notifications /></div>,
  install: (t) => (_me, back) => <div className="settings mine-page"><SubHeader title={t} onBack={back} /><InstallApp /></div>,
  calendar: () => (_me, back) => <CalendarPage onBack={back} />,
  clinics: () => (me, back) => <ClinicsPage me={me} onBack={back} />,
  guide: () => (me, back) => <GuidePage me={me} onBack={back} />,
  support: (t) => account('support', t),
  chat: (t) => (me, back) => <AccountPage me={me} only="support" title={t} onBack={back} initialHelp />,
  survey: () => (_me, back) => <SurveyPage onBack={back} />,
  privacy: (t) => account('privacy', t),
}

/** Экран пункта — своим кусочком кода (Suspense); key — свой экран у каждого пункта: «Мой профиль» и «Персонал» не делят открытую карточку. */
function ItemScreen({ host, item, me, back, ticketId, tab }: { host: ItemHostKind; item: SettingsItem; me: Me; back: () => void; ticketId?: number; tab?: string }) {
  return (
    <ItemHost.Provider value={host}>
      <div key={item.key} className="settings-item" data-host={host}>
        {item.tabs ? <TabbedItem item={item} me={me} back={back} initial={tab} /> : (
          /* «Клиника» и «Настройки»: пока грузится кусочек кода пункта — уже его шапка, чтобы вкладки подразделов на телефоне
             не пропадали на миг (страница под ними прыгала бы на их высоту) */
          <Suspense fallback={host === 'clinic' || host === 'settings' ? <><SubHeader title={item.title} onBack={back} /><Loading /></> : <Loading />}>{RENDER[item.key]!(item.title)(me, back, { ticketId })}</Suspense>
        )}
      </div>
    </ItemHost.Provider>
  )
}

/**
 * Пункт «Настроек» с вкладками (с 2026-11-26): вкладка — прежний пункт со своим экраном и правами. Видна одна —
 * без ряда вкладок. Выбранная — в адресе (#/settings/messages/debt, заменой: вкладки не копят шаги «назад»); ссылка
 * на прежний пункт (#/settings/debt) приходит сюда уже вкладкой (lib/route) — и открытый пункт переключается на неё.
 * На телефоне названия вкладок короче (`short`): четыре полных в 390px не помещаются.
 */
function TabbedItem({ item, me, back, initial }: { item: SettingsItem; me: Me; back: () => void; initial?: string }) {
  const [chosen, setChosen] = useState(() => settingsTabInHash(item.key) ?? initial)
  // Частная практика (nav.ts, leanOf): без вкладок, нужных только команде («Скидки» — кто из сотрудников даёт, «Правка
  // приёмов» — что можно врачам); пришли по адресу на такую вкладку — она на месте
  const lean = leanOf(me, useAssignees(leanOf(me, null) === 'solo').data?.length)
  // Те же вкладки, что в листе подразделов на телефоне (nav.ts, settingsTabsOf)
  const tabs = settingsTabsOf(item, me, lean, chosen).filter((t) => RENDER[t.key])
  useEffect(() => {
    const onHash = () => {
      const t = settingsTabInHash(item.key)
      if (t) setChosen(t)
      // Адрес пункта без вкладки («назад» из вкладки, куда пришли строкой «Интеграций») — первая вкладка
      else if (itemOf('settings') === item.key) setChosen(undefined)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [item.key])
  // Та же граница, что у телефонного вида вкладок (crm.css, tokens.css)
  const phone = useMedia('(max-width: 760px)')
  const current = tabs.find((t) => t.key === chosen) ?? tabs[0]
  if (!current) return null
  const pick = (key: string) => {
    setChosen(key)
    setSettingsTabInHash(item.key, key)
  }
  const bar = tabs.length > 1
    ? <ItemTabs label={item.title} value={current.key} onChange={pick} tabs={tabs.map((t) => [t.key, phone && t.short ? t.short : t.title])} />
    : null
  return (
    <ItemChrome.Provider value={{ title: item.title, tabs: bar }}>
      <Suspense key={current.key} fallback={<><SubHeader title={item.title} onBack={back} /><Loading /></>}>{RENDER[current.key]!(current.title)(me, back, {})}</Suspense>
    </ItemChrome.Provider>
  )
}

/** Пункт по ключу — если он есть, виден этой роли и у него есть экран (или вкладки). */
function findItem(items: SettingsItem[], key: string | null | undefined, me: Me): SettingsItem | undefined {
  return items.find((i) => i.key === key && i.show(me) && (i.tabs || RENDER[i.key]))
}

/**
 * Раздел «Клиника» (#/clinic/<пункт>): пункты — подразделы в меню слева (на телефоне — лист из
 * «Клиника · Персонал ▾»). Без пункта в адресе — последний открытый или первый, как у других разделов.
 */
export function ClinicSection({ me }: { me: Me }) {
  const chosen = useSub('clinic')
  // Телефон, из «Ещё» без пункта в адресе — сначала список пунктов (layout/ItemsList)
  const listed = useItemsList('clinic')
  const visible = CLINIC_ITEMS.filter((i) => !i.hidden && i.show(me))
  // Старые #/clinic/shifts и /timeoff — тот же экран «Рабочего времени» (вид он берёт из адреса, settings/workViews):
  // один ключ экрана — переход между видами по адресу не пересоздаёт страницу
  const found = findItem(CLINIC_ITEMS, (chosen && CLINIC_ALIAS[chosen]) ?? chosen, me) ?? visible[0]
  if (listed) return <ItemsList page="clinic" title="Клиника" />
  if (!found) return null
  return <ItemScreen host="clinic" item={found} me={me} back={() => {}} />
}

/**
 * Пункты блока «Я» (#/me/…) и «Помощи» (#/help/…) внизу меню: открываются из их меню, «‹ Назад» —
 * туда, откуда открыли. Без пункта — «Мой профиль» и «Помощь и техподдержка».
 */
export function MineSection({ me, page, initialTicket }: { me: Me; page: 'me' | 'help'; initialTicket?: number }) {
  // Пункт — из адреса при каждой отрисовке (useItemOf, useSyncExternalStore), а не своим useState со слушателем hashchange:
  // скрытый раздел (Activity hidden) снимает эффекты, и переход «Я → Мой профиль» из другого раздела слушатель пропускал —
  // открывался прежний пункт («Оформление»), пока не перейдёшь в другой пункт и обратно (владелец, 2026-12-18)
  const current = useItemOf(page)
  const items = page === 'me' ? ME_ITEMS : HELP_ITEMS
  // Нет пункта в адресе или он не для этой роли (календарь без своего кресла) — пункт по умолчанию
  // Телефон, без пункта в адресе (#/help, #/me — значок «Помощь» и аватар в «Ещё») — страница-список пунктов (MineList)
  const list = useMedia('(max-width: 760px)') && !current && (page === 'me' || Boolean(me.doctor))
  const found = findItem(items, current, me) ?? findItem(items, page === 'me' ? 'profile' : 'support', me)
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [found?.key, list])
  if (list) return <MineList me={me} page={page} />
  if (!found) return null
  return <ItemScreen host={page} item={found} me={me} back={backFromMine} ticketId={initialTicket} />
}

/**
 * «Настройки» (#/settings/<пункт>) — с 2026-11-13 раздел с подразделами, как «Клиника»: весь список группами — в листе
 * «‹» и в панели у меню. С 2026-11-26 пункты — с вкладками (#/settings/<пункт>/<вкладка>, TabbedItem). Без пункта
 * в адресе (или пункт не для этой роли) — первый пункт роли, а на телефоне (из «Ещё», с 2026-12-10) — список пунктов
 * (layout/ItemsList); прежние пункты (#/settings/reminder) — вкладками своего пункта (SETTINGS_ALIAS). Остальное, что было здесь до 2026-11-10:
 * «Клиника» — раздел меню, своё — блок «Я» внизу меню, «Помощь» — внизу меню.
 */
export function SettingsPage({ me }: { me: Me }) {
  // Тот же источник, что у вкладок (Shell, lib/sub), — а не свой слушатель адреса: иначе вкладка и экран могли
  // разойтись (вкладка — выбранный пункт, экран — первый; 2026-11-13, лист «⌄» на iPhone)
  const current = useSub('settings')
  const listed = useItemsList('settings')
  // Прежний пункт, ставший вкладкой (запомненный последним до 2026-11-26), — его пункт на этой вкладке
  const merged = current ? SETTINGS_ALIAS[current] : undefined
  const items = SETTINGS_GROUPS.flatMap(([, list]) => list)
  const found = findItem(items, merged ?? current, me) ?? items.find((i) => !i.hidden && i.show(me) && (i.tabs || RENDER[i.key]))
  if (listed) return <ItemsList page="settings" title="Настройки" />
  if (!found) return null
  return <ItemScreen host="settings" item={found} me={me} back={() => {}} tab={merged ? current! : undefined} />
}

const EVERYWHERE_SITE = 'Выйти на всех устройствах? Закроются все входы на сайт Tish — на всех компьютерах и телефонах, '
  + 'через Telegram и по номеру, и здесь тоже. Пароль не меняется: войти снова можно как обычно.'

const EVERYWHERE_TELEGRAM = 'Выйти на всех устройствах? Закроются все входы на сайт Tish — на всех компьютерах и телефонах, '
  + 'через Telegram и по номеру. Здесь, в Telegram, Tish останется открытым.'

/**
 * Внизу «Моего профиля»: «Выйти» (только на сайте: в Telegram выходить не из чего; тот же — в блоке «Я»)
 * и «Выйти на всех устройствах» — гасит все входы на сайт этого человека; из Telegram тоже: забыли выйти
 * на компьютере клиники.
 */
function LogoutSection() {
  const [busy, setBusy] = useState(false)
  const inTelegram = Boolean(telegram())
  const everywhere = async () => {
    if (!await ask(inTelegram ? EVERYWHERE_TELEGRAM : EVERYWHERE_SITE)) return
    setBusy(true)
    try {
      await logoutEverywhere()
      if (inTelegram) await notify('Готово: все входы на сайт Tish закрыты.')
    } catch (e) {
      await notify(e instanceof Error ? e.message : 'Не получилось — попробуйте ещё раз')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="settings-group" aria-label="Выход">
      <h2>Выход</h2>
      <div className="card-block logout-actions">
        {!inTelegram && <button type="button" className="btn danger" onClick={() => void logout()}>Выйти</button>}
        <button type="button" className="btn danger" disabled={busy} onClick={() => void everywhere()}>Выйти на всех устройствах</button>
      </div>
    </section>
  )
}

/**
 * «Оформление»: тема, цвет программы и размер текста — сразу, на этом устройстве. Пункт блока «Я». С 2026-11-14 тема — три
 * карточки-образца (мини-экран светлой, тёмной и «как в системе» — половина на половину), выбранная — в рамке
 * акцента; размер — переключатель и живая строка-образец под ним. На компьютере — две карточки рядом, на телефоне —
 * столбиком (общая сетка пунктов, crm.css).
 */
const WA_APPS: [WaApp, string][] = [['any', 'Как в системе'], ['personal', 'WhatsApp'], ['business', 'Business']]

function AppearancePage({ title, onBack }: { title: string; onBack: () => void }) {
  const [theme, setTheme] = useState(themeChoice)
  const [accent, setAccent] = useState(accentChoice)
  const [size, setSize] = useState(textSize)
  const [sound, setSound] = useState(splashSound)
  const [notice, setNotice] = useState(noticeSound)
  const [festive, setFestive] = useState(() => !festiveHidden())
  const [v3, setV3] = useState(isUiV3)
  const [wa, setWa] = useState<WaApp>(getWaApp)
  const [visitLayout, setVisitLayoutState] = useVisitLayout()
  return (
    <div className="settings appearance-page">
      <SubHeader title={title} onBack={onBack}><span className="head-note">Сохраняется на этом устройстве</span></SubHeader>
      {/* Проба нового дизайна в стиле сайта /about (2026-12-16, lib/uiVersion.ts): только на этом устройстве */}
      <section className="settings-group" aria-label="Новый дизайн">
        <h2>Новый дизайн</h2>
        <div className="card-block">
          <label className="check"><input type="checkbox" checked={v3} onChange={(e) => { setUiV3(e.target.checked); setV3(e.target.checked) }} />
            Новый дизайн Tish</label>
          <p className="hint small">Ярче и живее, как наш сайт: градиентные кнопки, мягкие отсветы. Если привычнее прежний вид — снимите галочку: только на этом устройстве, вернуть можно здесь же.</p>
        </div>
      </section>
      <section className="settings-group" aria-label="Тема">
        <h2>Тема</h2>
        <div className="card-block">
          <div className="theme-cards" role="group" aria-label="Тема">
            {THEMES.map(([code, label]) => (
              <button key={code} type="button" className="theme-card" aria-pressed={theme === code}
                onClick={() => { setThemeChoice(code); setTheme(code) }}>
                <ThemeSample kind={code} />
                <span className="theme-card-label">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
      {/* «Цвет программы»: бирюзовый — по умолчанию (с 2026-12-10, как значок приложения), синий — как главная tish.kg. Образцы в своих цветах,
          а не в текущем (как «Цвет сайта» клиники): видно, что получится */}
      <section className="settings-group" aria-label="Цвет программы">
        <h2>Цвет программы</h2>
        <div className="card-block">
          <div className="accent-cards" role="group" aria-label="Цвет программы">
            {ACCENTS.map(([code, label]) => (
              <button key={code} type="button" className={`accent-card accent-${code}`} aria-pressed={accent === code}
                onClick={() => { setAccentChoice(code); setAccent(code) }}>
                <span className="accent-preview" aria-hidden="true">
                  <span className="accent-head"><i />Расписание</span>
                  <span className="accent-body">
                    <span className="accent-chip">Выбрано</span>
                    <span className="accent-btn">Записать</span>
                  </span>
                </span>
                <span className="accent-name">{label}</span>
              </button>
            ))}
          </div>
          <p className="hint small">Кнопки, выбранные вкладки, ссылки и диаграммы. Цвета статусов и зубов не меняются.</p>
        </div>
      </section>
      <section className="settings-group" aria-label="Размер текста">
        <h2>Размер текста</h2>
        <div className="card-block text-size">
          <div className="segments" role="group" aria-label="Размер текста">
            {TEXT_SIZES.map(([code, label]) => (
              <button key={code} type="button" aria-pressed={size === code} onClick={() => { setTextSize(code); setSize(code) }}>{label}</button>
            ))}
          </div>
          {/* Живой образец: тем же размером, что весь Tish после выбора (rem от <html data-text-size>) */}
          <div className="text-sample" aria-label="Образец текста">
            <strong>10:30 · Бурулай Тестова</strong>
            <span>Лечение кариеса · Кресло 1</span>
          </div>
        </div>
      </section>
      <section className="settings-group" aria-label="Звук заставки">
        <h2>Звук заставки</h2>
        <div className="card-block">
          <label className="check"><input type="checkbox" checked={sound} onChange={(e) => { setSplashSound(e.target.checked); setSound(e.target.checked) }} />
            «З-з-з» бормашины, когда открываете Tish</label>
          <p className="hint small">Телефон включает звук только после касания экрана — при первом открытии может промолчать.</p>
        </div>
      </section>
      <section className="settings-group" aria-label="Звук уведомлений">
        <h2>Звук уведомлений</h2>
        <div className="card-block">
          <label className="check"><input type="checkbox" checked={notice} onChange={(e) => { setNoticeSound(e.target.checked); setNotice(e.target.checked) }} />
            Короткое «вжж» бормашины, когда приходит новое: запись, заявка, вопрос пациента</label>
          <button type="button" className="btn small" onClick={playNotice} disabled={!notice}>▶ Послушать</button>
          <p className="hint small">Звучит, пока Tish открыт. Пуш на телефоне звучит звуком телефона — его меняют в настройках телефона.</p>
        </div>
      </section>
      {/* Новогоднее оформление (2026-12-09): скрыть только у себя — на этом устройстве; для всей клиники — «О клинике» */}
      <section className="settings-group" aria-label="Новогоднее оформление">
        <h2>Новогоднее оформление</h2>
        <div className="card-block">
          <label className="check"><input type="checkbox" checked={festive} onChange={(e) => { setFestiveHidden(!e.target.checked); setFestive(e.target.checked) }} />
            Новогодний узор с 1 декабря по 10 января</label>
          <p className="hint small">Только на этом устройстве. Выключить для всей клиники может руководитель: «Клиника → О клинике».</p>
        </div>
      </section>
      {/* Два WhatsApp на телефоне (обычный и Business) — какой открывать для напоминаний и сообщений; только Android */}
      {isAndroid() && (
        <section className="settings-group" aria-label="WhatsApp на этом телефоне">
          <h2>WhatsApp на этом телефоне</h2>
          <div className="card-block">
            <div className="segments" role="group" aria-label="Какой WhatsApp открывать">
              {WA_APPS.map(([code, label]) => (
                <button key={code} type="button" aria-pressed={wa === code} onClick={() => { setWaApp(code); setWa(code) }}>{label}</button>
              ))}
            </div>
            <p className="hint small">Если на телефоне и WhatsApp, и WhatsApp Business: напоминания и сообщения пациентам откроются в выбранном.
              Сообщение уходит с номера того приложения, в котором вы его отправили.</p>
          </div>
        </section>
      )}
      {/* «Карточка приёма: всё сразу / по шагам» (2026-12-09, BACKLOG «Удобство как у DentApp», п. 1) — у каждого своё,
          на этом устройстве; по умолчанию «всё сразу» — у тех, кто не переключал, ничего не меняется */}
      <section className="settings-group" aria-label="Карточка приёма">
        <h2>Карточка приёма</h2>
        <div className="card-block">
          <div className="segments" role="group" aria-label="Карточка приёма">
            {VISIT_LAYOUTS.map(([code, label]) => (
              <button key={code} type="button" aria-pressed={visitLayout === code} onClick={() => setVisitLayoutState(code)}>{label}</button>
            ))}
          </div>
          <p className="hint small">По шагам — приём ведёт полоска «Анамнез → Осмотр → Зубы → Услуги → Итог»: на шаге только его блоки,
            внизу «Дальше ›» — сохранит и откроет следующий шаг. На «Итоге» — «Приём состоялся».</p>
        </div>
      </section>
      {/* «Чем красить запись» в расписании — тот же выбор, что строкой под сеткой «Дня» (на телефоне — только здесь) */}
      <section className="settings-group" aria-label="Расписание: чем красить запись">
        <h2>Расписание: чем красить запись</h2>
        <div className="card-block">
          <PaintSwitch />
          <p className="hint small">Статус — как обычно (заявка синяя, подтвердил зелёная…). Врач — цветом врача, удобно на общем экране.
            Услуга — цветом раздела прайса: терапия, хирургия, ортодонтия… Статус всё равно виден словом, а непрочные записи — штриховкой.</p>
        </div>
      </section>
    </div>
  )
}

/** Мини-экран темы: меню слева, строка-заголовок и две «карточки». «Как в системе» — светлая и тёмная пополам. */
function ThemeSample({ kind }: { kind: string }) {
  return (
    <span className={`theme-sample ${kind}`} aria-hidden="true">
      <span className={`ts-half ${kind === 'dark' ? 'ts-dark' : 'ts-light'}`}><i className="ts-rail" /><i className="ts-head" /><i className="ts-card" /><i className="ts-card short" /></span>
      {kind === 'auto' && <span className="ts-half ts-dark"><i className="ts-rail" /><i className="ts-head" /><i className="ts-card" /><i className="ts-card short" /></span>}
    </span>
  )
}
