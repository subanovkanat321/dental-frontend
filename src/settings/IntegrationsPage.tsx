import { useQuery } from '@tanstack/react-query'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { P } from '../layout/subIconPaths'
import { openMine } from '../lib/route'
import { CALENDAR_OVERVIEW_KEY, hasCalendarFeed } from '../lib/calendarFeed'
import { isAssistant } from '../lib/roles'
import { useClinicBank, type ClinicBank } from '../lib/bank'
import { useClinicWhatsApp, type ClinicWhatsApp } from '../lib/whatsapp'
import { SubHeader } from './SubHeader'
import './integrations.css'

type Me = Schemas['BookingViewsMe']
type MyLine = Schemas['WhatsAppAdminMyLineView']

/**
 * Статус строки: подключено / нет — считаем в «Подключено N из M»; `null` — статус не узнать (памятка без API: Instagram,
 * сайт, карты — или запрос не удался) — строка «Настроить ›», в счёт не входит; 'loading' — ещё спрашиваем.
 */
type Status = 'on' | 'off' | 'loading' | null

type Row = {
  key: string
  title: string
  hint: string
  icon: ReactNode
  /** Оттенок значка — токен `--ico-<имя>` (tokens.css, светлая и тёмная тема) */
  tone: string
  status: Status
  href: string
  /** Экран блока «Я» (#/me/…): открыть новой записью истории, чтобы «‹ Назад» вернул сюда */
  mine?: string
}

/**
 * «Настройки → Интеграции» (2026-12-12, владелец прислал образец: сверху «Подключено N из M», ниже одна карточка-список):
 * что Tish связывает с внешним миром — строка «значок · название · что даёт · статус ›», нажатие открывает уже готовый
 * экран настройки. Статус считаем только по ответам, которые эти экраны и так получают (без новых API):
 * Telegram — /api/me/telegram (TelegramSection), WhatsApp клиники — /api/clinic/whatsapp (руководитель), свой WhatsApp
 * врача — /api/clinic/whatsapp/mine (режим «Свой номер у каждого врача»), календарь — /api/calendar-feed/overview (врач, руководитель, регистратура).
 * Instagram, сайт и карты — памятки со ссылкой записи: подключено ли — Tish не знает, поэтому «Настроить ›» и не в счёте.
 * Права — как у экранов: строка видна, только если роль может открыть её экран.
 */
export function IntegrationsPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const rows = useRows(me)
  const counted = rows.filter((r) => r.status === 'on' || r.status === 'off')
  const loading = rows.some((r) => r.status === 'loading')
  const on = counted.filter((r) => r.status === 'on').length
  return (
    <div className="settings integrations">
      <SubHeader title="Интеграции" onBack={onBack} />
      <section className="settings-group integr-group" aria-label="Интеграции">
        {counted.length > 0 || loading
          ? <h2 className="integr-count" aria-live="polite">{loading ? 'Проверяем подключения…' : `Подключено ${on} из ${counted.length}`}</h2>
          : <h2 className="integr-count">Подключения</h2>}
        <ul className="card-block integr-list">
          {rows.map((r) => <IntegrationRow key={r.key} row={r} />)}
        </ul>
        <p className="hint small integr-note">Telegram и календарь — у каждого свои; остальное — общее для клиники.</p>
      </section>
    </div>
  )
}

function IntegrationRow({ row }: { row: Row }) {
  const click = row.mine ? (e: MouseEvent) => { e.preventDefault(); openMine('me', row.mine!) } : undefined
  return (
    <li>
      <a className="integr-row" href={row.href} onClick={click}>
        <span className="integr-ico" style={{ '--integr-ico': `var(--ico-${row.tone})` } as CSSProperties} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{row.icon}</svg>
        </span>
        <span className="integr-text">
          <strong>{row.title}</strong>
          <span className="hint">{row.hint}</span>
        </span>
        <StatusMark status={row.status} />
      </a>
    </li>
  )
}

function StatusMark({ status }: { status: Status }) {
  if (status === 'on') return <span className="integr-state on">Подключено <span aria-hidden="true">✓</span></span>
  if (status === 'off') return <span className="integr-state off">Подключить <span aria-hidden="true">›</span></span>
  if (status === 'loading') return <span className="integr-state wait">…</span>
  return <span className="integr-state setup">Настроить <span aria-hidden="true">›</span></span>
}

