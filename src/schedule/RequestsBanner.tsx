import type { Schemas } from '../api/client'
import { originText } from '../lib/channels'
import { plural } from '../lib/plural'
import { canEditDoctor } from '../lib/roles'
import { dateOf, shortDay, timeOf, todayIn, addDays } from '../lib/time'
import { useRequestCount } from '../patients/requestCount'
import { useRequestList } from '../patients/requestList'
import { serviceLabel } from './lineLabel'
import { setRequestsOpen, useRequestsOpen } from './requestsOpen'
import { useAppointmentAction } from './useAppointmentAction'
import './requestsBanner.css'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/** «3 заявки на запись», «5 заявок на запись». */
function requestsText(n: number): string {
  return `${n} ${plural(n, 'заявка', 'заявки', 'заявок')} на запись`
}

/** День заявки: «сегодня», «завтра» или «пт 20 нояб» — по Бишкеку. */
function dayText(startAt: string): string {
  const day = dateOf(startAt)
  const today = todayIn()
  return day === today ? 'сегодня' : day === addDays(today, 1) ? 'завтра' : shortDay(day)
}

/** Откуда заявка: из бота клиники, из чата WhatsApp (номер подтверждён) или с сайта (без Telegram — подтверждать звонком); с меткой ссылки — «с tish.kg», «из Instagram». */
function sourceText(a: Appointment): string | null {
  const origin = originText(a.channel)
  if (a.source === 'WEB') return a.viaWhatsApp ? '💬 из WhatsApp' : `🌐 ${origin ?? 'с сайта'}`
  return a.source === 'PATIENT' ? `📲 из бота${origin ? ` · ${origin}` : ''}` : null
}

/**
 * Плашка «🆕 N заявок на запись — ждут подтверждения» над «Расписанием» (2026-12-03, владелец: «заявки позаметнее, чтобы
 * сразу их увидеть»): во всех видах (день, неделя, месяц, список), на телефоне и компьютере, — пока есть хоть одна будущая
 * заявка на любой день. Число — то же, что красное у «Расписания» и «Пациенты → Записаны» (сервер считает по правам:
 * только врачи, чьё расписание человек может менять). «Посмотреть» раскрывает список: день и время, врач, услуга,
 * откуда, пациент; «Подтвердить» — то же действие, что в карточке приёма, «Открыть» — карточка приёма на его дне.
 */
export function RequestsBanner({ me, onOpen }: { me: Me; onOpen: (a: Appointment) => void }) {
  const count = useRequestCount(Boolean(me.doctor)).data?.count ?? 0
  const open = useRequestsOpen()
  const list = useRequestList(count > 0 && open, count)
  if (count <= 0) return null
  const items = list.data ?? []
  const doctorName = (id: number) => (me.doctors ?? []).find((d) => d.id === id)?.fullName ?? ''
  const many = (me.doctors ?? []).filter((d) => d.active !== false).length > 1
  return (
    <section className="requests-banner" aria-label="Заявки на запись">
      <div className="requests-banner-head">
        <span className="requests-banner-icon" aria-hidden="true">🆕</span>
        <p className="requests-banner-text">
          <b>{requestsText(count)}</b> <span className="requests-banner-sub">— {plural(count, 'ждёт', 'ждут', 'ждут')} подтверждения</span>
        </p>
        <button type="button" className="btn small requests-banner-btn" aria-expanded={open} onClick={() => setRequestsOpen(!open)}>
          {open ? 'Скрыть' : 'Посмотреть'}
        </button>
      </div>
      {open && (
        <ul className="requests-list" aria-busy={list.isPending}>
          {list.isPending && <li className="hint">Загрузка…</li>}
          {list.error && <li className="requests-error">Не удалось загрузить заявки — попробуйте ещё раз</li>}
          {items.map((a) => (
            <RequestRow key={a.id} me={me} appointment={a} doctor={many ? doctorName(a.doctorId) : ''} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  )
}

function RequestRow({ me, appointment: a, doctor, onOpen }: { me: Me; appointment: Appointment; doctor: string; onOpen: (a: Appointment) => void }) {
  // То же действие, что «Подтвердить» в карточке приёма (AppointmentPanel → setStatus('SCHEDULED')): свежий приём — в кэш
  // дня, заявки и число перечитываются (refreshAppointmentData), строка уходит сама
  const action = useAppointmentAction(a)
  const confirm = () => action.mutate({ kind: 'status', body: { version: a.version, status: 'SCHEDULED' } })
  const what = serviceLabel(a) ?? (a.commentByPatient && a.comment ? `«${a.comment}»` : null)
  const meta = [doctor, what, sourceText(a)].filter(Boolean).join(' · ')
  return (
    <li className="requests-row">
      <span className="requests-when num">{dayText(a.startAt)}, {timeOf(a.startAt)}</span>
      <span className="requests-who">
        <b>{a.patient.fullName}</b>
        {meta && <span className="hint">{meta}</span>}
        {action.error && <span className="requests-error" role="alert">{action.error.message}</span>}
      </span>
      <span className="requests-actions">
        {canEditDoctor(me, a.doctorId) && (
          <button type="button" className="btn small primary" disabled={action.isPending} onClick={confirm}
            aria-label={`Подтвердить заявку: ${a.patient.fullName}, ${dayText(a.startAt)} ${timeOf(a.startAt)}`}>
            ✅ Подтвердить
          </button>
        )}
        <button type="button" className="btn small" onClick={() => onOpen(a)}
          aria-label={`Открыть заявку: ${a.patient.fullName}, ${dayText(a.startAt)} ${timeOf(a.startAt)}`}>
          Открыть
        </button>
      </span>
    </li>
  )
}
