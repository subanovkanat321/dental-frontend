import { useEffect, useRef, useState } from 'react'
import { tishWhatsapp } from '../lib/brand'
import './askTish.css'

type Reply = { text: string; join: boolean; ai: boolean }
type Turn = { question: string; reply: Reply }

const EXAMPLES = ['Что умеет Tish?', 'Есть ли напоминания пациентам в WhatsApp?', 'Можно перенести базу из Excel?', 'Как подключиться?']

/** Ответ сервера без связи или с ошибкой — текст для человека, в чат. */
const OFFLINE = 'Не получилось отправить — проверьте интернет или напишите нам в WhatsApp.'

/**
 * «Вопрос о Tish?» на страницах для клиник (/crm, /about, /join; DentApp D, 2026-12-16): кружок справа внизу открывает
 * чат — ИИ отвечает по базе знаний Tish (POST /web/ask-tish) и ведёт на заявку «Подключить клинику». Контакт в чате не
 * собираем — для этого заявка и WhatsApp. Переписка — только в памяти страницы (не в localStorage).
 *
 * @param raised поднять над «липкими» кнопками страницы (на /about на телефоне)
 * @param mascot вместо пилюли — Тишка в кружке, что покачивается (на /about, по мотивам живого помощника diagnocat)
 */
export function AskTish({ raised = false, mascot = false }: { raised?: boolean; mascot?: boolean }) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  useEffect(() => { log.current?.scrollTo?.({ top: log.current.scrollHeight }) }, [turns, pending])

  const send = async (question: string) => {
    const q = question.trim()
    if (!q || pending) return
    setPending(true)
    setText('')
    let reply: Reply
    try {
      const response = await fetch('/web/ask-tish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dental-Web': '1' },
        body: JSON.stringify({ text: q, history: turns.map((t) => ({ question: t.question, answer: t.reply.text })) }),
      })
      if (response.ok) reply = (await response.json()) as Reply
      else {
        const problem = (await response.json().catch(() => ({}))) as { detail?: string }
        reply = { text: problem.detail || OFFLINE, join: true, ai: false }
      }
    } catch {
      reply = { text: OFFLINE, join: true, ai: false }
    }
    setTurns((all) => [...all, { question: q, reply }])
    setPending(false)
  }

  const join = turns.some((t) => t.reply.join)
  return (
    <div className={`ask-tish${open ? ' open' : ''}${raised ? ' raised' : ''}${mascot ? ' mascot' : ''}`}>
      {open && (
        <section className="ask-tish-panel" role="dialog" aria-label="Вопрос о Tish">
          <header className="ask-tish-head">
            {mascot && <img className="ask-tish-face" src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={44} height={42} />}
            <strong>Вопрос о Tish</strong>
            <button type="button" className="ask-tish-close" aria-label="Закрыть" onClick={() => setOpen(false)}>×</button>
          </header>
          <div className="ask-tish-log" ref={log} role="log" aria-label="Переписка">
            <p className="ask-tish-msg bot">Здравствуйте! Я помощник Tish — расскажу, что умеет программа для вашей клиники. Ответы
              пишет ИИ по нашей справке; точные условия расскажет команда.</p>
            {turns.map((t, i) => (
              <div key={i} className="ask-tish-turn">
                <p className="ask-tish-msg me">{t.question}</p>
                <p className="ask-tish-msg bot">{t.reply.text}</p>
              </div>
            ))}
            {pending && <p className="ask-tish-msg bot ask-tish-typing" aria-live="polite">Печатает…</p>}
            {turns.length === 0 && !pending && (
              <div className="ask-tish-examples" role="group" aria-label="Примеры вопросов">
                {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => void send(e)}>{e}</button>)}
              </div>
            )}
          </div>
          {join && (
            <div className="ask-tish-cta">
              <a className="ask-tish-join" href="/join">Подключить клинику</a>
              <a className="ask-tish-wa" href={tishWhatsapp('Здравствуйте! Хочу узнать про Tish для клиники')} target="_blank"
                rel="noopener noreferrer">WhatsApp</a>
            </div>
          )}
          <form className="ask-tish-form" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
            <input type="text" value={text} maxLength={500} placeholder="Ваш вопрос" aria-label="Ваш вопрос"
              onChange={(e) => setText(e.target.value)} />
            <button type="submit" disabled={pending || !text.trim()}>Спросить</button>
          </form>
          <p className="ask-tish-note">Не пишите сюда телефоны и данные пациентов.</p>
        </section>
      )}
      {mascot && !open ? (
        <button type="button" className="ask-tish-btn ask-tish-mascot" aria-expanded={false} aria-label="Вопрос о Tish?" onClick={() => setOpen(true)}>
          <span className="ask-tish-bubble" aria-hidden="true">Есть вопрос?</span>
          <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={30} height={45} />
        </button>
      ) : (
        <button type="button" className="ask-tish-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Закрыть' : '💬 Вопрос о Tish?'}
        </button>
      )}
    </div>
  )
}
