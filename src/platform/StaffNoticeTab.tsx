import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { SubHelp } from '../layout/PageHead'
import { Loading } from '../layout/Loading'
import { ask } from '../lib/confirm'
import { shortDate } from '../lib/time'
import { staffDative } from './staffNotice'

type Notice = Schemas['StaffNoticesNotice']
type Audience = Notice['audience']

/** Подпись, с которой бот присылает уведомление (бэкенд: StaffNotices.TITLE); в колокольчике — заголовок. */
export const NOTICE_HEAD = '📣 Уведомление от команды Tish'

/** Сервер принимает не длиннее (StaffNotices.MAX_LENGTH). */
export const NOTICE_MAX = 1000

/** Какие клиники: все или одна (её выбирают поиском). */
type Scope = 'ALL' | 'CLINIC'
/** Кто в клинике: все сотрудники, только врачи (V370) или только руководители (только для всех клиник). */
type Who = 'STAFF' | 'DOCTORS' | 'ADMINS'

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'ALL', label: 'Всем клиникам' },
  { value: 'CLINIC', label: 'Одной клинике' },
]

const WHO: { value: Who; label: string }[] = [
  { value: 'STAFF', label: 'Всем сотрудникам' },
  { value: 'DOCTORS', label: 'Только врачам' },
  { value: 'ADMINS', label: 'Только руководителям' },
]

/** Два выбора на экране → запрос сервера: audience и doctorsOnly. */
function toRequest(scope: Scope, who: Who): { audience: Audience; doctorsOnly: boolean } {
  if (who === 'ADMINS') return { audience: 'ADMINS', doctorsOnly: false }
  return { audience: scope, doctorsOnly: who === 'DOCTORS' }
}

function audienceText(n: Notice): string {
  if (n.audience === 'ADMINS') return 'руководителям'
  if (n.audience === 'CLINIC') {
    const clinic = n.clinicName ? `клинике «${n.clinicName}»` : 'одной клинике'
    return n.doctorsOnly ? `врачам: ${clinic}` : clinic
  }
  return n.doctorsOnly ? 'врачам всех клиник' : 'всем сотрудникам'
}

/**
 * «Рассылка клиникам → Уведомление всем» (владелец, V342): любой текст сотрудникам клиник — всем клиникам или одной
 * (поиск по названию); всем сотрудникам, только врачам (V370) или только руководителям. Приходит в 🔔 колокольчик CRM и в выбранный сотрудником канал (бот или приложение); пациентам —
 * никогда. Сколько получат — считает сервер (подтверждение «Отправить N сотрудникам?»); чаще раза в 2 минуты сервер
 * не даст (429). Справа — как увидит сотрудник и журнал отправленных.
 */
/** Сколько клиник показать без поиска */
const CLINICS_SHOWN = 8

