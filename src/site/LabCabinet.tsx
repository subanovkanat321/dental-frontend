import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { formatPhone } from '../lib/time'
import { LabRows, type LabRow } from './LabBoard'
import { LabOrder } from './LabOrderPage'
import { LabOwn } from './LabOwn'
import { ownText, workLine } from './labOwnTexts'
import { LabUrgent, type UrgentItem } from './LabUrgent'
import { LabTasks } from './LabTasks'
import { LabTeam } from './LabTeam'
import { teamText } from './labTeamTexts'
import { LangSwitch } from './LangSwitch'
import { translator, type LinkLang } from './linkPage'
import { getJson, sendSite, useSiteLang } from './web'

type Cabinet = Schemas['LabLinkViewsCabinet']
type Own = Schemas['LabClientViewsOwn']
type Login = Schemas['LabLinkViewsLogin']
type Tab = 'orders' | 'own' | 'team' | 'mine'
type Row = LabRow & { path: string }

/** Как часто спрашиваем, поделился ли техник номером в боте. */
const POLL_MS = 2500

const TEXTS = {
  ru: {
    title: 'Кабинет лаборатории', lead: 'Все заказы клиник — в одном месте: что в работе, что срочно, кто не заплатил. «Готово» — и сообщение клинике уже набрано в вашем WhatsApp. Бесплатно.',
    login: 'Войти по номеру', how: 'Номер подтвердит Telegram: бот Tish попросит нажать «Войти с моим номером». Пароля и SMS нет.',
    register: 'Регистрация лаборатории', registerTitle: 'Регистрация лаборатории', labName: 'Название лаборатории',
    labNameHint: 'Так вы будете подписаны в сообщениях клиникам. Работаете один — напишите своё имя.',
    registerGo: 'Продолжить — подтвердить номер', back: 'Назад',
    already: '«Войти» — если уже регистрировались, вас добавил руководитель лаборатории или клиника указала ваш номер. Впервые и ведёте свою лабораторию — «Регистрация лаборатории».',
    perks: ['Заказы всех клиник в одном списке: сроки, срочное, переделки.', 'Кто сколько должен и что оплачено.', 'Техники: кому какая работа и сколько начислено.'],
    steps: ['Назовите лабораторию.', 'Подтвердите номер в Telegram — одна кнопка.', 'Кабинет открыт: запишите первый заказ.'],
    waiting: 'Ждём подтверждения в Telegram', waitingHint: 'Откройте бота, нажмите «Запустить», затем «Войти с моим номером» — и вернитесь сюда.',
    open: 'Открыть Telegram', cancel: 'Отмена', expired: 'Время вышло — войдите ещё раз.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    orders: 'Наряды клиник', phone: 'Вы вошли по номеру {phone}', logout: 'Выйти', refresh: 'Обновить',
    tasksOn: 'О новых заданиях бот пишет вам в Telegram.', newsOn: 'О новых нарядах бот пишет вам в Telegram.', newsOff: 'Уведомления в Telegram выключены.', turnOff: 'Выключить', turnOn: 'Включить',
    failed: 'Не получилось — попробуйте ещё раз.',
    none: 'Клиника уже работает в Tish? Попросите указать там ваш номер {phone}: «Лаборатория» → «Лаборатории» — её наряды придут сюда сами.',
    privacy: 'Данных пациентов здесь нет — только номера нарядов.',
  },
  ky: {
    title: 'Лаборатория кабинети', lead: 'Клиникалардын бардык заказдары бир жерде: эмне иштелүүдө, эмне шашылыш, ким төлөй элек. «Даяр» десеңиз — клиникага билдирүү WhatsApp’ыңызда даяр турат. Акысыз.',
    login: 'Номер менен кирүү', how: 'Номерди Telegram ырастайт: Tish боту «Номерим менен кирүү» баскычын басууну суранат. Сырсөз жана SMS жок.',
    register: 'Лабораторияны каттоо', registerTitle: 'Лабораторияны каттоо', labName: 'Лабораториянын аталышы',
    labNameHint: 'Клиникаларга билдирүүлөрдө ушундай кол коёсуз. Жалгыз иштесеңиз — атыңызды жазыңыз.',
    registerGo: 'Улантуу — номерди ырастоо', back: 'Артка',
    already: '«Кирүү» — мурда катталган болсоңуз, сизди лабораториянын жетекчиси кошсо же клиника номериңизди көрсөтсө. Биринчи жолу жана өз лабораторияңызды жүргүзсөңүз — «Лабораторияны каттоо».',
    perks: ['Бардык клиникалардын заказдары бир тизмеде: мөөнөттөр, шашылыш, кайра жасоо.', 'Ким канча карыз жана эмне төлөндү.', 'Техниктер: кимде кайсы жумуш жана канча эсептелди.'],
    steps: ['Лабораторияны атаңыз.', 'Номерди Telegramда ырастаңыз — бир баскыч.', 'Кабинет ачык: биринчи заказды жазыңыз.'],
    waiting: 'Telegramдагы ырастоону күтүп жатабыз', waitingHint: 'Ботту ачып, «Баштоо», андан кийин «Номерим менен кирүү» басыңыз — жана бул жерге кайтыңыз.',
    open: 'Telegram ачуу', cancel: 'Жокко чыгаруу', expired: 'Убакыт бүттү — кайра кириңиз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    orders: 'Клиникалардын наряддары', phone: 'Сиз {phone} номери менен кирдиңиз', logout: 'Чыгуу', refresh: 'Жаңылоо',
    tasksOn: 'Жаңы иштер жөнүндө бот сизге Telegramга жазат.', newsOn: 'Жаңы наряддар жөнүндө бот сизге Telegramга жазат.', newsOff: 'Telegramдагы билдирүүлөр өчүрүлгөн.', turnOff: 'Өчүрүү', turnOn: 'Күйгүзүү',
    failed: 'Болбой калды — кайра аракет кылыңыз.',
    none: 'Клиника Tishте иштейби? Ал жерде {phone} номериңизди көрсөтүүнү сураныңыз: «Лаборатория» → «Лаборатории» — наряддары бул жерге өзү келет.',
    privacy: 'Бул жерде бейтаптардын маалыматы жок — наряддын номери гана.',
  },
} as const

