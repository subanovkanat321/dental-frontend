import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { contactPhone } from '../lib/guardian'
import { shortDate } from '../lib/time'
import { docDate } from './paper'
import { PrintSheet } from './PrintSheet'
import { DocPreview } from './DocPreview'
import { Spinner } from '../layout/Loading'
import { ActionMenu, type ActionItem } from '../layout/ActionMenu'
import { errorText, VIA_TEXT, type ReportDraft } from './reportDraft'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Preview = Schemas['VisitReportsPreview']

/**
 * Строка «💬 Сообщение от врача» в блоке «Отправить пациенту»: черновика нет — «Написать ▾» (самому, с ИИ / по шаблону,
 * прежний вариант ИИ); есть — текст для правки, «Указать мой номер», «🔍 Просмотр» точного текста с сервера и печать.
 * Отправляет общий блок — здесь кнопок отправки нет.
 */
export function ReportEditor({ appointment: a, me, report, last }: {
  appointment: Appointment; me: Me; report: ReportDraft; last: Schemas['VisitReportsSent'] | null
}) {
  const id = a.id
  const { draft, mode, text, setText, make, saved, aiOn } = report
  const [preview, setPreview] = useState<Preview | null>(null)
  const [printing, setPrinting] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  // «Написать самому» — курсор сразу под приветствием: там пустая строка для своих слов
  useEffect(() => {
    if (draft && mode === 'SELF' && area.current) {
      const at = (draft.text ?? '').indexOf('\n\n')
      area.current.focus()
      if (at >= 0) area.current.setSelectionRange(at + 2, at + 2)
    }
  }, [draft, mode])
  const check = useMutation<Preview, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/visit-report/preview', {
      params: { path: { id } }, body: { text, doctorPhone: report.withPhone },
    })),
    onSuccess: setPreview,
  })
  const write = aiOn ? 'AI' : 'TEMPLATE'
  if (!draft) {
    const items: ActionItem[] = [
      { label: 'Написать самому', icon: 'edit', hint: 'без ИИ: приветствие и план уже вставлены', onSelect: () => make.mutate('SELF') },
      ...(saved ? [{ label: 'Прежний вариант ИИ', icon: 'ai' as const, hint: 'тот, что ИИ уже написал', onSelect: () => report.open(saved.current, 'AI') }] : []),
      { label: aiOn ? (saved ? 'С ИИ ✨ заново' : 'С ИИ ✨') : 'По шаблону', icon: aiOn ? 'ai' : 'doc',
        hint: aiOn ? 'без имени и телефона пациента — вы проверите' : 'из данных приёма — вы дополните', onSelect: () => make.mutate(write) },
    ]
    return (
      <div className="send-row-more">
        <ActionMenu label={last ? 'Написать новое' : 'Написать'} className="link" items={items} disabled={make.isPending} />
        {last && <span className="hint small">отправлено {shortDate(last.sentAt!)} {VIA_TEXT[last.via!]}</span>}
        {make.isPending && <span className="hint small"><Spinner />{make.variables === 'AI' ? 'ИИ пишет…' : 'Составляем…'}</span>}
        {make.error && <p className="error small" role="alert">{errorText(make.error)}</p>}
      </div>
    )
  }
  const own = a.doctorId != null && a.doctorId === me.doctorId
  return (
    <div className="send-row-more send-report">
      {preview ? (
        <DocPreview label="сообщение от врача" messageLabel="Предпросмотр сообщения" text={preview.text ?? ''}
          telegram={preview.telegram} phone={contactPhone(a.patient)} parts={preview.parts} sendable={false}
          hint={<p className="hint small">Так увидит пациент{preview.lang === 'KY' ? ' · на кыргызском, как у него в боте' : ''}.</p>}
          paper={{ render: () => <ReportPaper appointment={a} text={text} /> }}
          note={(c) => preview.review && (
            <p className="hint small" role="note" aria-label="Оценка приёма">
              ⭐ В конце спросим «Как прошёл приём?»{c === 'TELEGRAM' ? ' — кнопки ⭐1–5 под сообщением' : ' — ссылка на оценку'}.
            </p>
          )}
          onTelegram={() => {}} onWhatsapp={() => {}} onPrint={() => setPrinting(true)}
          onClose={() => setPreview(null)} closeText="Изменить" />
      ) : (
        <>
          <p className="hint small">{mode === 'SELF' ? 'Своими словами — приветствие и план лечения уже вставлены'
            : draft.ai ? '✨ Написал ИИ по данным приёма — проверьте' : 'По шаблону из данных приёма — дополните своими словами'}
            {draft.lang === 'KY' ? ' · пациент читает на кыргызском' : ''}</p>
          <textarea ref={area} className="visit-report-text" aria-label="Текст сообщения" rows={8} maxLength={4000} value={text}
            placeholder="Что сделали сегодня, что дальше, когда позвонить…" onChange={(e) => setText(e.target.value)} />
          {draft.doctorPhone && (
            <label className="check">
              <input type="checkbox" checked={report.withPhone} onChange={(e) => report.setWithPhone(e.target.checked)} />
              <span>{own ? 'Указать мой номер' : 'Указать номер врача'} в подписи · <span className="num">{draft.doctorPhone}</span></span>
            </label>
          )}
          <div className="actions">
            <button type="button" className="btn small" disabled={check.isPending || !text.trim()} onClick={() => check.mutate()}>
              {check.isPending && <Spinner />}🔍 Просмотр</button>
            <button type="button" className="link" onClick={() => report.clear(false)}>Убрать текст</button>
            {draft.ai && saved?.previous && <button type="button" className="link" onClick={report.restore}>↩ Вернуть прежний вариант</button>}
          </div>
          {!draft.ai && mode !== 'SELF' && draft.aiAvailable && !aiOn && <AiSwitch me={me} onOn={() => make.mutate('AI')} />}
        </>
      )}
      {check.error && <p className="error small" role="alert">{errorText(check.error)}</p>}
      {printing && (
        <PrintSheet title="После приёма" onClose={() => setPrinting(false)}>
          {() => <ReportPaper appointment={a} text={text} />}
        </PrintSheet>
      )}
    </div>
  )
}

