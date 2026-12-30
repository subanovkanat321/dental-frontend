import '../schedule/attention.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type MouseEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { contactPhone } from '../lib/guardian'
import { NoPhone } from './NoPhone'
import { whatsappUrl } from '../lib/texts'
import { openLink } from '../lib/telegram'
import { Select } from '../layout/Select'
import { addDays, dateOf, dayTitle, monthRange, timeOf, todayIn } from '../lib/time'
import { useMe } from '../api/me'
import { ageText, BIRTHDAYS_KEY, monthsAhead, useBirthdayRange, useBirthdays, whenText } from './birthdaysModel'

type Row = Schemas['BirthdaysRow']
type Day = Schemas['BirthdaysDay']
type Lang = Schemas['BirthdaysGreeting']['lang']
/** Что нужно строке с «Поздравить»: и сегодняшний {@link Row}, и {@link Day} периода. */
type Greetable = Pick<Row, 'patient' | 'age' | 'greetedAt' | 'greetedVia' | 'giftCode' | 'giftUsed'>
type Mode = 'today' | 'week' | 'month'

/** Сколько ближайших показать под «Сегодня» и как далеко искать (через границу месяца и года). */
const NEXT_LIMIT = 5
const NEXT_DAYS = 60

/**
 * «Дни рождения» (2026-12-17, владелец: «почему только сегодня?»): «Сегодня · Неделя · Месяц» и выбор месяца — 12 месяцев
 * вперёд с текущего. «Сегодня» — как было (с «Поздравить»), под ним — ближайшие с бейджем «скоро». Неделя и месяц —
 * по датам (по Бишкеку), «Поздравить» — только у сегодняшних: заранее поздравление не уходит.
 */
export function BirthdayList({ onOpen, onSettings }: { onOpen?: (patientId: number) => void; onSettings?: () => void }) {
  const today = todayIn()
  const [mode, setMode] = useState<Mode>('today')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [lang, setLang] = useState<Lang>('RU')
  const range = mode === 'week' ? { from: today, to: addDays(today, 6) } : monthRange(month)
  return (
    <div className="bd-page">
      <div className="bd-period">
        <span className="segments" role="group" aria-label="Период">
          {([['today', 'Сегодня'], ['week', 'Неделя'], ['month', 'Месяц']] as const).map(([m, text]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{text}</button>
          ))}
        </span>
        {mode === 'month' && (
          <Select className="bd-month" aria-label="Месяц" value={month} onChange={(e) => setMonth(e.target.value)}>
            {monthsAhead(today).map((m) => <option key={m} value={m}>{monthTitle(m)}</option>)}
          </Select>
        )}
      </div>
      {mode === 'today'
        ? <TodayView lang={lang} setLang={setLang} onOpen={onOpen} onSettings={onSettings} />
        : <RangeView key={`${range.from}:${range.to}`} from={range.from} to={range.to} lang={lang} setLang={setLang} onOpen={onOpen}
            onSettings={onSettings} empty={mode === 'week' ? 'На этой неделе именинников нет' : 'В этом месяце именинников нет'} />}
    </div>
  )
}

type ViewProps = { lang: Lang; setLang: (l: Lang) => void; onOpen?: (patientId: number) => void; onSettings?: () => void }

/** «Сегодня»: именинники с «Поздравить», под ними — ближайшие с бейджем «скоро». */
function TodayView({ lang, setLang, onOpen, onSettings }: ViewProps) {
  const list = useBirthdays()
  if (list.isPending) return <p className="hint">Загружаем…</p>
  if (list.error) return <p className="error" role="alert">{list.error.message}</p>
  return (
    <>
      {list.data.items.length ? (
        <>
          <GreetTools lang={lang} setLang={setLang} gift={list.data.gift} code={list.data.promoCode} onSettings={onSettings} />
          <ul className="bd-list" aria-label="Сегодня день рождения">
            {list.data.items.map((r) => <BirthdayRow key={r.patient.id} r={r} lang={lang} onOpen={onOpen} />)}
          </ul>
        </>
      ) : <p className="hint">Сегодня именинников нет.</p>}
      <NextBirthdays today={list.data.date} onOpen={onOpen} />
    </>
  )
}

/** Ближайшие {@link NEXT_LIMIT} после сегодня — даже в следующем месяце или году. */
function NextBirthdays({ today, onOpen }: { today: string; onOpen?: (patientId: number) => void }) {
  const next = useBirthdayRange(addDays(today, 1), addDays(today, NEXT_DAYS), NEXT_LIMIT)
  if (next.isPending || next.error) return null
  return (
    <section className="bd-next" aria-label="Ближайшие дни рождения">
      <h3 className="bd-date">Ближайшие</h3>
      {next.data.items.length ? (
        <ul className="bd-list">
          {next.data.items.map((d) => <OtherDayRow key={d.patient.id} d={d} onOpen={onOpen} withDate />)}
        </ul>
      ) : <p className="hint small">В ближайшие {NEXT_DAYS} дней именинников нет.</p>}
    </section>
  )
}

