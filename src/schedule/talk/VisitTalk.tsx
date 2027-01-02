import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { api, unwrap, type Schemas } from '../../api/client'
import { ageYears } from '../../lib/age'
import { LineIcon } from '../../layout/LineIcon'
import { openHelpChat } from '../../lib/helpChat'
import { useUnsaved } from '../../lib/unsaved'
import { matches } from '../../lib/useMedia'
import { useWakeLock } from '../../lib/wakeLock'
import { Orb } from '../../voice/Orb'
import { VOICE_NAME, VOICE_NAME_TO } from '../../voice/persona'
import { appSpeaker } from '../../voice/speaker'
import { StopIcon } from '../../voice/StopIcon'
import { TalkIcon } from '../../voice/TalkIcon'
import type { TalkState } from '../../voice/useTalk'
import { setTalking } from '../../voice/wake'
import { visitExample } from './example'
import { useTalkDraft, useVisitTalkOnScreen } from './open'
import { savedText, visitWhen } from './savedText'
import { TalkList } from './TalkList'
import { hasList, NOT_ABOUT_VISIT, useVisitTalk } from './useVisitTalk'
import './visitTalk.css'

type Appointment = Schemas['AppointmentView']

const STATUS: Record<TalkState, string> = { off: '', listening: 'Слушаю…', thinking: 'Секунду…', speaking: 'Отвечаю…' }
const ORB_LABEL: Record<TalkState, string> = {
  off: 'Продолжить разговор',
  listening: 'Я договорил',
  thinking: `${VOICE_NAME} думает`,
  speaking: 'Остановить ответ',
}

/**
 * «Альтрон» в карточке приёма (2026-12-31, владелец: «внутри приёма сказать Альтрону — он должен отметить зуб, написать
 * заметку, назначение… врач говорит, Альтрон принимает и делает или спрашивает подтверждение, дальше врач ещё говорит»).
 * <ul>
 * <li>До разговора — одна карточка: что сказать (пример под услугу этой записи) и крупная кнопка. Микрофон включается только
 * нажатием: пример читают до него.</li>
 * <li>Разговор — здесь же, без отдельного окна: сверху вопрос и ответы на него, ниже — весь список, который попадёт в
 * карточку. Говорят частями, Альтрон спрашивает только то, чего не хватает.</li>
 * <li>Ничего не пишется, пока не сказали или не нажали «Записать». Записали — видно, что именно, и можно продолжать.</li>
 * </ul>
 * Можно и текстом (в кабинете тихо или шумно), без микрофона поле видно сразу. Права — как у заметки: нет права писать
 * заметку этого приёма — блока нет.
 */
