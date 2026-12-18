import { useQueries, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useRequestCount } from '../patients/requestCount'
import { doctorLink } from '../lib/channels'
import { openClinic, openMine } from '../lib/route'
import { isAssistant, seesAllMoney, seesOwnEarnings } from '../lib/roles'
import { openLink, telegram } from '../lib/telegram'
import { somNumber, todayIn } from '../lib/time'
import { MyStatsStrip } from './MyStats'
import { doctorsText, summaryLine, useClinicGoals } from './doctorGoalsMath'
import { DoctorAvatar } from '../lib/DoctorAvatar'
import { Sheet } from '../layout/Sheet'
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
      <MyStatsStrip me={me} />
      <ClinicGoalsLine me={me} />
    </section>
  )
}

/** Руководитель, который видит всех врачей (и платформа в клинике) — «Цели врачей» и «Профили врачей». */
const headOf = (me: Me) => Boolean(me.admin) && seesAllMoney(me)

/**
 * «Цели врачей ›» под цифрами дня — руководителю (2026-12-14, владелец: «цели покажи и мне»): «3 врача · в среднем 72%
 * цели». Нажать — «Я → Цели врачей». Пока грузится или врачей нет — ничего.
 */
function ClinicGoalsLine({ me }: { me: Me }) {
  const q = useClinicGoals(headOf(me))
  if (!headOf(me) || !q.data?.rows.length) return null
  return (
    <button type="button" className="clinic-goals-line" onClick={() => openMine('me', 'goals')} aria-label={`Цели врачей: ${summaryLine(q.data.rows)}`}>
      <span><b>Цели врачей</b> <span className="hint">· {summaryLine(q.data.rows)}</span></span>
      <span className="clinic-today-link" aria-hidden="true">›</span>
    </button>
  )
}

/** Поделиться ссылкой: меню «Поделиться» телефона, иначе — скопировать; ответ — подсказка под строкой или null. */
async function shareLink(title: string, text: string, link: string, short: string): Promise<string | null> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url: link })
      return null
    }
    await navigator.clipboard.writeText(link)
    return `Ссылка ${short} скопирована`
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
    return 'Не получилось — нажмите на адрес и удерживайте, затем «Копировать»'
  }
}

/** Строка-ссылка: значок, название, короткий адрес, «Поделиться» и «Настроить ›». */
function LinkRow({ icon, title, short, url, shareTitle, shareText, onSetup, setupLabel }: {
  icon: string; title: string; short: string; url: string; shareTitle: string; shareText: string
  onSetup?: () => void; setupLabel: string
}) {
  const [note, setNote] = useState<string | null>(null)
  return (
    <li className="more-link-row">
      <span className="more-link-ico" aria-hidden="true">{icon}</span>
      <span className="more-link-text">
        <span className="more-link-title">{title}</span>
        <a className="more-link-url" href={url} target="_blank" rel="noopener noreferrer"
          onClick={(e) => { if (telegram()) { e.preventDefault(); openLink(url) } }}>{short}</a>
        {note && <span className="hint small" role="status">{note}</span>}
      </span>
      <span className="more-link-actions">
        <button type="button" className="btn small" aria-label={`${title}: поделиться`}
          onClick={() => void shareLink(shareTitle, shareText, url, short).then(setNote)}>Поделиться</button>
        {onSetup && <button type="button" className="btn small ghost" aria-label={setupLabel} onClick={onSetup}>›</button>}
      </span>
    </li>
  )
}

/**
 * Ссылки под плитками «Ещё» (2026-12-14, владелец: «вкладки нужны видны сразу… добавь сюда ссылку на профиль врача»):
 * «Сайт клиники» (tish.kg/<код>, было большой карточкой над плитками — 2026-12-10, «сайт не замечают») и «Мой профиль
 * врача» — его страница /c/<код>/d/<id> с записью только к нему (#20). Каждая — строкой: адрес, «Поделиться» и «›» —
 * настроить: сайт — руководителю («Клиника → О клинике → Мой сайт»), профиль — сам врач («Мой профиль → Профиль на сайте»).
 * Кода клиники нет — строк нет.
 */
