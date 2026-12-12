import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { shortDate, timeOf } from '../lib/time'
import { useClose } from '../lib/useClose'
import { useMedia } from '../lib/useMedia'
import { Spinner } from '../layout/Loading'
import { useSwipeDown } from '../layout/useSwipeDown'
import './helpchat.css'

type Thread = Schemas['SupportTicketsThread']
type Answered = Schemas['AssistChatAnswered']
type ChatButton = Schemas['AssistChatChatButton']

/** Реплика разговора с ассистентом — только в памяти окна (не в localStorage: там могут быть имена пациентов). */
type Line = { key: number; mine: boolean; text: string; rows?: ChatButton[][] }

/** Подсказки в приветствии — частые рабочие вопросы; ассистент понимает их и без ИИ (бэкенд AssistRules). */
const CHIPS = ['Расписание на сегодня', 'Кто не подтвердил', 'Свободные окна завтра'] as const

/**
 * Чат «Ассистент Tish» (кнопка посередине нижнего меню телефона, круглая справа внизу на компьютере, «Помощь → Спросить
 * помощника»). С 2026-12-12 — как в боте сотрудников: сообщение сначала рабочему помощнику (`POST /api/assist/chat`:
 * «что у меня сегодня», «запиши Бакыта на 15:00», «кто не подтвердил»); его кнопки — здесь же: нажатие — снова на сервер
 * (`/api/assist/press`), «Открыть приём» / «✏️ Изменить» — переход внутри приложения. Записать, перенести, отменить —
 * только по «✅ Да» под карточкой (сервер). Не его («как добавить врача?») — помощнику техподдержки по базе знаний,
 * как раньше: не уверен — вопрос уходит команде Tish, их ответ придёт сюда же и в Telegram; такая переписка — обычное
 * обращение (видно в «Ваших обращениях»). Разговор с рабочим помощником нигде не хранится — только в открытом окне.
 */
