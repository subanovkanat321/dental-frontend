import { useQueries, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useRequestCount } from '../patients/requestCount'
import { openClinic } from '../lib/route'
import { isAssistant, seesAllMoney, seesOwnEarnings } from '../lib/roles'
import { openLink, telegram } from '../lib/telegram'
import { somNumber, todayIn } from '../lib/time'
import './more.css'

type Me = Schemas['BookingViewsMe']

function go(target: string) {
  window.location.hash = `/${target}`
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