export function StaffNoticeTab() {
  const client = useQueryClient()
  const clinics = useQuery({ queryKey: ['platform-clinics'], queryFn: () => unwrap(api.GET('/api/platform/clinics')) })
  const [text, setText] = useState('')
  const [scope, setScope] = useState<Scope>('ALL')
  const [who, setWho] = useState<Who>('STAFF')
  const [clinicId, setClinicId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const { audience, doctorsOnly } = toRequest(scope, who)
  const ready = audience !== 'CLINIC' || clinicId != null
  const count = useQuery({
    queryKey: ['staff-notice-count', audience, doctorsOnly, audience === 'CLINIC' ? clinicId : null],
    queryFn: () => unwrap(api.GET('/api/platform/staff-notices/count', {
      params: { query: { audience, doctorsOnly, clinicId: audience === 'CLINIC' ? clinicId ?? undefined : undefined } },
    })),
    enabled: ready,
  })
  const history = useQuery({
    queryKey: ['staff-notices'],
    queryFn: () => unwrap(api.GET('/api/platform/staff-notices')),
    // Отправка идёт в фоне — пока не закончилась, обновляем журнал
    refetchInterval: (q) => (q.state.data ?? []).some((n) => !n.finishedAt) ? 3000 : false,
  })
  const send = useMutation<Notice, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/platform/staff-notices', {
      body: { text, audience, doctorsOnly, clinicId: audience === 'CLINIC' ? clinicId ?? undefined : undefined },
    })),
    onSuccess: () => {
      setText('')
      void client.invalidateQueries({ queryKey: ['staff-notices'] })
    },
  })
  // Демо-клинике сервер не шлёт — её и не предлагаем
  const list = (clinics.data ?? []).filter((c) => !c.demo)
  const q = query.trim().toLowerCase()
  const found = q ? list.filter((c) => (c.name ?? '').toLowerCase().includes(q)) : list
  const chosen = list.find((c) => c.id === clinicId)
  // Клиник много — без поиска не стена радиокнопок: первые, а выбранная — всегда на виду
  const shown = found.length > CLINICS_SHOWN ? [...found.slice(0, CLINICS_SHOWN), ...(chosen && !found.slice(0, CLINICS_SHOWN).includes(chosen) ? [chosen] : [])] : found
  const pickScope = (next: Scope) => {
    send.reset()
    setScope(next)
    // Руководителей одной клиники сервер отдельно не выбирает — тогда всем её сотрудникам
    if (next === 'CLINIC' && who === 'ADMINS') setWho('STAFF')
  }
  const n = count.data?.recipients
  const submit = async () => {
    // Число — свежее, с сервера: за время набора текста сотрудники могли добавиться
    const fresh = (await count.refetch()).data?.recipients ?? n
    if (fresh == null) return
    // Одной клинике — с её названием: в списке похожих имён легко промахнуться
    const where = audience === 'CLINIC' && chosen ? ` клиники «${chosen.name}»` : ''
    if (await ask(`Отправить ${staffDative(fresh)}${where}?`, { ok: 'Отправить' })) send.mutate()
  }
  const sent = history.data ?? []
  const fieldError = send.error?.fieldErrors.text ?? send.error?.fieldErrors.audience ?? send.error?.fieldErrors.clinicId
  return (
    <>
      <SubHelp title="Уведомление всем">Придёт сотрудникам всех клиник или одной — всем (врачам, руководителям, регистратуре, ассистентам)
        или только врачам — в колокольчик в приложении
        и в бот Tish (или уведомлением в приложение, если сотрудник так выбрал). Пациентам не приходит. Отменить нельзя; не чаще раза в 2 минуты.
        Не пишите сюда данные пациентов.</SubHelp>
      <div className="page-grid broadcast-grid">
        <section className="card-block broadcast-form">
          <h2>Уведомление сотрудникам</h2>
          <form className="form" aria-label="Уведомление всем" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <label className="field"><span>Текст — без данных пациентов · <span className="num">{text.length} / {NOTICE_MAX}</span></span>
              <textarea rows={6} maxLength={NOTICE_MAX} required value={text} placeholder="Например: сегодня в 22:00 обновление, приложение не откроется 5 минут"
                onChange={(e) => { send.reset(); setText(e.target.value) }} /></label>
            <div className="segments" role="group" aria-label="Кому">
              {SCOPES.map((a) => (
                <button key={a.value} type="button" aria-pressed={scope === a.value} onClick={() => pickScope(a.value)}>{a.label}</button>
              ))}
            </div>
            {scope === 'CLINIC' && (
              <>
                <label className="field"><span>Найти клинику{chosen ? <> · выбрана «{chosen.name}»</> : null}</span>
                  <input type="search" value={query} placeholder="Название клиники" onChange={(e) => setQuery(e.target.value)} /></label>
                <div className="checks" role="radiogroup" aria-label="Клиника">
                  {shown.map((c) => (
                    <label key={c.id} className="check"><input type="radio" name="notice-clinic" checked={clinicId === c.id}
                      onChange={() => { send.reset(); setClinicId(c.id) }} /> {c.name}</label>
                  ))}
                  {!shown.length && <p className="hint">Ничего не нашлось</p>}
                  {found.length > CLINICS_SHOWN && <p className="hint small">Ещё {found.length - CLINICS_SHOWN} — начните вводить название</p>}
                </div>
                {clinicId == null && <p className="hint small">Выберите клинику — тогда можно отправить</p>}
              </>
            )}
            <div className="segments" role="group" aria-label="Кто получит">
              {WHO.filter((w) => scope === 'ALL' || w.value !== 'ADMINS').map((w) => (
                <button key={w.value} type="button" aria-pressed={who === w.value} onClick={() => { send.reset(); setWho(w.value) }}>{w.label}</button>
              ))}
            </div>
            {clinics.error && <p className="error" role="alert">Клиники не загрузились: {clinics.error.message}</p>}
            {count.error && <p className="error" role="alert">{count.error.message}</p>}
            {ready && n != null && (
              <p className="hint" aria-live="polite">Получат: <span className="num">{n}</span>{count.data && count.data.telegram < n
                ? <> · с Telegram: <span className="num">{count.data.telegram}</span>, остальным — только колокольчик и приложение</> : null}</p>
            )}
            {send.error && <p className="error" role="alert">{fieldError ?? send.error.message}</p>}
            {send.isSuccess && <p className="tone-ok" role="status">Отправляется {staffDative(send.data.recipients)} — итог появится в журнале</p>}
            <button type="submit" className="btn primary" disabled={send.isPending || !text.trim() || !ready || !n}>Отправить</button>
          </form>
        </section>
        <section className="card-block" aria-label="Как увидит сотрудник">
          <h2>Как увидит сотрудник</h2>
          <div className="msg-preview">
            <div className="msg-bubble" aria-label="Предпросмотр уведомления">{NOTICE_HEAD}{'\n\n'}{text.trim()
              ? text : <span className="hint">Здесь появится ваш текст</span>}</div>
          </div>
          <p className="hint small">То же — в колокольчике CRM у каждого получателя (хранится 30 дней).</p>
        </section>
        <section className="card-block" aria-label="Журнал уведомлений">
          <h2>Отправленные{sent.length > 0 && <span className="hint num"> · {sent.length}</span>}</h2>
          {history.error && <p className="error" role="alert">Журнал не загрузился: {history.error.message}</p>}
          {history.isPending ? <Loading /> : !history.error && (sent.length ? (
            <ul className="broadcast-history" aria-label="Отправленные уведомления">
              {sent.map((b) => (
                <li key={b.id}>
                  <span className="broadcast-text">{b.text}</span>
                  <span className="hint small">{shortDate(b.sentAt, true)} · {b.sentByMe ? 'вы' : 'другой владелец'} · {audienceText(b)} · получателей: {b.recipients}
                    {' · '}{b.finishedAt ? `в бот: ${b.telegram}, в приложение: ${b.app}` : 'отправляется…'}</span>
                </li>
              ))}
            </ul>
          ) : <p className="hint">Уведомлений ещё не было.</p>)}
        </section>
      </div>
    </>
  )
}
