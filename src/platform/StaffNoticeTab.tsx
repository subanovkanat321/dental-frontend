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

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'ALL', label: 'Всем сотрудникам' },
  { value: 'ADMINS', label: 'Только руководителям' },
  { value: 'CLINIC', label: 'Одной клинике' },
]

function audienceText(n: Notice): string {
  if (n.audience === 'ADMINS') return 'руководителям'
  if (n.audience === 'CLINIC') return n.clinicName ? `клинике «${n.clinicName}»` : 'одной клинике'
  return 'всем сотрудникам'
}

/**
 * «Рассылка клиникам → Уведомление всем» (владелец, V342): любой текст сотрудникам клиник — всем, руководителям или
 * одной клинике. Приходит в 🔔 колокольчик CRM и в выбранный сотрудником канал (бот или приложение); пациентам —
 * никогда. Сколько получат — считает сервер (подтверждение «Отправить N сотрудникам?»); чаще раза в 2 минуты сервер
 * не даст (429). Справа — как увидит сотрудник и журнал отправленных.
 */
export function StaffNoticeTab() {
  const client = useQueryClient()
  const clinics = useQuery({ queryKey: ['platform-clinics'], queryFn: () => unwrap(api.GET('/api/platform/clinics')) })
  const [text, setText] = useState('')
  const [audience, setAudience] = useState<Audience>('ALL')
  const [clinicId, setClinicId] = useState<number | null>(null)
  const ready = audience !== 'CLINIC' || clinicId != null
  const count = useQuery({
    queryKey: ['staff-notice-count', audience, audience === 'CLINIC' ? clinicId : null],
    queryFn: () => unwrap(api.GET('/api/platform/staff-notices/count', {
      params: { query: { audience, clinicId: audience === 'CLINIC' ? clinicId ?? undefined : undefined } },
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
      body: { text, audience, clinicId: audience === 'CLINIC' ? clinicId ?? undefined : undefined },
    })),
    onSuccess: () => {
      setText('')
      void client.invalidateQueries({ queryKey: ['staff-notices'] })
    },
  })
  // Демо-клинике сервер не шлёт — её и не предлагаем
  const list = (clinics.data ?? []).filter((c) => !c.demo)
  const n = count.data?.recipients
  const submit = async () => {
    // Число — свежее, с сервера: за время набора текста сотрудники могли добавиться
    const fresh = (await count.refetch()).data?.recipients ?? n
    if (fresh == null) return
    if (await ask(`Отправить ${staffDative(fresh)}?`, { ok: 'Отправить' })) send.mutate()
  }
  const sent = history.data ?? []
  const fieldError = send.error?.fieldErrors.text ?? send.error?.fieldErrors.audience ?? send.error?.fieldErrors.clinicId
  return (
    <>
      <SubHelp title="Уведомление всем">Придёт сотрудникам клиник — врачам, руководителям, регистратуре, ассистентам — в колокольчик в приложении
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
              {AUDIENCES.map((a) => (
                <button key={a.value} type="button" aria-pressed={audience === a.value} onClick={() => { send.reset(); setAudience(a.value) }}>{a.label}</button>
              ))}
            </div>
            {audience === 'CLINIC' && (
              <label className="field"><span>Клиника</span>
                <select value={clinicId ?? ''} onChange={(e) => setClinicId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Выберите клинику</option>
                  {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
            )}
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