export function VisitTalk({ appointment: a, prices, onFinish, onNext }: {
  appointment: Appointment
  /** Видит ли человек цены */
  prices: boolean
  /** «Приём закончен» — отметить «Состоялся» (как кнопка карточки); нет — отмечать нечего */
  onFinish?: () => void
  /** Записать на следующий визит обычной формой, на этот день и время; нет — записывать отсюда нельзя */
  onNext?: (day: string, at?: string) => void
}) {
  // Тот же запрос и кэш, что у заметки: права у них одни
  const note = useQuery({
    queryKey: ['note', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/note', { params: { path: { id: a.id } } })),
    retry: false,
  })
  if (!note.data || note.data.editable === false) return null
  return <Block appointment={a} prices={prices} onFinish={onFinish} onNext={onNext} fresh={!(note.data.note ?? '').trim()} />
}

function Block({ appointment: a, prices, onFinish, onNext, fresh }: {
  appointment: Appointment; prices: boolean; onFinish?: () => void; onNext?: (day: string, at?: string) => void
  /** В карточке ещё пусто — блок крупный; дальше — одной строкой */
  fresh: boolean
}) {
  const talk = useVisitTalk(a, { done: a.status === 'DONE', onFinish, onNext: onNext != null })
  const { talk: list, aside, saved, state, talking, waiting } = talk
  const full = hasList(list)
  const [typing, setTyping] = useState(false)
  const root = useRef<HTMLElement>(null)
  // Разговор на экране: идёт, есть незаписанное, ждёт ответа карточка помощника или есть что показать
  const active = talking || full || aside != null || saved != null || talk.error != null || (list != null && talk.asked !== '')

  // Незаписанное не теряем: закрыть карточку — только с вопросом, «Состоялся» — сначала записать
  useUnsaved(full)
  useTalkDraft(a.id, full && list ? { what: savedText(list), store: talk.store } : null)
  // Назвали имя при открытой карточке — говорят об этом приёме
  const canTalk = talk.supported
  // Что слышит это устройство, сервер ещё не ответил: кнопка уже на месте (карточка не прыгает), но ждёт
  const waitsVoice = !talk.voiceReady
  useVisitTalkOnScreen(canTalk && !talking ? talk.start : null)
  useWakeLock(talking)
  // Пока идёт разговор, имя не ждём (voice/WakeIndicator)
  useEffect(() => {
    setTalking(talking)
    return () => setTalking(false)
  }, [talking])
  // Начали говорить или пришёл ответ, а начало блока ушло за край, — блок к верху экрана: вопрос и «Записать» видны сразу
  useEffect(() => {
    const block = root.current
    if (!block) return
    // Сверху карточки прилипает её шапка: сколько она занимает, знает отступ прокрутки (visitTalk.css)
    const hidden = block.getBoundingClientRect().top < (parseFloat(getComputedStyle(block).scrollMarginTop) || 0) - 14
    if (talking || ((list || aside || saved) && hidden)) block.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [talking, list, aside, saved])

  const service = a.services?.[0]
  const example = visitExample(service?.name ?? a.serviceName, service?.teeth, ageYears(a.patient.birthDate))
  const level = () => (state === 'speaking' ? appSpeaker().level() : state === 'listening' ? talk.level() : null)
  const beat = () => appSpeaker().words() + talk.interim.length
  // Микрофона нет или его не дали — поле сразу на виду
  const field = (typing || (!canTalk && !waitsVoice) || (!talking && talk.note != null)) && <TextField busy={waiting} onSend={talk.say} placeholder={active ? 'Добавить или исправить…' : example} focus={typing} />

  if (!active) {
    return (
      <section ref={root} className={`visit-talk${fresh ? ' is-fresh' : ''}`} aria-label={VOICE_NAME}>
        {fresh && (
          <div className="talk-invite">
            <h3>Скажите, что сделали, — впишу сам</h3>
            <p className="hint">Например: <q>{example}</q></p>
          </div>
        )}
        {(canTalk || waitsVoice) && (
          <button type="button" className="btn primary talk-main" title={fresh ? undefined : 'Дополнить карточку голосом'} disabled={waitsVoice} onClick={talk.start}>
            <TalkIcon />Сказать {VOICE_NAME_TO}</button>
        )}
        {talk.note && <p className="hint small" role="status">{talk.note}</p>}
        {field || <button type="button" className="link small talk-type" onClick={() => setTyping(true)}>написать текстом</button>}
      </section>
    )
  }

  // Вопрос и ответы на него — сверху: это то, что от врача нужно сейчас
  const question = aside ? null : list?.question
  const answers = !aside && list ? list.options : []
  const press = (get: (() => Promise<unknown>) | undefined, label: string, main = false) => get && (
    <button key={label} type="button" className={main ? 'btn primary' : 'btn'} disabled={waiting} onClick={() => talk.answer(get as Parameters<typeof talk.answer>[0], label)}>{label}</button>
  )
  return (
    <section ref={root} className="visit-talk is-active" data-state={state} aria-label={VOICE_NAME}>
      <div className="talk-head">
        {canTalk && (
          <button type="button" className="talk-orb" aria-label={ORB_LABEL[state]} disabled={state === 'thinking'} onClick={talking ? talk.tap : talk.start}>
            {talking ? <Orb state={state === 'off' ? 'idle' : state} level={level} beat={beat} /> : <TalkIcon />}
            {state === 'speaking' && <StopIcon />}
          </button>
        )}
        <div className="talk-now" aria-live="polite">
          <span className="talk-status">{talking ? STATUS[state] : waiting ? STATUS.thinking : full ? 'Проверьте и запишите' : VOICE_NAME}</span>
          {(talk.interim || talk.asked) && <span className="talk-asked">«{talk.interim || talk.asked}»</span>}
        </div>
        {talking && <button type="button" className="btn small talk-stop" onClick={talk.stop}>Стоп</button>}
      </div>
      {talk.error && <p className="error" role="alert">{talk.error}</p>}
      {talk.note && !talking && <p className="hint small" role="status">{talk.note}</p>}
      {saved && !full && (
        <div className="talk-saved" role="status">
          <p><b>✓ Записано в карточку:</b> {savedText(saved.list)}</p>
          {saved.notices.map((n) => <p key={n} className="tone-wait small">{n}</p>)}
          {saved.next && !aside && onNext && (
            <button type="button" className="btn" onClick={() => onNext(saved.next!.day, saved.next!.at)}>Записать на {visitWhen(saved.next)}</button>
          )}
        </div>
      )}
      {talk.reply && <p className="talk-reply">{talk.reply}</p>}
      {question && list?.about !== 'SAVE' && <p className="talk-question">{question}</p>}
      <div className="talk-actions">
        {aside && <>
          {press(aside.yes, 'Да', !full)}
          {aside.choices?.map((c) => press(c.pick, c.label))}
          {press(aside.no, 'Нет')}
          {aside.text === NOT_ABOUT_VISIT && <button type="button" className="btn" onClick={() => { talk.stop(); openHelpChat() }}>Открыть Tish AI</button>}
        </>}
        {answers.map((o) => (
          <button key={o.value} type="button" className="btn talk-option" disabled={waiting} onClick={() => talk.change('ANSWER', undefined, o.value, o.label)}>{o.label}</button>
        ))}
        {full && <button type="button" className="btn primary talk-save" disabled={waiting} onClick={talk.save}>Записать</button>}
        {!talking && canTalk && <button type="button" className={full || aside?.yes ? 'btn' : 'btn primary'} disabled={waiting} onClick={talk.start}>
          <TalkIcon />{full ? 'Добавить' : 'Сказать ещё'}</button>}
        {full && <button type="button" className="link small talk-clear" disabled={waiting} onClick={() => talk.change('CLEAR', undefined, undefined, 'Начать заново')}>начать заново</button>}
        {!field && !(talking && full) && <button type="button" className="link small" onClick={() => setTyping(true)}>написать текстом</button>}
        {!full && !talking && <button type="button" className="link small" onClick={talk.reset}>закрыть</button>}
      </div>
      {/* Поле — над списком: список растёт вниз, а оно остаётся под рукой */}
      {field}
      {full && list && <TalkList talk={list} prices={prices} disabled={waiting} onChange={talk.change} />}
    </section>
  )
}

/** Поле «написать»: Enter отправляет, строка растёт с текстом. */
function TextField({ busy, placeholder, focus, onSend }: { busy: boolean; placeholder: string; focus: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const send = (e?: FormEvent) => {
    e?.preventDefault()
    const t = text.trim()
    if (!t || busy) return
    setText('')
    // Телефон: клавиатура закрыла бы половину списка
    if (matches('(pointer: coarse)')) area.current?.blur()
    onSend(t)
  }
  return (
    <form className="talk-field" onSubmit={send}>
      <textarea ref={area} aria-label={`Написать ${VOICE_NAME_TO}`} rows={2} maxLength={2000} placeholder={placeholder} value={text} autoFocus={focus}
        enterKeyHint="send" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e)
        }} />
      <button type="submit" className="btn talk-send" aria-label="Отправить" title="Отправить" disabled={busy || !text.trim()}><LineIcon name="send" /></button>
    </form>
  )
}