/** Строки этой роли — в порядке «что важнее клинике»: где сотрудник сам, где пишут пациенты, где ищут клинику. */
function useRows(me: Me): Row[] {
  const admin = Boolean(me.admin)
  const doctor = me.doctorId != null
  const telegram = useQuery({ queryKey: ['me-telegram'], queryFn: () => unwrap(api.GET('/api/me/telegram')) })
  const clinicWa = useClinicWhatsApp(admin)
  // Свой номер врача (V440) — только врачу без прав руководителя: руководитель видит номера врачей в WhatsApp клиники
  const myWa = useQuery({
    queryKey: ['clinic-whatsapp-mine'],
    queryFn: () => unwrap(api.GET('/api/clinic/whatsapp/mine')),
    enabled: doctor && !admin,
  })
  const bank = useClinicBank(admin)
  const calendarShown = hasCalendarFeed(me)
  const calendar = useQuery({
    queryKey: CALENDAR_OVERVIEW_KEY, queryFn: () => unwrap(api.GET('/api/calendar-feed/overview')), enabled: calendarShown,
  })

  const state = <T,>(q: { isPending: boolean; data?: T }, on: (d: T) => boolean): Status =>
    q.data !== undefined ? (on(q.data) ? 'on' : 'off') : q.isPending ? 'loading' : null

  const rows: Row[] = []
  const tg = state(telegram, (d) => d.telegram)
  rows.push({
    key: 'telegram', title: 'Telegram', icon: P.plane, tone: 'support', status: tg, href: '#/me/profile', mine: 'profile',
    hint: tg === 'on' ? 'Вход в Tish и уведомления о записях — через бота' : 'Вход одной кнопкой, уведомления о новых записях и сводка дня',
  })
  if (admin) {
    // Пока нет договоров с Meta и банками, новым клиникам WhatsApp и банк не предлагаем (владелец 2026-12-30: «пока уберём»):
    // строка остаётся у тех, кто уже подключил. Экраны на месте — адрес и «Настройки» банка/WhatsApp работают
    const wa = clinicWa.data
    if (wa && (wa.connected || waOn(wa))) rows.push({
      key: 'whatsapp', title: 'WhatsApp', icon: P.whatsapp, tone: 'cash', href: '#/settings/integrations/whatsapp',
      status: state(clinicWa, waOn), hint: waHint(wa),
    })
    if (bank.data?.working || bank.data?.mkassa) rows.push({
      key: 'bank', title: 'Банк: оплата по QR', icon: P.card, tone: 'finance', href: '#/settings/integrations/bank',
      status: state(bank, (d) => d.working || d.mkassa), hint: bankHint(bank.data),
    })
  } else if (myWa.data && (myWa.data.mode === 'DOCTORS' || myWa.data.connected)) {
    // Клиника на одном номере — у врача своего WhatsApp нет, и строки нет (как «Мой WhatsApp» в профиле)
    rows.push({
      key: 'my-whatsapp', title: 'Мой WhatsApp', icon: P.whatsapp, tone: 'cash', href: '#/me/profile', mine: 'profile',
      status: myWaOn(myWa.data) ? 'on' : 'off',
      hint: myWa.data.tokenInvalid ? 'Meta сбросила доступ — подключите заново' : 'Напоминания вашим пациентам — с вашего номера',
    })
  }
  // Календарь — каждому, у кого есть хоть одна лента: врачу свои приёмы, руководителю и регистратуре — вся клиника (V490)
  if (calendarShown) {
    rows.push({
      key: 'calendar', title: 'Календарь (Google, Apple)', icon: P.calendarCheck, tone: 'schedule', href: '#/me/calendar', mine: 'calendar',
      status: state(calendar, (d) => Boolean(d.own?.enabled || d.clinic?.enabled)), hint: calendarHint(calendar.data),
    })
  }
  if (!isAssistant(me)) {
    rows.push(
      { key: 'instagram', title: 'Instagram', icon: P.camera, tone: 'instagram', status: null, href: '#/settings/integrations/instagram',
        hint: 'Ссылка записи в профиле и готовые ответы в Директ' },
      { key: 'maps', title: '2ГИС и Google Карты', icon: P.pin, tone: 'help', status: null, href: '#/settings/integrations/maps',
        hint: 'Кнопка «Записаться» в карточке клиники на картах' },
    )
  }
  return rows
}

function calendarHint(d: Schemas['CalendarFeedControllerOverview'] | undefined): string {
  if (d?.own && d.clinic) return 'Свои приёмы или всей клиники — в Google или Apple Календаре'
  if (d?.clinic) return 'Приёмы всех врачей клиники — в Google или Apple Календаре'
  return 'Ваши приёмы в Google или Apple Календаре'
}

function bankHint(d: ClinicBank | undefined): string {
  if (d?.working) return `${d.providerName}: оплата по QR приходит в Tish сама`
  if (d?.mkassa) return 'MKassa: кнопки в оплате и сверка с выпиской в «Кассе»'
  return 'MKassa или банк с API — оплата по QR сама в кассе'
}

/** Подключён ли WhatsApp клиники — как его экран: номер клиники работает или (режим «у каждого врача») работает хоть один номер врача. */
function waOn(d: ClinicWhatsApp): boolean {
  return (d.connected && !d.tokenInvalid) || (d.mode === 'DOCTORS' && d.doctors.some((x) => x.working))
}

function waHint(d: ClinicWhatsApp | undefined): string {
  if (!d) return 'Tish сам пишет пациентам: «Вы записаны», напоминание с кнопками'
  if (d.connected && d.tokenInvalid) return 'Meta сбросила доступ — подключите заново'
  if (d.mode === 'DOCTORS') {
    const working = d.doctors.filter((x) => x.working).length
    return working > 0 ? `Свои номера врачей: работают ${working}` : 'Свой номер у каждого врача — пока ни одного'
  }
  if (waOn(d)) return d.displayPhone ? `${d.displayPhone} — Tish сам пишет пациентам` : 'Tish сам пишет пациентам с номера клиники'
  return 'Tish сам пишет пациентам: «Вы записаны», напоминание с кнопками'
}

function myWaOn(d: MyLine): boolean {
  return d.connected && d.working && !d.tokenInvalid
}