type ListKey = 'perks' | 'steps'
const t = (lang: LinkLang) => translator<Exclude<keyof (typeof TEXTS)['ru'], ListKey>>(TEXTS, lang)

/** Название лаборатории — не длиннее (как на сервере, LabLogins.NAME_MAX). */
const NAME_MAX = 80

/** Ссылка «Регистрация лаборатории» с других страниц (/l?new=1): форма открыта сразу. */
function cameToRegister(): boolean {
  return new URLSearchParams(window.location.search).has('new')
}

type View = { kind: 'loading' } | { kind: 'login'; note?: 'expired' | 'offline'; text?: string } | { kind: 'waiting'; link: string } | { kind: 'ok'; data: Cabinet }

/**
 * Кабинет лаборатории — /l без секрета (V547 бэкенда): вход по номеру, который подтверждает Telegram, и наряды всех клиник, где
 * указан этот номер, — вместе, по сроку. Вход — HttpOnly-cookie только для /web/l; номер в адрес и localStorage не пишем.
 * <p>
 * «Регистрация лаборатории» (V560, владелец 2026-12-25: «как клиники, техники будут регистрироваться и открывать свой
 * кабинет») — тот же вход, только сначала спрашиваем название: оно уходит с началом входа и становится названием лаборатории,
 * когда номер подтверждён. Кто уже зарегистрирован, просто входит.
 */
