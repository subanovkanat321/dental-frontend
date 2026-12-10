import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useRequestCount } from '../patients/requestCount'
import { openClinic, openMine, type Page } from '../lib/route'
import { isAssistant, seesAllMoney, seesOwnEarnings } from '../lib/roles'
import { openLink, telegram } from '../lib/telegram'
import { shortDate, somNumber, todayIn } from '../lib/time'
import { useMedia } from '../lib/useMedia'
import { howtoSets } from '../stories/howto'
import { StoriesRow } from '../stories/StoriesRow'
import type { StorySet } from '../stories/types'
import { TIP_CARD_KEY } from '../tips/state'
import { tipsFor, type Tip } from '../tips/catalog'
import { newsInSection, tipInSection } from './sectionMatch'
import './more.css'

type Me = Schemas['BookingViewsMe']
type News = Schemas['TishNewsControllerItem']

/** Сколько новостей берём: две — на экране, остальные — под «Все новости» и слайдами «Что нового». */
const NEWS_LIMIT = 10
const NEWS_SHOWN = 2

/** «Новости Tish» — последние, что владелец отправил в группу врачей (GET /api/tish-news). Общие для всех клиник. */
function useTishNews(enabled: boolean) {
  return useQuery({
    queryKey: ['tish-news', NEWS_LIMIT],
    queryFn: () => unwrap(api.GET('/api/tish-news', { params: { query: { limit: NEWS_LIMIT } } })),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  })
}

function go(target: string) {
  window.location.hash = `/${target}`
}

/** Новости — наборы «Что нового»: каждая новость — слайд (заголовок, текст, дата). Версия — самая свежая новость. */
function newsSet(news: News[]): StorySet {
  return {
    id: 'news',
    title: 'Что нового',
    icon: '📢',
    tone: 'var(--accent)',
    version: news[0]?.id ?? '0',
    slides: news.filter((n) => n.title).map((n) => ({
      key: n.id ?? n.title!,
      title: n.title!,
      text: n.text || undefined,
      meta: n.sentAt ? `Новости Tish · ${shortDate(n.sentAt)}` : 'Новости Tish',
    })),
  }
}

/** Кружки-истории над «Ещё»: «Что нового» (если есть новости) и «Как сделать» по правам роли. */
export function MoreStories({ me }: { me: Me }) {
  const data = useTishNews(Boolean(me.doctor)).data
  const sets = useMemo(() => {
    const news = data?.news ?? []
    return [...(news.length ? [newsSet(news)] : []), ...howtoSets(me)]
  }, [data, me])
  return <StoriesRow sets={sets} label="Истории: что нового и как сделать" />
}

/** Врачи, чей день видит человек: как в «Расписании» — ассистенту только его врачи. */
function dayDoctors(me: Me) {
  return (me.doctors ?? []).filter((d) => d.active !== false && (!isAssistant(me) || me.assistantOf?.includes(d.id)))
}

/**
 * «Моя клиника сегодня» (как «Моя связь» в банковском приложении): сколько приёмов сегодня, сколько уже пришли (приём
 * состоялся), новые заявки и — тем, кто видит деньги, — выручка дня. Те же запросы и ключи, что у «Расписания»
 * (кэш общий, лишних обращений нет): день по врачу, заявки, выручка. Нажатие — в «Расписание», выручка — в «Кассу».
 */
