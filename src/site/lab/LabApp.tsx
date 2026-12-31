import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { ConfirmHost } from '../../layout/Confirm'
import { Loading } from '../../layout/Loading'
import { ask } from '../../lib/confirm'
import { nav } from '../../lib/outLinks'
import { formatPhone, todayIn } from '../../lib/time'
import { whatsappUrl } from '../../lib/texts'
import type { LinkLang } from '../linkPage'
import { patchJson, sendSite } from '../web'
import { aboutTabs, isAbout } from './labAbout'
import { appText } from './labAppTexts'
import { LabOrb } from './LabAskButton'
import { LabBell } from './LabBell'
import { LabClinicPage } from './LabClinicPage'
import { LabClinics } from './LabClinics'
import { LabCommunity } from './LabCommunity'
import { communityText } from './labCommunityTexts'
import { LabContext, useLab, type Act, type LabContextValue, type Toast } from './labContext'
import { allWorks, holds, isLab, making, orderPath, rightsOf, unfinished, whenOf, withStage, type LabData, type Work } from './labData'
import { finishStages } from './labFinish'
import { OwnBlank, TishBlank } from './LabBlank'
import { LabHelp } from './LabHelp'
import { LabHome } from './LabHome'
import { LabIcon } from './LabIcon'
import { LabInstallNote } from './LabInstall'
import { LabMoney } from './LabMoney'
import { LabMore } from './LabMore'
import { helpText } from './labHelpTexts'
import { LabMyPage } from './LabMyPage'
import { LabNav, LabTabs, type NavItem } from './LabNav'
import { LabNewOrder, OwnOrderPage } from './LabOwnOrder'
import { LabOrders } from './LabOrders'
import { orderMessage, ownText, type OwnStatus } from './labOwnTexts'
import { LabPricePage } from './LabPricePage'
import { LabPrices } from './LabPrices'
import { labRoute, type LabRoute } from './labRoute'
import { LabReports } from './LabReports'
import { LabScanned } from './LabScanned'
import { LabSettings } from './LabSettings'
import { LabStock } from './LabStock'
import { stockDraftOf } from './labStockDraft'
import { stockText } from './labStockTexts'
import { LabEarned } from './LabEarned'
import { LabTaskPage } from './LabTaskPage'
import { LabTasks } from './LabTasks'
import { LabTeam, TechPage } from './LabTeam'
import { LabTools } from './LabTools'
import { toolText } from './labToolTexts'
import { TishOrderPage } from './LabTishOrder'
import { LabWall } from './LabWall'
import { useLabChannels } from './useLabChannels'

const TOAST_MS = 7000

/** Откуда команда Tish заходит в кабинеты — туда и возвращается. */
const PLATFORM_LABS = '/#/platform/labs'

// Разбор фраз и голос нужны, только когда спросили
const LabAsk = lazy(() => import('./LabAsk').then((m) => ({ default: m.LabAsk })))
// Сайт лаборатории — со своими стилями и шрифтом: в кабинете нужен, только когда открыли предпросмотр
const LabPagePreview = lazy(() => import('./LabPagePreview').then((m) => ({ default: m.LabPagePreview })))

/**
 * Кабинет лаборатории — приложение, а не страница (владелец, 2026-12-26: «у лаборатории должен быть сайт как у клиник»): меню
 * слева на компьютере и снизу на телефоне — в том же порядке, что у клиник: «Сегодня», «Заказы», «Клиники», «Касса», «Склад»,
 * «О лаборатории» (сайт, персонал, прайс), внизу — «Помощь» и «Я».
 * Разделы — адресами «#/…» (labRoute), данные — одним снимком (useLabSession): экраны считают из него сами.
 */