export function HelpChatPanel({ ticketId, onClose, onOpenLink }: {
  /** Продолжить эту переписку; нет — новый вопрос. */
  ticketId?: number
  onClose: () => void
  /** Кнопка-ссылка ассистента («appointment=12», «assist=…») — открыть в приложении, как уведомление колокольчика */
  onOpenLink?: (link: string) => void
}) {
  useClose(onClose)
  // Телефон: чат — нижний лист (helpchat.css), потянуть вниз — закрыть, как ✕
  const phone = useMedia('(max-width: 760px)')
  const box = useRef<HTMLElement>(null)
  useSwipeDown(box, phone ? onClose : null)
  // Поле растёт с текстом (до ~8 строк), дальше — прокрутка внутри
  const field = useRef<HTMLTextAreaElement>(null)
  const client = useQueryClient()
  const [id, setId] = useState<number | undefined>(ticketId)
  const [text, setText] = useState('')
  const info = useQuery({ queryKey: ['support-chat'], queryFn: () => unwrap(api.GET('/api/support/chat')) })
  const thread = useQuery({
    queryKey: ['support-ticket', '/api/support', id],
    queryFn: () => unwrap(api.GET('/api/support/tickets/{id}', { params: { path: { id: id! } } })),
    enabled: id != null,
  })
  const ask = useMutation<Thread, ApiError, string>({
    mutationFn: (q) => unwrap(api.POST('/api/support/chat', { body: { ticketId: id, text: q } })),
    onSuccess: (t) => {
      const newId = t.ticket!.id
      client.setQueryData(['support-ticket', '/api/support', newId], t)
      void client.invalidateQueries({ queryKey: ['support-tickets'] })
      void client.invalidateQueries({ queryKey: ['support-chat'] })
      setText('')
      if (id == null) setId(newId)
    },
  })
  // Рабочий помощник: сначала он; «не его» (handled: false) — тот же текст техподдержке (ask)
  const [lines, setLines] = useState<Line[]>([])
  const seq = useRef(0)
  const push = (line: Omit<Line, 'key'>) => setLines((all) => [...all, { ...line, key: ++seq.current }])
  const assist = useMutation<Answered, ApiError, string>({
    mutationFn: (q) => unwrap(api.POST('/api/assist/chat', { body: { text: q } })),
    onMutate: (q) => {
      push({ mine: true, text: q })
      setText('')
    },
    onSuccess: (a, q) => {
      if (a.handled) push({ mine: false, text: a.text ?? '', rows: a.rows })
      else ask.mutate(q)
    },
    // Ассистент недоступен (сеть, демо) — вопрос не теряем: техподдержке, как раньше
    onError: (_e, q) => ask.mutate(q),
  })
  const press = useMutation<Answered, ApiError, { line: number; button: ChatButton }>({
    mutationFn: ({ button }) => unwrap(api.POST('/api/assist/press', { body: { data: button.data! } })),
    onSuccess: (a, { line }) => {
      // Как в боте: после ответа кнопки под нажатым сообщением убираем (кроме справки — keepButtons)
      if (!a.keepButtons) setLines((all) => all.map((l) => (l.key === line ? { ...l, rows: undefined } : l)))
      if (a.text) push({ mine: false, text: a.text, rows: a.rows })
    },
    onError: (e) => push({ mine: false, text: e.message }),
  })
  const tap = (line: number, button: ChatButton) => {
    if (button.data) press.mutate({ line, button })
    else if (button.link) {
      onClose()
      onOpenLink?.(button.link)
    } else if (button.url) window.open(button.url, '_blank', 'noopener')
  }
  const t = thread.data?.ticket
  const messages = id == null ? [] : thread.data?.messages ?? []
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }) }, [messages.length, ask.isPending, lines.length, assist.isPending])
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = ''
    if (el.scrollHeight > el.clientHeight) el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`
  }, [text])
  const left = info.data ? Math.max(0, info.data.dailyLimit - info.data.usedToday) : null
  const closed = t?.status === 'CLOSED'
  const busy = ask.isPending || assist.isPending
  // Открыта переписка с техподдержкой — дописываем в неё; иначе — сначала ассистенту
  const send = (q: string) => {
    if (!q.trim() || busy) return
    if (id == null) assist.mutate(q.trim())
    else ask.mutate(q.trim())
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }
  const newQuestion = () => {
    setId(undefined)
    setText('')
    setLines([])
    ask.reset()
  }
  return (
    <aside ref={box} className="panel help-chat" aria-label="Помощь">
      <header className="panel-head">
        <h2>Tish AI</h2>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      {info.data && !info.data.ai && (
        <p className="hint" role="note">Помощник сейчас не отвечает сам — вопрос сразу уйдёт команде Tish, ответ придёт сюда и в Telegram.</p>
      )}
      {id == null && lines.length === 0 && (
        <>
          <p className="hint">Спросите словами: «запиши Бакыта на пятницу в 15:00», «Асель не пришла» — или как что-то сделать в Tish. Изменения — только после вашего «✅ Да».</p>
          <div className="help-chat-chips" role="group" aria-label="Быстрые вопросы">
            {CHIPS.map((c) => <button key={c} type="button" className="chip-btn" disabled={busy} onClick={() => send(c)}>{c}</button>)}
          </div>
        </>
      )}
      {thread.error && <p className="error">{thread.error.message}</p>}
      <div className="ticket-thread" aria-live="polite">
        {lines.map((l) => (
          <div key={`a${l.key}`} className={l.mine ? 'ticket-msg assist-msg mine' : 'ticket-msg assist-msg from-platform'}>
            {!l.mine && <p className="hint">Tish AI</p>}
            <p className="assist-text">{l.text}</p>
            {l.rows && l.rows.length > 0 && (
              <div className="assist-buttons">
                {l.rows.map((row, r) => (
                  <div key={r} className="assist-row">
                    {row.map((b, i) => (
                      <button key={i} type="button" className={b.text.startsWith('✅ Да') ? 'btn primary' : 'btn'} disabled={press.isPending}
                        onClick={() => tap(l.key, b)}>{b.text}{b.url ? ' ↗' : ''}</button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {assist.isPending && <p className="hint"><Spinner />Ассистент думает…</p>}
        {messages.map((m) => (
          <div key={m.id} className={m.fromPlatform ? 'ticket-msg from-platform' : 'ticket-msg'}>
            <p className="hint">{m.fromBot ? '🤖 ' : ''}{m.author} · {m.createdAt ? `${shortDate(m.createdAt)} ${timeOf(m.createdAt)}` : ''}</p>
            <p>{m.text}</p>
          </div>
        ))}
        {ask.isPending && <p className="hint"><Spinner />{info.data?.ai === false ? 'Отправляем…' : 'Помощник думает…'}</p>}
        <div ref={end} />
      </div>
      {t?.escalated && !closed && (
        <p className="tone-wait" role="status">Вопрос передан команде Tish — ответ придёт сюда и в Telegram.</p>
      )}
      {closed ? (
        <div className="actions">
          <p className="hint">Вопрос закрыт.</p>
          <button type="button" className="btn primary" onClick={newQuestion}>Новый вопрос</button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field"><span>{id == null ? 'Ваш вопрос' : 'Дописать'}</span>
            <textarea ref={field} rows={2} maxLength={info.data?.maxLength ?? 1000} required autoFocus value={text}
              placeholder={id == null ? 'Например: что у меня сегодня?' : 'Например: как принять доплату?'} onChange={(e) => setText(e.target.value)} /></label>
          <p className="hint help-chat-note">Имя пациента — только чтобы записать или найти; в вопросах о Tish данных пациентов не пишите.</p>
          {ask.error && <p className="error" role="alert">{ask.error.fieldErrors?.text ?? ask.error.message}</p>}
          <div className="actions help-chat-send">
            <button type="submit" className="btn primary" disabled={busy || !text.trim() || (id != null && left === 0)}>Спросить</button>
            {(id != null || lines.length > 0) && <button type="button" className="btn" onClick={newQuestion}>Новый вопрос</button>}
            {left != null && info.data?.ai && <span className="hint help-chat-left">{left === 0 ? 'Вопросы на сегодня закончились' : `Осталось сегодня: ${left}`}</span>}
          </div>
        </form>
      )}
    </aside>
  )
}