/** Лист «После приёма»: пациент, дата и текст сообщения — в окне печати и в «🔍 Просмотре» одно и то же. */
function ReportPaper({ appointment: a, text }: { appointment: Appointment; text: string }) {
  return (
    <>
      <h1>После приёма</h1>
      <dl>
        <dt>Пациент</dt><dd>{a.patient.fullName}</dd>
        <dt>Приём</dt><dd>{docDate(a.startAt)}</dd>
      </dl>
      <div className="memo-body">{text}</div>
    </>
  )
}

/**
 * Включить ИИ для отчётов клиники — решает админ: в ИИ уходит только клиническое (услуга, зубы,
 * план, заметка без телефонов), без имени и телефона пациента. Памятка в ИИ не уходит.
 */
function AiSwitch({ me, onOn }: { me: Me; onOn: () => void }) {
  const client = useQueryClient()
  const turn = useMutation<Schemas['VisitReportControllerAiSetting'], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/clinic/visit-report-ai', { body: { on: true } })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['visit-report-ai'] })
      onOn()
    },
  })
  if (!me.admin && !me.platform) {
    return <p className="hint small">✨ ИИ пишет сообщение понятнее — его может включить руководитель клиники.</p>
  }
  return (
    <div className="ai-switch">
      <p className="hint small">✨ ИИ напишет понятнее и на языке пациента. В ИИ уходят только данные приёма — без имени и
        телефона пациента; уход дома — всегда ваша памятка. Разбор диктовки включается отдельно: «Настройки → Клиника в Tish → ИИ в клинике».</p>
      <button type="button" className="btn small" disabled={turn.isPending} onClick={() => turn.mutate()}>Включить ИИ для отчётов клиники</button>
      {turn.error && <p className="error small" role="alert">{turn.error.message}</p>}
    </div>
  )
}