/** Неделя или месяц: по датам; сегодняшние — с «Поздравить», остальные — когда и сколько исполнится. */
function RangeView({ from, to, empty, lang, setLang, onOpen, onSettings }: ViewProps & { from: string; to: string; empty: string }) {
  const list = useBirthdayRange(from, to)
  if (list.isPending) return <p className="hint">Загружаем…</p>
  if (list.error) return <p className="error" role="alert">{list.error.message}</p>
  if (!list.data.items.length) return <p className="hint">{empty}</p>
  const days = groupByDate(list.data.items)
  const anyToday = list.data.items.some((d) => d.days === 0)
  return (
    <>
      {anyToday && <GreetTools lang={lang} setLang={setLang} gift={list.data.gift} code={list.data.promoCode} onSettings={onSettings} />}
      {days.map(([date, items]) => (
        <section key={date} className="bd-day" aria-label={dayTitle(date)}>
          <h3 className="bd-date">{dayTitle(date)}</h3>
          <ul className="bd-list">
            {items.map((d) => d.days === 0
              ? <BirthdayRow key={d.patient.id} r={d} lang={lang} onOpen={onOpen} badge={<WhenBadge days={0} />} />
              : <OtherDayRow key={d.patient.id} d={d} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </>
  )
}

/** Язык текста для WhatsApp и подарок — над теми, кого можно поздравить сегодня. */
function GreetTools({ lang, setLang, gift, code, onSettings }: { lang: Lang; setLang: (l: Lang) => void; gift?: string; code?: string; onSettings?: () => void }) {
  return (
    <>
      <div className="bd-lang hint small">
        <span>Текст в WhatsApp:</span>
        <span className="segments" role="group" aria-label="Язык поздравления">
          {(['RU', 'KY'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'RU' ? 'Русский' : 'Кыргызча'}</button>
          ))}
        </span>
      </div>
      <GiftLine gift={gift} code={code} onSettings={onSettings} />
    </>
  )
}

/** Не сегодня: имя, «исполнится 30» / «исполнилось 30», когда (бейдж) и «✓ поздравили» у прошедших. */
function OtherDayRow({ d, onOpen, withDate }: { d: Day; onOpen?: (patientId: number) => void; withDate?: boolean }) {
  const greeted = d.greetedAt ? `✓ поздравили ${dayMonth(dateOf(d.greetedAt))}` : null
  const tap = rowTap(onOpen, d.patient.id)
  return (
    <li {...tap} className={['bd-other', tap.className].filter(Boolean).join(' ')}>
      <span className="bd-who">
        {onOpen ? <button type="button" className="link" onClick={() => onOpen(d.patient.id)}><strong>{d.patient.fullName}</strong></button>
          : <strong>{d.patient.fullName}</strong>}
        <span className="hint small">
          {withDate && <>{dayMonth(d.date)} · </>}{ageText(d.age, d.days)}{greeted && <> · <span className="tone-ok">{greeted}</span></>}
        </span>
      </span>
      <WhenBadge days={d.days} />
    </li>
  )
}

/**
 * Вся строка именинника нажимается и открывает карточку, как имя (2026-12-18: на телефоне в имя-ссылку было трудно попасть).
 * Кнопки и ссылки внутри («Поздравить», «Нет телефона») работают сами по себе — нажатие на них
 * строку не открывает. С клавиатуры карточку открывает кнопка-имя, поэтому у строки нет своей роли.
 */
function rowTap(onOpen: ((patientId: number) => void) | undefined, patientId: number) {
  if (!onOpen) return {}
  return {
    className: 'bd-tap',
    onClick: (e: MouseEvent<HTMLLIElement>) => {
      if ((e.target as Element).closest('button, a, input, select, label')) return
      onOpen(patientId)
    },
  }
}

const TONE = { today: 'chip small s-ok', soon: 'chip small s-wait', later: 'chip small s-done', past: 'hint small' } as const

function WhenBadge({ days }: { days: number }) {
  const w = whenText(days)
  return <span className={`bd-when ${TONE[w.tone]}`}>{w.text}</span>
}

/** Подряд идущие дни периода: [дата, именинники]. Сервер уже отсортировал по дате и имени. */
function groupByDate(items: Day[]): [string, Day[]][] {
  const out: [string, Day[]][] = []
  for (const d of items) {
    const last = out[out.length - 1]
    if (last && last[0] === d.date) last[1].push(d)
    else out.push([d.date, [d]])
  }
  return out
}

const MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long' })

/** '2027-01' → «Январь 2027». */
function monthTitle(month: string): string {
  const name = MONTH.format(new Date(`${month}-01T00:00:00Z`))
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`
}

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })

/** '2027-01-02' → «2 января». */
function dayMonth(date: string): string {
  return DAY_MONTH.format(new Date(`${date}T00:00:00Z`))
}

/**
 * «🎁 Подарок: скидка 10 % (код ДР10) · изменить» над списком (2026-11-24: владелец не нашёл, где подарок). «Изменить» —
 * только руководителю: ведёт в «Настройки → Привлечение пациентов → Дни рождения».
 */
function GiftLine({ gift, code, onSettings }: { gift?: string; code?: string; onSettings?: () => void }) {
  const me = useMe()
  const admin = Boolean(me.data?.admin)
  if (!gift && !admin) return null
  const edit = admin && (
    <> · <a className="link" href="#/settings/birthdays" onClick={() => onSettings?.()}>{gift ? 'изменить' : 'выбрать'}</a></>
  )
  return (
    <p className="bd-gift hint small" aria-label="Подарок на день рождения">
      {gift ? <>🎁 Подарок: <b>{gift}</b>{code ? ` (${code.includes(' или ') ? 'коды' : 'код'} ${code})` : ''}</> : '🎁 Без подарка — можно добавить скидку или профчистку'}{edit}
    </p>
  )
}

function BirthdayRow({ r, lang, onOpen, badge }: { r: Greetable; lang: Lang; onOpen?: (patientId: number) => void; badge?: ReactNode }) {
  const client = useQueryClient()
  const greet = useMutation<Schemas['BirthdaysGreeting'], ApiError, 'TELEGRAM' | 'WHATSAPP'>({
    mutationFn: (channel) => unwrap(api.POST('/api/birthdays/{patientId}/greet', { params: { path: { patientId: r.patient.id } }, body: { channel, lang } })),
    onSuccess: (g) => {
      const phone = contactPhone(r.patient)
      if (g.text && phone) openLink(whatsappUrl(phone, g.text))
      void client.invalidateQueries({ queryKey: BIRTHDAYS_KEY })
    },
  })
  const greeted = r.greetedAt ? `✓ поздравили ${timeOf(r.greetedAt)}${r.greetedVia === 'WHATSAPP' ? ' · WhatsApp' : r.greetedVia === 'AUTO' ? ' · бот сам' : ' · через бот'}` : null
  // С каким подарком поздравили и воспользовался ли (запись с кодом или скидка «Подарок на день рождения» после поздравления)
  const gift = r.greetedAt && r.giftCode ? `🎁 ${r.giftCode}${r.giftUsed ? ' · использовал' : ''}` : null
  return (
    <li {...rowTap(onOpen, r.patient.id)}>
      <span className="bd-who">
        {onOpen ? <button type="button" className="link" onClick={() => onOpen(r.patient.id)}><strong>{r.patient.fullName}</strong></button>
          : <strong>{r.patient.fullName}</strong>}
        <span className="hint small">{ageText(r.age)}{greeted && <> · <span className="tone-ok">{greeted}</span></>}{gift && <> · <span>{gift}</span></>}</span>
        {greet.error && <span className="error small" role="alert">{greet.error.message}</span>}
      </span>
      {r.greetedAt && badge}
      {!r.greetedAt && (
        <span className="bd-actions">
          {r.patient.telegram && (
            <button type="button" className="btn small primary" disabled={greet.isPending} aria-label={`Поздравить через бот: ${r.patient.fullName}`}
              onClick={() => greet.mutate('TELEGRAM')}>Поздравить через бот</button>
          )}
          {/* Бота нет — способ один, и кнопка называет дело, а не WhatsApp (владелец 2026-12-30: «непонятно, что за кнопка») */}
          {contactPhone(r.patient) && (
            <button type="button" className={r.patient.telegram ? 'btn small' : 'btn small primary'} disabled={greet.isPending}
              aria-label={`Поздравить в WhatsApp: ${r.patient.fullName}`} title="Откроется WhatsApp с готовым текстом" onClick={() => greet.mutate('WHATSAPP')}>{r.patient.telegram ? 'Поздравить в WhatsApp' : '🎉 Поздравить'}</button>
          )}
          {!r.patient.telegram && !contactPhone(r.patient) && <NoPhone onOpen={onOpen ? () => onOpen(r.patient.id) : undefined} />}
        </span>
      )}
    </li>
  )
}
