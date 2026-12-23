import type { Ref } from 'react'

import { VOICE_NAME } from './persona'
import type { TalkState } from './useTalk'
import './talk.css'

type Active = Exclude<TalkState, 'off'>

const TITLE: Record<Active, string> = { listening: 'Слушаю…', thinking: 'Думаю…', speaking: 'Отвечаю…' }
const HINT: Record<Active, string> = {
  listening: 'Говорите — замолчите, и я отвечу',
  thinking: 'Секунду',
  speaking: 'Нажмите на кружок, чтобы перебить',
}
const ORB_LABEL: Record<Active, string> = {
  listening: 'Я договорил — ответить',
  thinking: `${VOICE_NAME} думает`,
  speaking: 'Перебить ответ',
}

/** Значок голосового помощника — микрофон, линейный, как остальные значки приложения. */
export function TalkIcon() {
  return (
    <svg className="talk-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
    </svg>
  )
}

/**
 * Сцена разговора с «Альтроном» — вместо поля вопроса, пока идёт разговор: кружок показывает, чья очередь (слушает —
 * «дышит» голосом, думает — точки, отвечает — «волна»), под ним — что услышал. Кружок — кнопка: «я договорил» или
 * «перебить». Движение — подсказка состояния (DESIGN.md → Motion: функциональное); при «меньше движения» — без него.
 */
export function TalkStage({ state, heard, orb, onTap, onStop }: {
  state: Active
  /** Что слышно сейчас или только что услышанный вопрос */
  heard: string
  /** Кружок: громкость голоса приходит ему переменной `--talk-level` мимо React (80 мс — слишком часто для отрисовки) */
  orb: Ref<HTMLButtonElement>
  onTap: () => void
  onStop: () => void
}) {
  return (
    <section className="talk-stage" data-state={state} aria-label={`${VOICE_NAME} — разговор голосом`}>
      <button ref={orb} type="button" className="talk-orb" aria-label={ORB_LABEL[state]} disabled={state === 'thinking'} onClick={onTap}>
        <span className="talk-halo" aria-hidden="true" />
        <span className="talk-halo far" aria-hidden="true" />
        <span className="talk-core" aria-hidden="true">
          {state === 'speaking' ? <span className="talk-bars"><i /><i /><i /><i /><i /></span>
            : state === 'thinking' ? <span className="talk-dots"><i /><i /><i /></span>
              : <TalkIcon />}
        </span>
      </button>
      <p className="talk-title" role="status">{TITLE[state]}</p>
      <p className="talk-heard">{heard ? `«${heard}»` : HINT[state]}</p>
      <div className="talk-actions">
        <button type="button" className="btn talk-stop" onClick={onStop}>Закончить</button>
        <span className="hint talk-tip">или скажите «стоп»</span>
      </div>
    </section>
  )
}