export function MoreLinks({ me }: { me: Me }) {
  const code = me.clinic?.code
  if (!code) return null
  const origin = window.location.origin
  const host = window.location.host
  const doctor = me.doctorId != null && !isAssistant(me) ? (me.doctors ?? []).find((d) => d.id === me.doctorId && d.active !== false) : undefined
  return (
    <ul className="more-links" aria-label="Мои ссылки">
      <LinkRow icon="🌐" title="Сайт клиники" short={`${host}/${code}`} url={`${origin}/c/${code}`}
        shareTitle={me.clinic?.brandName ?? me.clinic?.name ?? 'Сайт клиники'} shareText="Запись онлайн, врачи и цены"
        setupLabel="Настроить сайт клиники"
        onSetup={me.admin ? () => {
          // Глава «Сайт клиники» «О клинике» (#/clinic/about/site): раскроется и прокрутится сама
          openClinic('about/site')
        } : undefined} />
      {doctor && (
        <LinkRow icon="🩺" title="Мой профиль врача" short={`${host}/c/${code}/d/${doctor.id}`} url={doctorLink(origin, code, doctor.id)}
          shareTitle={doctor.fullName ?? 'Запись к врачу'} shareText="Запишитесь ко мне онлайн:" setupLabel="Настроить мой профиль врача"
          onSetup={() => {
            openMine('me', 'profile')
            setTimeout(() => document.querySelector('section[aria-label="Профиль на сайте"]')?.scrollIntoView?.({ block: 'start' }), 400)
          }} />
      )}
      {headOf(me) && <DoctorProfilesRow me={me} code={code} />}
    </ul>
  )
}

/**
 * «Профили врачей» — руководителю (2026-12-14, владелец: «где профиль врача — думал рядом с ссылкой сайта клиники»):
 * строкой «N врачей», нажать — лист со всеми работающими врачами: рисунок или фото, имя и специализация, страница врача
 * /c/<код>/d/<id> — «Открыть», «Поделиться» и «›» — настроить профиль в «Клиника → Персонал».
 */
function DoctorProfilesRow({ me, code }: { me: Me; code: string }) {
  const [open, setOpen] = useState(false)
  const list = (me.doctors ?? []).filter((d) => d.active !== false)
  if (!list.length) return null
  return (
    <li className="more-link-row">
      <span className="more-link-ico" aria-hidden="true">👩‍⚕️</span>
      <span className="more-link-text">
        <span className="more-link-title">Профили врачей</span>
        <span className="hint small">{doctorsText(list.length)} · страницы для записи</span>
      </span>
      <span className="more-link-actions">
        <button type="button" className="btn small" onClick={() => setOpen(true)}>Открыть</button>
      </span>
      {open && (
        <Sheet label="Профили врачей" title="Профили врачей" onClose={() => setOpen(false)}>
          <ul className="doctor-profiles" aria-label="Страницы врачей">
            {list.map((d) => <DoctorProfileItem key={d.id} doctor={d} code={code} />)}
          </ul>
        </Sheet>
      )}
    </li>
  )
}

function DoctorProfileItem({ doctor, code }: { doctor: NonNullable<Me['doctors']>[number]; code: string }) {
  const [note, setNote] = useState<string | null>(null)
  const url = doctorLink(window.location.origin, code, doctor.id)
  const name = doctor.fullName ?? 'Врач'
  return (
    <li className="doctor-profile-item">
      <DoctorAvatar doc={doctor} />
      <span className="more-link-text">
        <span className="more-link-title">{name}</span>
        <span className="hint small">{doctor.specialty || 'Специализация не указана'}</span>
        {note && <span className="hint small" role="status">{note}</span>}
      </span>
      <span className="more-link-actions">
        <a className="btn small ghost" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name}: открыть страницу`}
          onClick={(e) => { if (telegram()) { e.preventDefault(); openLink(url) } }}>Открыть</a>
        <button type="button" className="btn small" aria-label={`${name}: поделиться`}
          onClick={() => void shareLink(name, 'Запишитесь к врачу онлайн:', url, 'на страницу врача').then(setNote)}>Поделиться</button>
        <button type="button" className="btn small ghost" aria-label={`${name}: настроить профиль`} onClick={() => openClinic('staff')}>Настроить ›</button>
      </span>
    </li>
  )
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
