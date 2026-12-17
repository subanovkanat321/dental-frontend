import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { HANDOFF_REASON_TEXT } from '../patients/handoffReasons'

type Reply = Schemas['BotTrialReply']
type Turn = { question: string; reply: Reply }

const EXAMPLES = ['Сколько стоит чистка?', 'Во сколько вы работаете в субботу?', 'Есть свободное время завтра?', 'Болит зуб, щека опухла']

const SOURCE: Record<NonNullable<Reply['source']>, string> = {
  AI: '🤖 Ответил ИИ',
  TEMPLATE: '🤖 Автоответ по шаблону',
  HANDOFF: '👤 Передал бы администратору',
}

/**
 * «Проверить бота» (Twyst C, 2026-12-16): руководитель пишет как новый пациент и видит, что ответит бот по прайсу,
 * часам и расписанию клиники — до того, как включить ИИ для пациентов (или после правок в «Клинике»). Сервер ничего
 * не сохраняет и не отправляет; переписка проверки живёт только на этом экране (в памяти, не в localStorage).
 */
export function BotTrial() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const ask = useMutation<Reply, ApiError, string>({
    mutationFn: (question) => unwrap(api.POST('/api/bot-ai/try', {
      body: { text: question, history: turns.map((t) => ({ question: t.question, answer: t.reply.text ?? '' })) },
    })),
    onSuccess: (reply, question) => {
      setTurns((all) => [...all, { question, reply }])
      setText('')
    },
  })
  const send = (question: string) => {
    if (question.trim() && !ask.isPending) ask.mutate(question.trim())
  }
  const left = turns.at(-1)?.reply.left
  return (
    <section className="card-block bot-trial" aria-label="Проверить бота">
      <strong>💬 Проверить бота</strong>
      <p className="hint small">Напишите как пациент — увидите, что ответит бот по данным клиники. Пациентам ничего не уходит,
        в «Вопросы» не попадает. Ответ не нравится — поправьте «Клиника → О клинике, Услуги и цены, Рабочее время».</p>
      {turns.length > 0 && (
        <div className="msg-preview bot-trial-chat" role="log" aria-label="Переписка проверки">
          {turns.map((t, i) => (
            <div key={i} className="bot-trial-turn">
              <p className="msg-bubble bot-trial-question">{t.question}</p>
              <p className="hint small">{t.reply.source ? SOURCE[t.reply.source] : ''}{t.reply.handOff && t.reply.source !== 'HANDOFF' ? ' · и передал бы администратору' : ''}{t.reply.handOff && t.reply.reason ? `: ${HANDOFF_REASON_TEXT[t.reply.reason]}` : ''}</p>
              {t.reply.text ? <p className="msg-bubble">{t.reply.text}</p>
                : <p className="msg-bubble">Передал администратору — ответим здесь в рабочее время 🙏</p>}
            </div>
          ))}
        </div>
      )}
      {turns.length === 0 && (
        <div className="chips-pick" role="group" aria-label="Примеры вопросов">
          {EXAMPLES.map((e) => (
            <button key={e} type="button" className="chip" disabled={ask.isPending} onClick={() => send(e)}>{e}</button>
          ))}
        </div>
      )}
      <form className="bot-trial-form" onSubmit={(e) => { e.preventDefault(); send(text) }}>
        <input type="text" value={text} maxLength={1000} placeholder="Вопрос как от пациента" aria-label="Вопрос как от пациента"
          onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn primary" disabled={ask.isPending || !text.trim()}>{ask.isPending ? 'Думает…' : 'Спросить'}</button>
      </form>
      {ask.error && <p className="error small" role="alert">{ask.error.message}</p>}
      {turns.length > 0 && (
        <p className="hint small">
          <button type="button" className="link" onClick={() => { setTurns([]); ask.reset() }}>Начать заново</button>
          {left != null && ` · сегодня осталось проверок: ${left}`}
        </p>
      )}
    </section>
  )
}