export function LabCabinet() {
  const [lang, setLang] = useSiteLang()
  const tr = t(lang)
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Row | null>(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab | null>(null)
  const [own, setOwn] = useState<Own | null>(null)
  // Какой свой заказ открыть, перейдя из «Срочного» на вкладке нарядов
  const [start, setStart] = useState<number>()
  // «Обновить» перечитывает и открытую вкладку: у «Техников» и «Моих заданий» данные свои
  const [fresh, setFresh] = useState(0)
  // Форма регистрации: открыта (пришли по ссылке «Регистрация лаборатории» или нажали кнопку) и что в ней написано
  const [signup, setSignup] = useState(cameToRegister)
  const [labName, setLabName] = useState('')

  useEffect(() => { if (!open) document.title = `${tr('title')} — Tish` }, [open, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    const [{ status, data }, mine] = await Promise.all([getJson<Cabinet>('/web/l/my'), getJson<Own>('/web/l/own')])
    if (mine.data) setOwn(mine.data)
    setView((was) => data ? { kind: 'ok', data } : status === 0 && was.kind === 'ok' ? was : { kind: 'login', note: status === 0 ? 'offline' : undefined })
  }, [])

  /** Спросить сервер, вошли ли; wasWaiting — ждали кнопку, и вход пропал: время вышло. */
  const check = useCallback((wasWaiting: boolean) => getJson<Login>('/web/l/login').then(({ status, data }) => {
    if (data?.state === 'done') return load()
    if (data?.state === 'waiting' && data.link) return setView({ kind: 'waiting', link: data.link })
    if (wasWaiting && !data) return
    setView({ kind: 'login', note: status === 0 ? 'offline' : wasWaiting ? 'expired' : undefined })
  }), [load])

  useEffect(() => { void check(false) }, [check])

  const waiting = view.kind === 'waiting'
  useEffect(() => {
    if (!waiting) return
    const poll = () => void check(true)
    const timer = setInterval(poll, POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') poll() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [waiting, check])

  /** @param name регистрация: название лаборатории; без него — обычный вход */
  const login = async (name?: string) => {
    setBusy(true)
    const { status, data, problem } = await sendSite<Login>('POST', '/web/l/login', name ? { labName: name } satisfies Schemas['LabLinkViewsLoginStart'] : undefined)
    setBusy(false)
    if (data?.link) return setView({ kind: 'waiting', link: data.link })
    setView({ kind: 'login', note: 'offline', text: status === 0 ? undefined : problem?.errors?.[0]?.message ?? problem?.detail })
  }
  const logout = async () => {
    setBusy(true)
    const { status } = await sendSite('DELETE', '/web/l/login')
    setBusy(false)
    // Без связи вход на сервере остался — не делаем вид, что вышли
    if (status === 204) {
      // Вышли из кабинета — встречаем входом, а не формой регистрации; отменили ожидание — возвращаем туда, откуда начали
      if (view.kind === 'ok') setSignup(false)
      setView({ kind: 'login' })
    } else if (view.kind === 'waiting') setView({ kind: 'login', note: 'offline' })
  }
  /** Уведомления бота о нарядах (V549): показываем новое состояние только после ответа сервера. */
  const setNews = async (on: boolean) => {
    setBusy(true)
    const { status } = await sendSite(on ? 'POST' : 'DELETE', '/web/l/notify')
    setBusy(false)
    setFailed(status !== 204)
    if (status === 204) await load()
  }
  const show = (row: Row | null) => {
    setOpen(row)
    window.scrollTo(0, 0)
    if (!row) void load()
  }

  if (open) return <LabOrder key={open.key} path={open.path} onBack={() => show(null)} team={() => { setTab('team'); show(null) }} />
  const rows: Row[] = view.kind !== 'ok' ? [] : view.data.clinics.flatMap(({ labId, board }) =>
    board.orders.map((order) => ({ key: `${labId}-${order.number}`, order, clinic: board.clinicName, path: `/web/l/my/${labId}/${order.number}` })))
    .sort((a, b) => (a.order.dueOn ?? '9999').localeCompare(b.order.dueOn ?? '9999'))

  // Вкладки — только нужные. «Мои клиники» — у всех: ими кабинет полезен и тому, кого ни одна клиника Tish ещё не указала
  const cabinet = view.kind === 'ok' ? view.data : null
  const lab = cabinet != null && (cabinet.clinics.length > 0 || cabinet.team)
  const tabs: Tab[] = [...(lab && cabinet.clinics.length > 0 ? ['orders'] as const : []), ...(cabinet?.technician && !lab ? ['mine'] as const : []), 'own',
    ...(lab ? ['team'] as const : []), ...(cabinet?.technician && lab ? ['mine'] as const : [])]
  const shown: Tab = tab && tabs.includes(tab) ? tab : tabs[0] === 'orders' && rows.length === 0 ? 'own' : tabs[0]!
  const pick = (x: Tab, order?: number) => {
    setStart(order)
    setTab(x)
  }
  const waitingRows = rows.filter((r) => !r.order.received && r.order.dueOn && r.order.status !== 'DONE' && r.order.status !== 'SHIPPED')
  const waitingOwn = (own?.orders ?? []).filter((o) => o.dueOn && o.status !== 'DONE' && o.status !== 'SHIPPED')
  /** «Срочное» — когда списков два или он длинный: иначе то же самое видно строкой ниже. */
  const urgent = (openOwn: (id: number) => void) => {
    if (!(waitingRows.length > 0 && waitingOwn.length > 0) && waitingRows.length + waitingOwn.length <= 5) return null
    const items: UrgentItem[] = [
      ...waitingRows.map((r) => ({ key: r.key, number: r.order.number, clinic: r.clinic ?? '', work: [r.order.work, r.order.shade].filter(Boolean).join(' · '), dueOn: r.order.dueOn!, open: () => show(r) })),
      ...waitingOwn.map((o) => ({ key: `own-${o.id}`, number: o.number, clinic: own?.clients.find((c) => c.id === o.clientId)?.name ?? '', work: workLine(o), dueOn: o.dueOn!, open: () => openOwn(o.id) })),
    ]
    return <LabUrgent lang={lang} items={items} />
  }
  const teamTr = teamText(lang)
  const tabLabels = { orders: teamTr('tabOrders'), own: ownText(lang)('tab'), team: teamTr('tabTeam'), mine: teamTr('tabMine') }

  return (
    <main className={view.kind === 'ok' ? 'site-page supplier-order lab-order lab-wide' : 'site-page supplier-order lab-order lab-wide lab-entry'}>
      <LangSwitch lang={lang} onChange={setLang} />
      {view.kind === 'loading' && <p className="hint">…</p>}
      {view.kind === 'login' && !signup && (
        <>
          <header className="supplier-head"><h1>{tr('title')}</h1></header>
          <section className="supplier-card">
            <p>{tr('lead')}</p>
            <ul className="lab-perks">{TEXTS[lang].perks.map((x) => <li key={x}>{x}</li>)}</ul>
            {view.note && <p className="error" role="alert">{view.text ?? tr(view.note)}</p>}
            {/* Две кнопки одного размера. Главная — «Войти»: на /l без «?new» приходят те, кого позвали (техника добавил
                руководитель, номер указала клиника) или кто уже регистрировался; новая лаборатория приходит по ссылке
                «Регистрация лаборатории» с сайта — сразу в форму */}
            <div className="lab-enter">
              <button type="button" className="btn primary" disabled={busy} onClick={() => void login()}>{tr('login')}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => setSignup(true)}>{tr('register')}</button>
            </div>
            <p className="hint small">{tr('already')}</p>
            <p className="hint small">{tr('how')}</p>
          </section>
          <p className="hint small">{tr('privacy')}</p>
        </>
      )}
      {view.kind === 'login' && signup && (
        <>
          <header className="supplier-head"><h1>{tr('registerTitle')}</h1></header>
          <form className="supplier-card lab-register" onSubmit={(e) => { e.preventDefault(); if (labName.trim()) void login(labName.trim()) }}>
            <ol className="lab-steps">{TEXTS[lang].steps.map((x) => <li key={x}>{x}</li>)}</ol>
            <label className="field">
              <span>{tr('labName')}</span>
              {/* 16px и высота под палец — как у остальных полей кабинета; длину проверяет и сервер */}
              <input value={labName} maxLength={NAME_MAX} autoComplete="organization" enterKeyHint="go" required
                onChange={(e) => setLabName(e.target.value)} />
            </label>
            <p className="hint small">{tr('labNameHint')}</p>
            {view.note && <p className="error" role="alert">{view.text ?? tr(view.note)}</p>}
            <div className="lab-enter">
              <button type="submit" className="btn primary" disabled={busy || !labName.trim()}>{tr('registerGo')}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => setSignup(false)}>{tr('back')}</button>
            </div>
            <p className="hint small">{tr('how')}</p>
          </form>
          <p className="hint small">{tr('privacy')}</p>
        </>
      )}
      {view.kind === 'waiting' && (
        <section className="supplier-card" role="status">
          <h1>{tr('waiting')}</h1>
          <p>{tr('waitingHint')}</p>
          <a className="btn primary" href={view.link} target="_blank" rel="noopener noreferrer">{tr('open')}</a>
          <button type="button" className="btn" disabled={busy} onClick={() => void logout()}>{tr('cancel')}</button>
        </section>
      )}
      {view.kind === 'ok' && (
        <>
          <header className="supplier-head">
            <h1>{shown === 'orders' ? tr('orders') : tabLabels[shown]}</h1>
            {/* Название — из регистрации (или с первого заказа): видно, чей это кабинет */}
            <p className="hint">{own?.labName && <><strong>{own.labName}</strong> · </>}{tr('phone', { phone: formatPhone(view.data.labPhone) })}</p>
          </header>
          {tabs.length > 1 && (
            <div className="lab-tabs" role="group" aria-label={tr('title')}>
              {tabs.map((x) => <button key={x} type="button" className="btn" aria-pressed={shown === x} onClick={() => pick(x)}>{tabLabels[x]}</button>)}
            </div>
          )}
          {shown === 'team' ? <LabTeam key={fresh} lang={lang} />
            : shown === 'mine' ? <LabTasks key={fresh} lang={lang} />
              : shown === 'own'
                ? <LabOwn key={`${fresh}-${start ?? ''}`} lang={lang} start={start} top={urgent} onOwn={setOwn} onTeam={() => pick('team')} onFirst={() => void load()} note={view.data.clinics.length === 0 && !view.data.technician ? tr('none', { phone: formatPhone(view.data.labPhone) }) : undefined} />
                : <>{urgent((id) => pick('own', id))}<LabRows lang={lang} rows={rows} onOpen={show} /></>}
          <div className="supplier-card lab-news">
            <span>{tr(!view.data.notified ? 'newsOff' : lab ? 'newsOn' : 'tasksOn')}</span>
            <button type="button" className="btn" disabled={busy} onClick={() => void setNews(!view.data.notified)}>{tr(view.data.notified ? 'turnOff' : 'turnOn')}</button>
            {failed && <p className="error" role="alert">{tr('failed')}</p>}
          </div>
          <div className="lab-cabinet-actions">
            <button type="button" className="btn" onClick={() => { setFresh((n) => n + 1); void load() }}>{tr('refresh')}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void logout()}>{tr('logout')}</button>
          </div>
          <p className="hint small">{tr('privacy')}</p>
        </>
      )}
    </main>
  )
}
