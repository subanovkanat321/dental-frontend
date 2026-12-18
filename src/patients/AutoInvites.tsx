import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { Loading, Spinner } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { EmptyState } from '../layout/EmptyState'
import { whenHistorySettled } from '../lib/back'
import { addDays, dateOf, dayTitle, shortDay, timeOf, todayIn } from '../lib/time'
import { autoInvitesKey as key, type Booked } from './autoInvitesQuery'
import { CalmRow } from './CalmList'

type List = Schemas['AutoComebacksInvitedList']
type Invited = Schemas['AutoComebacksInvited']
type Run = NonNullable<List['lastRun']>

/** Сколько строк за раз. */
const PAGE = 50

/** Почему позвали — как карточки «Позвать снова», без рода (пола в базе нет). */
const WHY: Record<Invited['reason'], string> = {
  PLAN: 'План не закончен',
  RECALL: 'Пора на осмотр',
  NO_SHOW: 'Неявка',
  CANCELLED: 'Отмена записи',
}

const CHANNEL: Record<Invited['channel'], string> = { TELEGRAM: 'Telegram', WHATSAPP: 'WhatsApp' }


function dayLabel(day: string, today: string): string {
  if (day === today) return 'Сегодня'
  if (day === addDays(today, -1)) return 'Вчера'
  return dayTitle(day)
}

/** '2026-12-19T…' → «19.12» по Бишкеку. */
function ddmm(instant: string): string {
  const day = dateOf(instant)
  return `${day.slice(8)}.${day.slice(5, 7)}`
}

/** «📨 Tish позвал сам: 5 за 7 дней · записались 2 ›» — строка в «Позвать снова»; ничего не звал и выключено — нет строки. */
export function AutoInvitesLine({ data, onShow }: { data: List | undefined; onShow: () => void }) {
  if (!data || (!data.enabled && data.all === 0)) return null
  const count = data.week > 0 || data.all === 0 ? `${data.week} за 7 дней` : `${data.all} за 30 дней`
  return (
    <button type="button" className="cb-auto-line" onClick={onShow}>
      <span aria-hidden="true">📨</span>
      <span className="cb-auto-text">Tish позвал сам: <b className="num">{count}</b>
        {data.booked > 0 && <> · записались <b className="num">{data.booked}</b></>}</span>
      <span className="cb-auto-arrow" aria-hidden="true">›</span>
    </button>
  )
}

/**
 * «Не дошло» последнего запуска — только числа (имён в данных нет: недошедшее приглашение не сохраняется, пациент так и
 * остаётся в «Позвать снова»).
 */
function RunProblems({ run }: { run: Run }) {
  if (run.failed === 0 && run.noTelegram === 0) return null
  const parts = [
    run.failed > 0 ? `не дошло ${run.failed} — пациент удалил чат с ботом или бот выключен` : null,
    run.noTelegram > 0 ? `не позвали ${run.noTelegram} — нет Telegram, а WhatsApp клиники не отправил сам` : null,
  ].filter(Boolean)
  return (
    <p className="cb-auto-warn" role="status">
      Последний раз, {shortDay(run.day)}: {parts.join('; ')}. Они остались в «Позвать снова» — позовите их сами.
    </p>
  )
}

/**
 * «Кого позвал Tish» (бэкенд `/api/comebacks/auto`): автоматические приглашения за 30 дней по дням — пациент, почему позвали,
 * канал и итог «записались ДД.ММ» по правилу «Tish вернул» (запись не позже 30 дней после приглашения). Нажатие — карточка
 * пациента. Права — как у «Позвать снова»: решает сервер.
 */
export function AutoInvitesSheet({ onClose, onOpen }: { onClose: () => void; onOpen: (patientId: number) => void }) {
  const [booked, setBooked] = useState<Booked>('ANY')
  const [limit, setLimit] = useState(PAGE)
  const list = useQuery({
    queryKey: key(booked, limit),
    queryFn: () => unwrap(api.GET('/api/comebacks/auto', { params: { query: { booked, limit } } })),
    placeholderData: keepPreviousData,
  })
  const today = todayIn()
  const d = list.data
  const days: [string, Invited[]][] = []
  for (const i of d?.invites ?? []) {
    const day = dateOf(i.sentAt)
    const last = days.at(-1)
    if (last && last[0] === day) last[1].push(i)
    else days.push([day, [i]])
  }
  const pick = (b: Booked) => { setBooked(b); setLimit(PAGE) }
  const chips: [Booked, string, number][] = d ? [['ANY', 'Все', d.all], ['BOOKED', 'Записались', d.booked],
    ['NOT_BOOKED', 'Не записались', d.all - d.booked]] : []
  return (
    <Sheet label="Кого позвал Tish" title="Кого позвал Tish" onClose={onClose} wide>
      <div className="cb-auto calm-stack">
        {list.isPending ? <Loading />
          : list.error ? <p className="error">{list.error.message}</p>
            : d && (
              <>
                <p className="calm-note">
                  Приглашения, которые Tish отправил сам за 30 дней.{d.enabled ? '' : ' Сейчас автоприглашения выключены.'} «Записались» —
                  запись не позже 30 дней после приглашения, как в «Tish вернул».
                </p>
                {d.lastRun && <RunProblems run={d.lastRun} />}
                {d.all > 0 && (
                  <div className="cb-tools" role="group" aria-label="Итог">
                    {chips.map(([value, title, n]) => (
                      <button key={value} type="button" className="chip cb-sent-chip" aria-pressed={booked === value}
                        onClick={() => pick(value)}>{title} <span className="num">{n}</span></button>
                    ))}
                  </div>
                )}
                {d.all === 0 ? (
                  <EmptyState fill title="Tish пока никого не звал">
                    {d.enabled ? 'Список появится после первого приглашения.' : 'Включите в «Настройки → Привлечение пациентов → Позвать снова».'}
                  </EmptyState>
                ) : d.total === 0 ? <EmptyState fill title="По этому отбору никого" /> : days.map(([day, rows]) => (
                  <section key={day} className="calm-day" aria-label={dayLabel(day, today)}>
                    <h3>{dayLabel(day, today)}</h3>
                    <ul className="calm-list">
                      {rows.map((i) => (
                        <CalmRow key={i.id} open={() => { onClose(); whenHistorySettled(() => onOpen(i.patientId)) }} name={i.fullName}
                          sub={WHY[i.reason]}
                          meta={(
                            <>
                              {i.bookedAt
                                ? <span className="calm-meta-strong cb-auto-booked" title={i.visitAt ? `Приём ${ddmm(i.visitAt)}` : undefined}>
                                  записались {ddmm(i.bookedAt)}</span>
                                : <span>пока без записи</span>}
                              <span>{CHANNEL[i.channel]} · {timeOf(i.sentAt)}</span>
                            </>
                          )} />
                      ))}
                    </ul>
                  </section>
                ))}
                {(d.invites ?? []).length < d.total && (
                  <button type="button" className="btn comeback-more" disabled={list.isFetching} onClick={() => setLimit(limit + PAGE)}>
                    {list.isFetching ? <><Spinner />Загрузка…</> : 'Показать ещё'}</button>
                )}
              </>
            )}
      </div>
    </Sheet>
  )
}