export function ClinicToday({ me }: { me: Me }) {
  const today = todayIn()
  const doctors = dayDoctors(me)
  const days = useQueries({
    queries: doctors.map((d) => ({
      queryKey: ['appointments', today, d.id],
      queryFn: () => unwrap(api.GET('/api/appointments', { params: { query: { date: today, doctorId: d.id } } })),
      staleTime: 60_000,
    })),
  })
  const requests = useRequestCount(Boolean(me.doctor)).data?.count ?? 0
  const all = seesAllMoney(me)
  const own = !all && seesOwnEarnings(me) && me.doctorId != null
  const revenue = useQuery({
    queryKey: ['revenue', today, today, all ? 'all' : me.doctorId],
    queryFn: () => unwrap(api.GET('/api/appointments/revenue', { params: { query: { from: today, to: today, ...(all ? {} : { doctorId: me.doctorId! }) } } })),
    enabled: all || own,
    staleTime: 60_000,
  })
  const loading = days.some((q) => q.isLoading)
  const list = days.flatMap((q) => q.data ?? []).filter((a) => a.status !== 'CANCELLED' && a.status !== 'REQUESTED')
  const came = list.filter((a) => a.status === 'DONE').length
  const stats: { key: string; n: string; label: string; to: string; hot?: boolean }[] = [
    { key: 'total', n: loading ? '…' : String(list.length), label: plural(list.length, 'приём', 'приёма', 'приёмов'), to: 'schedule' },
    { key: 'came', n: loading ? '…' : String(came), label: 'пришли', to: 'schedule' },
    { key: 'requests', n: String(requests), label: plural(requests, 'заявка', 'заявки', 'заявок'), to: 'schedule', hot: requests > 0 },
    ...(all || own ? [{ key: 'money', n: revenue.data ? somNumber(revenue.data.totalSom ?? 0) : '…', label: all ? 'выручка, сом' : 'моя выручка, сом', to: 'cash' }] : []),
  ]
  return (
    <section className="more-card-block clinic-today-card" aria-labelledby="today-title">
      <button type="button" className="clinic-today-head" onClick={() => go('schedule')}>
        <span id="today-title" className="more-block-title">Моя клиника сегодня</span>
        <span className="clinic-today-link" aria-hidden="true">Расписание ›</span>
      </button>
      <div className={`clinic-today-stats n${stats.length}`}>
        {stats.map((s) => (
          <button key={s.key} type="button" className={s.hot ? 'clinic-today-stat hot' : 'clinic-today-stat'} onClick={() => go(s.to)}
            aria-label={`${s.n} ${s.label}`}>
            <span className="clinic-today-n">{s.n}</span>
            <span className="clinic-today-label">{s.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/**
 * «Сайт клиники» в «Ещё» (владелец 2026-12-10: «сайт не замечают»): короткая ссылка tish.kg/<код> на виду —
 * «Открыть», «Поделиться» (в WhatsApp, Instagram — системным меню; нет меню — копируем) и «Настроить» в «Клиника →
 * О клинике → Мой сайт», где процент заполнения и QR. Кода у клиники нет — блока нет.
 */
export function ClinicSiteCard({ me }: { me: Me }) {
  const code = me.clinic?.code
  const [note, setNote] = useState<string | null>(null)
  if (!code) return null
  const origin = window.location.origin
  const url = `${origin}/c/${code}`
  const short = `${window.location.host}/${code}`
  const share = async () => {
    const link = `${origin}/${code}`
    try {
      if (navigator.share) {
        await navigator.share({ title: me.clinic?.brandName ?? me.clinic?.name ?? 'Сайт клиники', text: 'Запись онлайн, врачи и цены', url: link })
        return
      }
      await navigator.clipboard.writeText(link)
      setNote(`Ссылка ${short} скопирована`)
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setNote('Не получилось — нажмите на адрес и удерживайте, затем «Копировать»')
    }
  }
  return (
    <section className="more-card-block site-card" aria-labelledby="site-card-title">
      <div className="site-card-head">
        <span className="site-card-ico" aria-hidden="true">🌐</span>
        <div className="site-card-text">
          <span id="site-card-title" className="more-block-title">Сайт клиники</span>
          <a className="site-card-url" href={url} target="_blank" rel="noopener noreferrer"
            onClick={(e) => { if (telegram()) { e.preventDefault(); openLink(url) } }}>{short}</a>
        </div>
      </div>
      <p className="site-card-hint">Пациенты смотрят врачей и цены и записываются сами. Дайте ссылку в Instagram, 2ГИС и WhatsApp.</p>
      <div className="site-card-actions">
        <button type="button" className="btn small primary" onClick={() => openLink(url)}>Открыть</button>
        <button type="button" className="btn small" onClick={() => void share()}>Поделиться</button>
        {me.admin && (
          <button type="button" className="btn small ghost" onClick={() => {
            openClinic('about')
            setTimeout(() => document.getElementById('my-site')?.scrollIntoView({ block: 'start' }), 400)
          }}>Настроить ›</button>
        )}
      </div>
      {note && <p className="hint small" role="status">{note}</p>}
    </section>
  )
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

/** Номер дня от 1970-01-01 — «совет дня» меняется раз в сутки, одинаково на всех устройствах человека. */
function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
}

/**
 * «Совет дня» в «Ещё» — тихой карточкой, без окна поверх (окно утром — TipOfDay, его можно выключить): те же советы по
 * правам роли (tips/catalog). Сегодняшний — тот, что сервер разрешил показать сегодня, иначе по дню; «Другой совет» —
 * следующий по кругу. «Показать» — туда, где это делается.
 */
export function MoreTip({ me, section }: { me: Me; section?: Page }) {
  const phone = useMedia('(max-width: 760px)')
  const tips = useMemo(() => tipsFor(me, { phone, telegram: Boolean(telegram()) }, [], [])
    .filter((t) => !section || tipInSection(t, section)), [me, phone, section])
  const todayCard = useQuery({ queryKey: TIP_CARD_KEY, queryFn: () => null as string | null, enabled: false, initialData: null, staleTime: Infinity }).data
  const start = useMemo(() => {
    const i = tips.findIndex((t) => t.id === todayCard)
    return i >= 0 ? i : tips.length ? dayNumber(todayIn()) % tips.length : 0
  }, [tips, todayCard])
  const [shift, setShift] = useState(0)
  if (!tips.length) return null
  const tip = tips[(start + shift) % tips.length]!
  return (
    <section className="more-card-block tip-block" aria-labelledby="more-tip-title">
      <p className="more-block-kicker"><span aria-hidden="true">💡</span> {section ? 'Совет по разделу' : 'Совет дня'}</p>
      <h2 id="more-tip-title" className="tip-block-title">{tip.title}</h2>
      <p className="tip-block-text">{tip.text}</p>
      <div className="tip-block-actions">
        <TipAction tip={tip} />
        {tips.length > 1 && <button type="button" className="btn small" onClick={() => setShift((s) => s + 1)}>Другой совет</button>}
      </div>
    </section>
  )
}

function TipAction({ tip }: { tip: Tip }) {
  const action = tip.action
  if ('show' in action) {
    const [page, ...rest] = action.show.split('/')
    const open = () => ((page === 'me' || page === 'help') && rest.length ? openMine(page, rest.join('/')) : go(action.show))
    return <button type="button" className="btn small primary" onClick={open}>Показать</button>
  }
  if ('link' in action) return <button type="button" className="btn small primary" onClick={() => openLink(action.link)}>Открыть</button>
  return <button type="button" className="btn small primary" onClick={() => openMine('help', `guide/${action.guide}`)}>Подробнее</button>
}

/**
 * «Новости Tish» — две последние новости группы врачей: дата, заголовок и начало текста; нажатие раскрывает текст
 * целиком. «Все новости» — остальные из загруженных (до 10). Нет новостей (ещё ничего не отправляли) — блока нет.
 */
export function TishNews({ me, section }: { me: Me; section?: Page }) {
  const news = useTishNews(Boolean(me.doctor)).data?.news?.filter((n) => n.title && (!section || newsInSection(n, section))) ?? []
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  if (!news.length) return null
  const shown = all ? news : news.slice(0, NEWS_SHOWN)
  return (
    <section className="more-card-block news-block" aria-labelledby="more-news-title">
      <h2 id="more-news-title" className="more-block-title">{section ? 'Что нового в разделе' : 'Новости Tish'}</h2>
      <ul className="news-list">
        {shown.map((n) => {
          const id = n.id ?? n.title!
          const expanded = open === id
          return (
            <li key={id}>
              <button type="button" className={expanded ? 'news-item open' : 'news-item'} aria-expanded={n.text ? expanded : undefined}
                onClick={() => setOpen(expanded ? null : id)}>
                {n.sentAt && <span className="news-date">{shortDate(n.sentAt)}</span>}
                <span className="news-title">{n.title}</span>
                {n.text && <span className="news-text">{n.text}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {news.length > NEWS_SHOWN && (
        <button type="button" className="news-all" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? 'Свернуть' : `Все новости · ${news.length}`}
        </button>
      )}
    </section>
  )
}
