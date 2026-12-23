import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useEffect, useState } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { useMe } from '../api/me'
import { haptic, openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { formatPhone, shortDate } from '../lib/time'
import { useClose } from '../lib/useClose'
import { EmptyState } from '../layout/EmptyState'
import { Loading, Spinner } from '../layout/Loading'
import { HeadTools, SubHelp } from '../layout/PageHead'
import { CalmRow } from './CalmList'
import { isLate, QUESTION_LATE_MS } from '../lib/late'
import { plural } from '../lib/plural'
import { HANDOFF_REASON_TEXT } from './handoffReasons'
import { useUnsaved } from '../lib/unsaved'

type Question = Schemas['PatientQuestionsQuestionView']

/** Список вопросов: ждут ответа (старые сверху) или отвеченные и закрытые. */
function useQuestions(done: boolean) {
  return useQuery({
    queryKey: ['patient-questions', 'list', done],
    queryFn: () => unwrap(api.GET('/api/patient-questions', { params: { query: { done } } })),
  })
}

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

/** Кто спросил: имя из карточки или «нет в базе» — человек написал боту впервые. */
function who(q: Question): string {
  return q.patientName ?? 'Нет в базе клиники'
}

/**
 * ИИ предложил запись, перенос или отмену, пациент нажал «✅ Да» в боте — бот это сделал (этап 2). null — нет.
 */
function aiActionText(q: Question): string | null {
  if (q.aiAction === 'BOOKED') return '🤖 ИИ записал (пациент подтвердил)'
  if (q.aiAction === 'RESCHEDULED') return '🤖 ИИ перенёс запись (пациент подтвердил)'
  if (q.aiAction === 'CANCELLED') return '🤖 ИИ отменил запись (пациент подтвердил)'
  return null
}

/**
 * Кто ответил — коротко для строки «Отвеченных»: «ответил ИИ», «ИИ записал», «автоответ» или «ответил сотрудник»
 * (в том числе после передачи от ИИ) — подробности в вопросе справа.
 */
function answeredBy(q: Question): string {
  if (q.aiAction === 'BOOKED') return 'ИИ записал'
  if (q.aiAction === 'RESCHEDULED') return 'ИИ перенёс'
  if (q.aiAction === 'CANCELLED') return 'ИИ отменил'
  if (q.aiOutcome === 'TEMPLATE') return 'автоответ'
  return q.aiOutcome === 'ANSWERED' ? 'ответил ИИ' : 'ответил сотрудник'
}

/**
 * Сводка за 7 дней одной тихой строкой (ИИ-админ, п.6): «За 7 дней: 12 вопросов · ИИ ответил сам на 7 · записал 2 ·
 * ночью 4». Ночь — 21:00–09:00, как в утренней сводке: видно, что заявки не теряются, пока регистратура спит.
 * Отчёт руководителю (бэклог 2026-12-16): «ждали ответа больше часа» — дневные вопросы, где нужен был человек;
 * «написали и не записались» — раскрывается списком, нажатие открывает последний вопрос человека.
 * Писем не было — строки нет.
 */
function WeekLine({ onOpen }: { onOpen: (id: number) => void }) {
  const week = useQuery({
    queryKey: ['patient-questions', 'week'],
    queryFn: () => unwrap(api.GET('/api/patient-questions/week')),
  })
  const w = week.data
  if (!w?.asked) return null
  const parts = [`За 7 дней: ${w.asked} ${plural(w.asked, 'вопрос', 'вопроса', 'вопросов')}`]
  if (w.aiAnswered) parts.push(`ИИ ответил сам на ${w.aiAnswered}`)
  if (w.aiBooked) parts.push(`записал ${w.aiBooked}`)
  if (w.night) parts.push(`ночью (21–09) ${w.night}`)
  if (w.slow) parts.push(`ждали ответа больше часа: ${w.slow}`)
  const lost = w.lost
  return (
    <>
      <p className="hint small num q-week" aria-label="Вопросы за 7 дней">💬 {parts.join(' · ')}</p>
      {Boolean(w.notBooked) && (
        <details className="cb-more q-lost">
          <summary>Написали и не записались: <span className="num">{w.notBooked}</span></summary>
          <ul className="q-lost-list" aria-label="Написали и не записались">
            {lost.map((l) => (
              <li key={l.questionId}>
                <button type="button" className="link" onClick={() => onOpen(l.questionId)}>
                  {l.name ?? 'Нет в базе клиники'}
                </button>
                <span className="hint small"> · {l.channel === 'WHATSAPP' ? 'WhatsApp' : 'Telegram'} · {shortDate(l.askedAt, true)}</span>
              </li>
            ))}
          </ul>
          {w.notBooked > lost.length && <p className="hint small">Показаны последние {lost.length}.</p>}
        </details>
      )}
    </>
  )
}

/**
 * «Пациенты → Вопросы»: что пациенты написали боту (не запись и не отзыв). Сервер показывает только
 * тех, кого сотрудник видит: регистратура и админ — всех, врач при «независимых врачах» — своих.
 */
export function QuestionsTab({ selected, onOpen }: { selected: number | null; onOpen: (id: number) => void }) {
  const [done, setDone] = useState(false)
  // «Чьи»: все, мои или ничьи — в «Ждут ответа», где диалоги делят между собой (V510 бэкенда)
  const [owner, setOwner] = useState<'all' | 'mine' | 'free'>('all')
  const list = useQuestions(done)
  const shown = (list.data?.questions ?? []).filter((q) => done || owner === 'all' || (owner === 'mine' ? q.mine : q.assigneeId == null))
  return (
    <>
      <HeadTools>
        <div className="segments" role="tablist" aria-label="Какие вопросы">
          {([[false, 'Ждут ответа'], [true, 'Отвеченные']] as const).map(([key, title]) => (
            <button key={title} type="button" role="tab" aria-selected={done === key} aria-pressed={done === key} onClick={() => setDone(key)}>{title}</button>
          ))}
        </div>
      </HeadTools>
      {!done && (
        <div className="segments" role="group" aria-label="Чьи вопросы">
          {([['all', 'Все'], ['mine', 'Мои'], ['free', 'Без ответственного']] as const).map(([key, title]) => (
            <button key={key} type="button" aria-pressed={owner === key} onClick={() => setOwner(key)}>{title}</button>
          ))}
        </div>
      )}
      <WeekLine onOpen={onOpen} />
      <ReplyStyleBox />
      {list.isPending && <Loading />}
      {list.error && <p className="error">{list.error.message}</p>}
      {list.isSuccess && list.data.botAi && (
        <SubHelp title="Вопросы">В боте пациентам сначала отвечает ИИ-помощник — его ответы в «Отвеченных» с пометкой «ответил ИИ», ответы сотрудников — «ответил сотрудник».
          Медицинский вопрос, жалобу или просьбу позвать человека он передаёт сюда, в «Ждут ответа».</SubHelp>
      )}
      {list.isSuccess && !shown.length && (
        <EmptyState fill title={done ? 'Отвеченных вопросов пока нет' : owner === 'all' ? 'Новых вопросов нет' : owner === 'mine' ? 'У вас нет вопросов' : 'Вопросов без ответственного нет'} />
      )}
      {list.isSuccess && shown.length > 0 && (
        <ul className="calm-list" aria-label="Вопросы пациентов">
          {shown.map((q) => (
            <CalmRow key={q.id} open={() => onOpen(q.id)} active={q.id === selected} name={who(q)}
              late={!done && q.status === 'NEW' && isLate(q.createdAt, QUESTION_LATE_MS) && 'Ждёт ответа больше 2 часов'}
              sub={q.text}
              meta={<>
                <span>{shortDate(q.createdAt!, true)}</span>
                {q.channel === 'WHATSAPP' && <span className="chip calm-flag">{q.waDoctorName ? `WhatsApp · ${q.waDoctorName}` : 'WhatsApp'}</span>}
                {!done && q.assigneeName && <span className="chip calm-flag">{q.mine ? 'Ведёте вы' : `Ведёт ${q.assigneeName}`}</span>}
                {q.status === 'CLOSED' ? <span>без ответа</span> : done ? <span>{answeredBy(q)}</span> : null}
              </>} />
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * «✍️ Мой стиль ответов» (V456) — только врачу: как он общается с пациентами. По этому и его прошлым ответам «✨ Черновик»
 * пишется его словами; отправляет он сам. Внизу — сколько черновиков он отправил без правок: когда почти все, можно думать
 * о том, чтобы ИИ отвечал сам (этап 2).
 */
function ReplyStyleBox() {
  const me = useMe().data
  const doctor = me?.doctorId != null
  const qc = useQueryClient()
  const style = useQuery({
    queryKey: ['reply-style'],
    queryFn: () => unwrap(api.GET('/api/patient-questions/style')),
    enabled: doctor,
  })
  const [about, setAbout] = useState<string | null>(null)
  const save = useMutation<Schemas['ReplyStylesView'], ApiError, string>({
    mutationFn: (text) => unwrap(api.PUT('/api/patient-questions/style', { body: { about: text } })),
    onSuccess: (v) => { qc.setQueryData(['reply-style'], v); setAbout(null) },
  })
  if (!doctor || !style.data) return null
  const v = style.data
  const value = about ?? v.about ?? ''
  return (
    <details className="card-block reply-style">
      <summary>✍️ Мой стиль ответов{v.about ? '' : ' — расскажите, как вы общаетесь'}</summary>
      <p className="hint small">«✨ Черновик ответа» пишется вашими словами: по этому описанию и вашим прошлым ответам
        ({v.examples} из последних). Отправляете всегда вы; внизу ответа пациент увидит «🤖 Ответ подготовлен ИИ, проверил врач».
        Диагнозы и лекарства ИИ не советует — даже вашим голосом.</p>
      <textarea aria-label="Как вы общаетесь с пациентами" rows={3} maxLength={1000} value={value}
        placeholder="Например: пишу на «вы», коротко и тепло, всегда говорю, что будет дальше, в конце — «Жду вас!»"
        onChange={(e) => setAbout(e.target.value)} />
      <div className="row">
        <button type="button" className="btn" disabled={about == null || save.isPending} onClick={() => save.mutate(value)}>
          {save.isPending ? <><Spinner />Сохраняем…</> : 'Сохранить'}</button>
        {save.isSuccess && about == null && <span className="hint small" role="status">Сохранено</span>}
      </div>
      {save.error && <p className="error" role="alert">{errorText(save.error)}</p>}
      {v.drafts > 0 && (
        <p className="hint small">Из последних {v.drafts} {plural(v.drafts, 'черновика', 'черновиков', 'черновиков')} в вашем стиле
          без правок отправлено {v.kept}.</p>
      )}
    </details>
  )
}

/** Вопрос из WhatsApp, а окно 24 ч закрыто: из Tish не отправить — только вручную (wa.me). */
function manualWhatsApp(q: Question): boolean {
  return q.channel === 'WHATSAPP' && !q.waWindowOpen
}

function replyHint(q: Question): string {
  if (q.channel !== 'WHATSAPP') return 'Ответ уйдёт пациенту в Telegram от имени клиники.'
  // Вопрос пришёл на номер врача (V440 бэкенда) — ответ уйдёт с того же номера: пациент видит один чат
  const from = q.waDoctorId != null ? `с номера врача${q.waDoctorName ? ` ${q.waDoctorName}` : ''}` : 'с номера клиники'
  return q.waWindowOpen ? `Ответ уйдёт пациенту в WhatsApp ${from} (окно 24 ч открыто).` : 'Текст можно написать здесь — кнопка откроет WhatsApp с ним.'
}

/**
 * Вопрос справа: текст, «✨ Черновик ответа» (ИИ, если клиника его включила) или «📝 Черновик по шаблону»
 * (без ИИ — из данных клиники), поле ответа и «Отправить» — ответ уходит пациенту в бот. Черновик сам ничего
 * не отправляет: попадает в поле, сотрудник проверяет. ИИ не ответил — сервер отдаёт шаблон с пометкой.
 */
export function QuestionPanel({ questionId, onClose, onOpenPatient }: {
  questionId: number
  onClose: () => void
  onOpenPatient: (patientId: number) => void
}) {
  const close = useClose(onClose)
  const me = useMe().data
  const client = useQueryClient()
  const question = useQuery({
    queryKey: ['patient-questions', 'one', questionId],
    queryFn: () => unwrap(api.GET('/api/patient-questions/{id}', { params: { path: { id: questionId } } })),
  })
  // Можно ли просить черновик — из того же списка (уже в кэше)
  const ai = useQuestions(false).data?.ai ?? false
  // ИИ отвечает пациентам в боте (и WhatsApp) — тогда у беседы кнопки «⏸ Остановить ИИ» / «▶ Вернуть боту»
  const botAi = useQuestions(false).data?.botAi ?? false
  const [text, setText] = useState('')
  // Черновик: null — ещё не просили; template — составлен по шаблону (ИИ выключен или недоступен)
  const [drafted, setDrafted] = useState<null | { template: boolean; text: string }>(null)
  // Своё, набранное до черновика, — вернуть одной кнопкой
  const [own, setOwn] = useState<string | null>(null)
  const typed = text.trim() !== '' && text !== drafted?.text
  const refresh = () => client.invalidateQueries({ queryKey: ['patient-questions'] })
  const draft = useMutation<Schemas['QuestionControllerDraft'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient-questions/{id}/draft', { params: { path: { id: questionId } } })),
    onSuccess: (d) => {
      if (typed) setOwn(text)
      setText(d.text ?? '')
      setDrafted({ template: d.template, text: d.text ?? '' })
    },
  })
  const answer = useMutation<Question, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient-questions/{id}/answer', { params: { path: { id: questionId } }, body: { text } })),
    onSuccess: () => {
      haptic('success')
      void refresh()
    },
    onError: (e) => {
      haptic('error')
      // Окно 24 ч закрылось, пока писали ответ, — обновим вопрос: покажется кнопка «Ответить в WhatsApp» вручную
      if (e.code === 'wa-window-closed') void refresh()
    },
  })
  // «Перевести» (только с ИИ, тратит лимит клиники): сообщение пациента — на русский, свой ответ — на кыргызский
  const [translated, setTranslated] = useState<string | null>(null)
  const [original, setOriginal] = useState<string | null>(null)
  const translate = useMutation<Schemas['QuestionControllerTranslated'], ApiError, Schemas['QuestionControllerTranslate']>({
    mutationFn: (body) => unwrap(api.POST('/api/patient-questions/{id}/translate', { params: { path: { id: questionId } }, body })),
    onSuccess: (r, body) => {
      if (body.text == null) {
        setTranslated(r.text)
        return
      }
      setOriginal(body.text)
      setText(r.text)
    },
  })
  // Пауза ИИ в этой беседе (V467): POST — остановить на 24 ч, DELETE — вернуть боту
  // «Взять себе» / «Снять с себя»: кто ведёт диалог (V510)
  const assign = useMutation<Question, ApiError, boolean>({
    mutationFn: (take) => unwrap(take
      ? api.POST('/api/patient-questions/{id}/assign', { params: { path: { id: questionId } } })
      : api.DELETE('/api/patient-questions/{id}/assign', { params: { path: { id: questionId } } })),
    onSuccess: () => {
      haptic('success')
      void refresh()
    },
    onError: () => haptic('error'),
  })
  const pause = useMutation<Question, ApiError, boolean>({
    mutationFn: (on) => on
      ? unwrap(api.POST('/api/patient-questions/{id}/ai-pause', { params: { path: { id: questionId } } }))
      : unwrap(api.DELETE('/api/patient-questions/{id}/ai-pause', { params: { path: { id: questionId } } })),
    onSuccess: (now) => {
      client.setQueryData(['patient-questions', 'one', questionId], now)
      void refresh()
    },
  })
  const dismiss = useMutation<Question, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient-questions/{id}/close', { params: { path: { id: questionId } } })),
    onSuccess: () => void refresh(),
  })

  const q = question.data
  useUnsaved(typed && q?.status === 'NEW' && !answer.isSuccess)
  return (
    <aside className="panel" aria-label="Вопрос пациента">
      <header className="panel-head">
        <div>
          <strong className="patient-name">{q ? who(q) : 'Вопрос пациента'}</strong>
          {q?.patientPhone && <span className="hint num"> {formatPhone(q.patientPhone)}</span>}
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      {question.isPending && <Loading />}
      {question.error && <p className="error">{question.error.message}</p>}
      {q && (
        <>
          <p className="hint small">
            {shortDate(q.createdAt!, true)} · {q.channel === 'WHATSAPP' ? (q.waDoctorName ? `в WhatsApp на номер врача ${q.waDoctorName}` : 'в WhatsApp') : 'в Telegram'}
            {q.patientId != null && <> · <button type="button" className="link" onClick={() => onOpenPatient(q.patientId!)}>Карточка пациента</button></>}
          </p>
          {q.patientId == null && <p className="hint small">{q.channel === 'WHATSAPP'
            ? 'Этого номера нет в базе клиники (или он общий у нескольких карточек).'
            : 'Человек написал боту впервые — его ещё нет в базе клиники.'}</p>}
          {q.status === 'NEW' && (
            <p className="hint small">
              {q.assigneeId == null ? 'Диалог никто не ведёт. ' : q.mine ? 'Диалог ведёте вы. ' : `Диалог ведёт ${q.assigneeName ?? 'коллега'}. `}
              <button type="button" className="link" disabled={assign.isPending} onClick={() => assign.mutate(!q.mine)}>
                {q.mine ? 'Снять с себя' : q.assigneeId == null ? 'Взять себе' : 'Забрать себе'}</button>
            </p>
          )}
          {assign.error && <p className="error" role="alert">{assign.error.message}</p>}
          <p className="question-text">{q.text}</p>
          {ai && q.text && (translated
            ? <p className="question-translation"><span className="hint small">Перевод ИИ:</span> {translated}</p>
            : <button type="button" className="link" disabled={translate.isPending} onClick={() => translate.mutate({ to: 'RU' })}>
              {translate.isPending && translate.variables?.text == null ? <><Spinner />Переводим…</> : '🌐 Перевести на русский'}</button>)}
          {(q.files?.length ?? 0) > 0 && <QuestionFiles questionId={q.id} files={q.files!} />}
          {q.aiOutcome === 'TEMPLATE' && (
            <section aria-label="Автоответ по шаблону">
              <h3>🤖 Автоответ по шаблону · {shortDate(q.answeredAt!, true)}</h3>
              <p className="question-text">{q.aiAnswer ?? q.answer}</p>
              <p className="hint small">ИИ был недоступен — бот ответил сам по данным клиники (адрес, часы, цены, запись). Нужно уточнить — напишите пациенту в Telegram или позвоните.</p>
            </section>
          )}
          {q.aiOutcome === 'ANSWERED' && (
            <section aria-label="Ответ ИИ">
              <h3>🤖 Ответил ИИ · {shortDate(q.answeredAt!, true)}</h3>
              <p className="question-text">{q.aiAnswer ?? q.answer}</p>
              {aiActionText(q) && <p className="notice tone-ok">{aiActionText(q)}{q.aiAction === 'CANCELLED' ? ' — время в расписании освободилось.' : ' — заявка в расписании, как самозапись: подтвердите или отклоните её там.'}</p>}
              <p className="hint small">ИИ-помощник ответил пациенту в боте сам, по данным клиники. Нужно уточнить — напишите пациенту в Telegram или позвоните.</p>
            </section>
          )}
          {(q.aiOutcome === 'ESCALATED' || q.aiOutcome === 'HANDOFF') && (
            <section aria-label="Передано сотрудникам">
              <p className="notice tone-wait">
                {/* Причина передачи (V459) — у вопросов после 17.12.2026; у старых — общая фраза, как раньше */}
                {q.aiReason ? `Передано сотрудникам: ${HANDOFF_REASON_TEXT[q.aiReason]}.`
                  : q.aiOutcome === 'HANDOFF' ? 'Передано сотрудникам: пациент попросил человека, бот без ИИ не узнал вопрос или на сегодня ответил уже много раз.' : 'Передано сотрудникам: ИИ не стал отвечать сам (медицинский вопрос, жалоба или не уверен).'}
              </p>
              {q.aiAnswer && (
                <>
                  <h3>Что бот написал пациенту</h3>
                  <p className="question-text">{q.aiAnswer}</p>
                </>
              )}
            </section>
          )}
          {q.status === 'ANSWERED' && q.aiOutcome !== 'ANSWERED' && q.aiOutcome !== 'TEMPLATE' && (
            <section aria-label="Ответ">
              <h3>👤 Ответил сотрудник · {shortDate(q.answeredAt!, true)}</h3>
              <p className="question-text">{q.answer}</p>
            </section>
          )}
          {q.status === 'CLOSED' && <p className="hint">Закрыт без ответа · {shortDate(q.answeredAt!, true)}</p>}
          {botAi && <AiPauseBox q={q} pending={pause.isPending} onPause={(on) => pause.mutate(on)} />}
          {q.status === 'NEW' && (
            <>
              <button type="button" className="btn" disabled={draft.isPending} onClick={() => draft.mutate()}>
                {draft.isPending ? <><Spinner />Пишем черновик…</> : !ai ? '📝 Черновик по шаблону' : drafted ? '✨ Другой черновик' : '✨ Черновик ответа'}</button>
              {drafted && <p className="hint small">{drafted.template
                ? '📝 Составлено по шаблону из данных клиники — проверьте и допишите перед отправкой.'
                : '✨ Черновик написал ИИ — проверьте и поправьте перед отправкой.'}{!drafted.template && me?.doctorId != null
                  ? ' Он в вашем стиле, а строку «🤖 Ответ подготовлен ИИ…» пациент увидит.' : ''}{own != null && <>{' '}<button type="button" className="link" onClick={() => { setText(own); setOwn(null); setDrafted(null) }}>Вернуть мой текст</button></>}</p>}
              {/* Поле и подсказка — своим блоком: в карточке на весь экран iPhone (сетка фиксированной высоты, клавиатура
                  открыта) поле сжималось в одну строку, а подсказка наезжала на него (2026-11-23) */}
              <div className="question-reply">
                <textarea className="question-answer" aria-label="Ответ пациенту" rows={7} maxLength={4000} value={text} placeholder="Ответ пациенту"
                  onChange={(e) => { setText(e.target.value); setOriginal(null) }} />
                {ai && (original != null ? (
                  <p className="hint small">🌐 Перевёл ИИ — проверьте перед отправкой.{' '}
                    <button type="button" className="link" onClick={() => { setText(original); setOriginal(null) }}>Вернуть мой текст</button></p>
                ) : (
                  <button type="button" className="link" disabled={translate.isPending || !text.trim()}
                    onClick={() => translate.mutate({ text: text.trim(), to: 'KY' })}>
                    {translate.isPending && translate.variables?.text != null ? <><Spinner />Переводим…</> : '🌐 Перевести ответ на кыргызский'}</button>
                ))}
                <p className="hint small">{replyHint(q)}</p>
              </div>
              {manualWhatsApp(q) && (
                <p className="notice tone-wait" role="note">Окно 24 ч закрыто — ответьте в WhatsApp вручную. WhatsApp разрешает клинике писать
                  свободным текстом только в течение суток после сообщения пациента. Ответили — закройте вопрос.</p>
              )}
              <div className="actions">
                {manualWhatsApp(q) ? (
                  <button type="button" className="btn primary" disabled={!q.waPhone} onClick={() => openLink(whatsappUrl(q.waPhone!, text))}>
                    Ответить в WhatsApp</button>
                ) : (
                  <button type="button" className="btn primary" disabled={answer.isPending || !text.trim()} onClick={() => answer.mutate()}>
                    {answer.isPending ? <><Spinner />Отправляем…</> : 'Отправить'}</button>
                )}
                <button type="button" className="btn ghost" disabled={dismiss.isPending}
                  onClick={() => void ask('Закрыть вопрос без ответа? Пациент ничего не получит.').then((ok) => ok && dismiss.mutate())}>
                  Закрыть без ответа</button>
              </div>
            </>
          )}
          {answer.isSuccess && <p className="tone-ok" role="status">Ответ отправлен пациенту</p>}
          {(draft.error ?? translate.error ?? answer.error ?? dismiss.error ?? pause.error) && (
            <p className="error" role="alert">{errorText(draft.error ?? translate.error ?? answer.error ?? dismiss.error ?? pause.error)}</p>
          )}
        </>
      )}
    </aside>
  )
}

/**
 * Пауза ИИ в беседе с пациентом (V467 бэкенда). На паузе — «ИИ молчит до …» и «▶ Вернуть боту». Вопрос ждёт ответа после
 * передачи ИИ — это уже пауза, пока вопрос открыт: «▶ Вернуть боту» отпускает беседу ИИ (сам вопрос остаётся у вас). Иначе —
 * «⏸ Остановить ИИ в этом чате» на 24 ч. Права — сервер: кто видит вопрос.
 */
function AiPauseBox({ q, pending, onPause }: { q: Question; pending: boolean; onPause: (on: boolean) => void }) {
  if (q.aiPausedUntil) {
    return (
      <div className="notice tone-wait" role="note" aria-label="ИИ в этом чате">
        <p>⏸ ИИ молчит в этом чате до {shortDate(q.aiPausedUntil, true)} — сообщения пациента приходят вам сюда.</p>
        <button type="button" className="btn small" disabled={pending} onClick={() => onPause(false)}>▶ Вернуть боту</button>
      </div>
    )
  }
  const handedOff = q.status === 'NEW' && (q.aiOutcome === 'ESCALATED' || q.aiOutcome === 'HANDOFF')
  return (
    <div className="actions" aria-label="ИИ в этом чате">
      {handedOff && (
        <button type="button" className="btn small" disabled={pending} onClick={() => onPause(false)}
          title="ИИ снова отвечает на новые сообщения пациента; этот вопрос остаётся у вас">▶ Вернуть боту</button>
      )}
      <button type="button" className="btn ghost small" disabled={pending} onClick={() => onPause(true)}
        title="ИИ не отвечает в этой беседе 24 часа — отвечаете вы">⏸ Остановить ИИ в этом чате</button>
    </div>
  )
}

type FileRef = Question['files'][number]

/**
 * Фото и голосовые пациента из WhatsApp (V325 бэкенда): файл грузится с заголовком сайта (fetchBlob) и показывается тут же —
 * фото картинкой (нажать — открыть целиком), голосовое — плеером. По фото ИИ не судит: смотрит администратор или врач.
 * Клиника включила «Распознавать голосовые» (V326 бэкенда) — под плеером «Расшифровка: …» (сервис распознавания может ошибиться:
 * сомневаетесь — прослушайте).
 */
function QuestionFiles({ questionId, files }: { questionId: number; files: FileRef[] }) {
  return (
    <ul className="question-files" aria-label="Вложения пациента">
      {files.map((f, i) => <QuestionFile key={f.id} questionId={questionId} file={f} n={i + 1} />)}
    </ul>
  )
}

function QuestionFile({ questionId, file, n }: { questionId: number; file: FileRef; n: number }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    fetchBlob(`/api/patient-questions/${questionId}/files/${file.id}`).then((blob) => {
      if (!alive) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }, () => alive && setFailed(true))
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [questionId, file.id])
  const image = file.kind === 'IMAGE'
  const label = image ? `Фото пациента ${n}` : `Голосовое сообщение ${n}`
  if (failed) return <li className="hint small">{image ? '📷' : '🎤'} Не открылось — посмотрите в WhatsApp
    {!image && file.transcript && <p className="question-transcript small">Расшифровка: {file.transcript}</p>}</li>
  if (!url) return <li aria-label={label}><Spinner /></li>
  return (
    <li className={!image && file.transcript ? 'question-voice' : undefined}>
      {image
        ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${label} — открыть целиком`}>
          <img className="question-photo" src={url} alt={label} /></a>
        : <audio className="question-audio" controls preload="metadata" src={url} aria-label={label} />}
      {!image && file.transcript && <p className="question-transcript small"><span className="hint">Расшифровка:</span> {file.transcript}</p>}
    </li>
  )
}