export function LabApp({ lang, onLang, data, offline, load, patch, onLogout }: {
  lang: LinkLang; onLang: (lang: LinkLang) => void; data: LabData; offline: boolean
  load: () => Promise<void>; patch: (change: (data: LabData) => LabData) => void; onLogout: () => Promise<boolean>
}) {
  const tr = useMemo(() => appText(lang), [lang])
  const [hash, setHash] = useState(window.location.hash)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [kept] = useState(() => new Map<string, unknown>())
  // n — каждое открытие новое окно: второй вопрос с полосы не остаётся с ответом первого
  const [asking, setAsking] = useState<{ q?: string; n: number } | null>(null)
  const [channels, reloadChannels] = useLabChannels()
  const askAltron = useCallback((q?: string) => setAsking((was) => ({ q, n: (was?.n ?? 0) + 1 })), [])
  const route = labRoute(hash)
  const today = todayIn()
  const lab = isLab(data.cabinet)
  const can = rightsOf(data.cabinet)
  const works = useMemo(() => allWorks(data.cabinet, data.own), [data.cabinet, data.own])

  useScroll(hash)
  useEffect(() => {
    const changed = () => setHash(window.location.hash)
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  const go = useCallback((to: string, replace = false) => {
    if (replace) {
      window.history.replaceState(window.history.state, '', to)
      setHash(to)
    } else window.location.hash = to
  }, [])
  const fail = (status: number, detail?: string) => setToast({ bad: true, text: status === 0 ? tr('noData') : detail ?? tr('failed') })
  const act: Act = async (run) => {
    setBusy(true)
    // Прошлое «Написать клинике» — про состояние, которое сейчас меняют
    setToast(null)
    const { status, problem } = await run()
    const ok = status >= 200 && status < 300
    if (ok) await load()
    setBusy(false)
    if (!ok) fail(status, problem?.errors?.[0]?.message ?? problem?.detail)
    return ok
  }
  /** Сразу показать новое состояние; сервер отказал — вернуть как было и сказать почему. */
  const move = async (w: Work, stage: OwnStatus, told = false): Promise<boolean> => {
    if (w.stage === stage && !told) return true
    patch((d) => withStage(d, w, stage))
    const { status, problem } = w.own ? await patchJson(`/web/l/own/orders/${w.own.id}/status`, { status: stage, told }) : await sendSite('POST', `/web/l/my/${w.labId}/${w.number}/status`, { status: stage })
    const ok = status >= 200 && status < 300
    const client = w.own && data.own.clients.find((c) => c.id === w.own!.clientId)
    if (ok) {
      if (unfinished(w, stage)) await finishStages(lang, orderPath(w))
      setToast({
        text: tr('moved', { n: w.number, status: ownText(lang)(stage) }),
        // Состояние сменили без сообщения (доска, шаги) — предложить написать клинике
        action: w.own && client && !told && stage !== 'IN_WORK' ? { label: tr('tell'), href: whatsappUrl(client.phone, orderMessage(lang, data.own.labName ?? '', w.own, stage, client.url, !client.inTish)), told: () => void move({ ...w, stage }, stage, true) } : undefined,
      })
    } else {
      if (w.stage !== 'NEW') patch((d) => withStage(d, w, w.stage as OwnStatus))
      fail(status, problem?.errors?.[0]?.message ?? problem?.detail)
    }
    await load()
    return ok
  }
  const value: LabContextValue = { lang, tr, data, works, lab, can, today, busy, reload: load, act, move, toast: setToast, go, channels, reloadChannels, ask: askAltron, kept }

  const { support } = data.cabinet
  /** Команда Tish уходит из чужого кабинета: вход самой лаборатории в этом браузере не трогаем, поэтому и не спрашиваем. */
  const leave = async () => {
    setBusy(true)
    const { status, problem } = await sendSite('DELETE', '/web/l/login')
    if (status === 204) return nav.go(PLATFORM_LABS)
    setBusy(false)
    fail(status, problem?.detail)
  }
  const logout = () => support ? void leave() : void ask(tr('logoutAsk'), { ok: tr('logout'), cancel: tr('cancel'), danger: false }).then(async (yes) => {
    if (yes && !await onLogout()) fail(0)
  })
  const late = works.filter((w) => making(w) && whenOf(w.dueOn, today) === 'late').length
  const fresh = data.mine?.tasks.filter((t) => t.live && t.status === 'NEW' && !t.waiting).length ?? 0
  const proposed = data.techs.reduce((n, t) => n + t.proposed, 0)
  const items: NavItem[] = [
    ...(lab ? [
      { page: 'home', tone: 'home', label: tr('home') },
      { page: 'orders', tone: 'orders', label: tr('orders'), badge: late, bad: true },
    ] as const : []),
    ...(data.cabinet.technician ? [{ page: 'mine', tone: 'mine', label: tr('mine'), short: tr('mineShort'), badge: fresh }] as const : []),
    ...(lab ? [
      { page: 'clinics', tone: 'clinics', label: tr('clinics') },
      ...(can.money ? [{ page: 'money', tone: 'money', label: tr('money') }] as const : []),
    ] as const : []),
    ...(data.cabinet.technician || data.cabinet.paid ? [{ page: 'earned', tone: 'money', label: tr('earned'), short: tr('earnedShort') }] as const : []),
    ...(lab ? [{ page: 'stock', tone: 'stock', label: stockText(lang)('title'), badge: data.own.stockLow ?? 0 }] as const : []),
    { page: 'tools', tone: 'prices', label: toolText(lang)('title') },
    ...(lab ? [{ page: 'about', tone: 'page', label: tr('aboutLab'), badge: proposed }] as const : []),
    { page: 'community', tone: 'team', label: communityText(lang)('title'), badge: channels.reduce((n, c) => n + c.unread, 0) },
    { page: 'help', tone: 'mine', label: helpText(lang)('title'), foot: true },
    { page: 'settings', tone: 'settings', label: tr('settings'), foot: true },
  ]
  // Кто вошёл: у лаборатории — её название, у техника — он сам и где работает
  const tech = !lab && data.cabinet.technician ? data.mine : null
  const name = tech?.name ?? data.own.labName ?? data.cabinet.clinics[0]?.board.labName ?? tr('title')
  const about = tech?.labs.join(', ') || formatPhone(data.cabinet.labPhone)
  // Номер подтверждён, а работы ещё нет ни своей, ни чужой: всё равно показываем кабинет лаборатории с первыми шагами
  const inMenu = items.some((i) => i.page === route.page)
  const tabs = aboutTabs(can)
  const closed = lab && (route.page === 'reports' ? !can.money : isAbout(route.page) ? !tabs.includes(route.page) : (route.page === 'money' || route.page === 'earned') && !inMenu)
  const page = closed ? 'home' : !lab && (route.page === 'home' || !inMenu && route.page !== 'more' && route.page !== 'bell' && !(route.page === 'orders' && route.kind)) ? data.cabinet.technician ? 'mine' : 'home'
    // «О лаборатории» — сразу вкладка: просят согласовать цену — «Персонал», иначе первая
    : route.page === 'about' ? proposed > 0 ? 'team' : tabs[0]! : route.page
  if (lab && page === 'page' && route.kind === 'preview') {
    return <LabContext.Provider value={value}><Suspense fallback={<Loading className="site-message" />}><LabPagePreview /></Suspense></LabContext.Provider>
  }
  if (lab && page === 'wall') return <LabContext.Provider value={value}><LabWall offline={offline} /></LabContext.Provider>
  // Другой адрес — другой экран с начала. «Сообщество» — один экран на все темы: недописанное ждёт, список тем не мигает
  const screen = page === 'community' ? page : `${page}/${route.kind ?? ''}/${route.id ?? ''}/${route.number ?? ''}${route.edit ? '/edit' : route.blank ? '/blank' : route.prices ? '/prices' : ''}`
  // Внутренние страницы раздела — без своего пункта меню
  const at = page === 'reports' ? 'money' : isAbout(page) ? 'about' : page
  return (
    <LabContext.Provider value={value}>
      <div className="lab-app">
        <LabNav items={items} page={at} name={name} about={about} add={lab || !data.cabinet.technician ? tr('add') : undefined} />
        <main className="lab-main">
          {offline && <p className="lab-offline" role="status">{tr('offline')}</p>}
          {!support && (page === 'home' || page === 'mine' && route.id == null) && <LabInstallNote />}
          <Screen key={screen} route={{ ...route, page }} items={items} name={name} about={about} onLogout={logout} onLang={onLang} />
        </main>
        <LabTabs items={items} page={at} badge={proposed > 0} />
        {toast && (
          <div className={toast.bad ? 'lab-toast is-bad' : 'lab-toast'} role={toast.bad ? 'alert' : 'status'}>
            <span>{toast.text}</span>
            {toast.action && <a className="btn small" href={toast.action.href} target="_blank" rel="noopener noreferrer" onClick={() => { toast.action?.told?.(); setToast(null) }}><LabIcon name="whatsapp" size={17} />{toast.action.label}</a>}
            {toast.undo && <button type="button" className="btn small" onClick={() => { toast.undo?.run(); setToast(null) }}>{toast.undo.label}</button>}
            <button type="button" className="lab-toast-close" aria-label={tr('close')} onClick={() => setToast(null)}><LabIcon name="close" size={18} /></button>
          </div>
        )}
        {page !== 'community' && <LabOrb corner />}
        {asking && <Suspense><LabAsk key={asking.n} first={asking.q} onClose={() => setAsking(null)} /></Suspense>}
        <ConfirmHost />
      </div>
    </LabContext.Provider>
  )
}

function Screen({ route, items, name, about, onLogout, onLang }: { route: LabRoute; items: NavItem[]; name: string; about: string; onLogout: () => void; onLang: (lang: LinkLang) => void }) {
  const { data } = useLab()
  switch (route.page) {
    case 'orders':
      if (route.kind === 'new') return <LabNewOrder query={route.query} />
      if (route.kind != null && data.cabinet.technician && !holds(data, route)) return <LabScanned route={route} />
      if (route.kind === 'own' && route.id != null) return route.blank ? <OwnBlank id={route.id} /> : <OwnOrderPage id={route.id} edit={route.edit ?? false} />
      if (route.kind === 'tish' && route.id != null && route.number != null) return route.blank ? <TishBlank labId={route.id} number={route.number} /> : <TishOrderPage labId={route.id} number={route.number} />
      return <LabOrders query={route.query} />
    case 'clinics': return route.id != null && (route.kind === 'own' || route.kind === 'tish') ? <LabClinicPage kind={route.kind} id={route.id} prices={route.prices && rightsOf(data.cabinet).money} pay={Number(route.query.get('pay')) || undefined} /> : <LabClinics />
    case 'team': return route.id == null ? <LabTeam /> : <TechPage id={route.id} />
    case 'money': return <LabMoney />
    case 'reports': return <LabReports />
    case 'stock': return <LabStock key={route.query.toString()} selling={route.query.has('sell')} draft={stockDraftOf(route.query)} />
    case 'tools': return <LabTools />
    case 'prices': return route.id == null ? <LabPrices /> : <LabPricePage id={route.id} />
    case 'page': return <LabMyPage />
    case 'mine': return route.id == null ? <LabTasks /> : <LabTaskPage id={route.id} />
    case 'earned': return <LabEarned />
    case 'settings': return <LabSettings name={name} install={route.query.has('install')} onLogout={onLogout} onLang={onLang} />
    case 'community': return <LabCommunity id={route.id} />
    case 'bell': return <LabBell />
    case 'help': return <LabHelp id={route.id} />
    case 'more': return <LabMore items={items} name={name} about={about} />
    default: return <LabHome />
  }
}

/** Новый экран — сверху; вернулись «Назад» — туда, где были в списке. Фильтр меняет адрес без перехода — место то же. */
function useScroll(hash: string) {
  const places = useRef(new Map<string, number>())
  const forward = useRef(false)
  const shown = useRef(hash)
  useEffect(() => {
    const was = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    const remember = () => { places.current.set(shown.current, window.scrollY) }
    const clicked = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.('a[href^="#/"]')) forward.current = true }
    window.addEventListener('scroll', remember, { passive: true })
    document.addEventListener('click', clicked, true)
    return () => {
      window.history.scrollRestoration = was
      window.removeEventListener('scroll', remember)
      document.removeEventListener('click', clicked, true)
    }
  }, [])
  useLayoutEffect(() => {
    if (shown.current === hash) return
    const path = (h: string) => h.split('?')[0]
    const same = path(shown.current) === path(hash)
    shown.current = hash
    if (same) return
    window.scrollTo(0, forward.current ? 0 : places.current.get(hash) ?? 0)
    forward.current = false
  }, [hash])
}
