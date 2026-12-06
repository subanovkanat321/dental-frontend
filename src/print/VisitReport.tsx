import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { docDate } from './paper'
import { PrintSheet } from './PrintSheet'
import { Spinner } from '../layout/Loading'
import { ActionMenu, type ActionItem } from '../layout/ActionMenu'
import { type ReportDraft } from './reportDraft'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']

/**
 * «✍️ Написать ▾» в строке «💬 Сообщение от врача» блока «Отправить пациенту»: самому, с ИИ / по шаблону, прежний вариант ИИ.
 */
export function ReportWriteMenu({ report, again }: { report: ReportDraft; again: boolean }) {
  const { make, saved, aiOn } = report
  const write = aiOn ? 'AI' : 'TEMPLATE'
  const items: ActionItem[] = [
    { label: 'Написать самому', icon: 'edit', hint: 'без ИИ: приветствие и план уже вставлены', onSelect: () => make.mutate('SELF') },
    ...(saved ? [{ label: 'Прежний вариант ИИ', icon: 'ai' as const, hint: 'тот, что ИИ уже написал', onSelect: () => report.open(saved.current, 'AI') }] : []),
    { label: aiOn ? (saved ? 'С ИИ ✨ заново' : 'С ИИ ✨') : 'По шаблону', icon: aiOn ? 'ai' : 'doc',
      hint: aiOn ? 'без имени и телефона пациента — вы проверите' : 'из данных приёма — вы дополните', onSelect: () => make.mutate(write) },
  ]
  return (
    <ActionMenu label={again ? 'Написать новое' : 'Написать'} content={again ? '✍️ Написать новое' : '✍️ Написать'}
      className="btn small send-act-btn" align="right" items={items} disabled={make.isPending} />
  )
}

/**
 * Текст «💬 Сообщения от врача» в блоке «Отправить пациенту» (черновик есть): правка, «Указать мой номер» и печать.
 * «🔍 Как увидит пациент» — общий просмотр блока (`onPreview`): пациент получит одно сообщение — шапка, этот текст,
 * памятка, документ, телефоны (2026-12-06, владелец), поэтому отдельного просмотра только этого текста нет.
 * Отправляет общий блок — здесь кнопок отправки нет.
 */
export function ReportEditor({ appointment: a, me, report, onPreview, previewing = false }: {
  appointment: Appointment; me: Me; report: ReportDraft; onPreview: () => void; previewing?: boolean
}) {
  const { draft, mode, text, setText, make, saved, aiOn } = report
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
  if (!draft) return null
  const own = a.doctorId != null && a.doctorId === me.doctorId
  return (
    <div className="send-more send-report">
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
        <button type="button" className="btn small" disabled={previewing || !text.trim()} onClick={onPreview}>
          {previewing && <Spinner />}🔍 Как увидит пациент</button>
        <button type="button" className="link" onClick={() => setPrinting(true)}>🖨 Печать</button>
        <button type="button" className="link" onClick={() => report.clear(false)}>Убрать текст</button>
        {draft.ai && saved?.previous && <button type="button" className="link" onClick={report.restore}>↩ Вернуть прежний вариант</button>}
      </div>
      {!draft.ai && mode !== 'SELF' && draft.aiAvailable && !aiOn && <AiSwitch me={me} onOn={() => make.mutate('AI')} />}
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
