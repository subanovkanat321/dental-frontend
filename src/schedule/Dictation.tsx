import './sayExample.css'
import { SurfaceDiagram } from '../medical/SurfaceDiagram'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Spinner } from '../layout/Loading'
import { speechRecognition, type Recognition } from '../lib/speech'
import { ProposalReview } from './ProposalReview'
import { reviewOf, type CurrentNote, type Review } from './review'
import { useUnsaved } from '../lib/unsaved'

type Appointment = Schemas['AppointmentView']
type Proposal = Schemas['VisitDictationProposal']

/** Тишина: столько перезапусков подряд без единого слова или столько времени без речи — пауза. */
const MAX_QUIET_RESTARTS = 5
const MAX_QUIET_MS = 2 * 60_000

/** Часы для счётчика тишины (вне компонента: в обработчиках, не при отрисовке). */
function clock(): number {
  return Date.now()
}


/** Подсказка до записи — одной строкой: врач понимает, что сказать, и только потом нажимает «Начать запись». */
const DICTATION_HINT = 'Скажите зуб, что было и что сделали. Например: «36 — кариес, поставили пломбу».'
/** «Что ещё можно сказать ›» — свёрнуто: нужно не каждый раз. */
const DICTATION_MORE: { title: string; say: string }[] = [
  { title: 'Другие зубы', say: '«46 — каналы, в следующий раз»' },
  { title: 'Следующий визит', say: '«Контроль через две недели»' },
  { title: 'Заметка', say: '«Жаловался на чувствительность»' },
]

function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}


/**
 * «🎤 Сказать Альтрону» у заметки о приёме: врач говорит — браузер переводит речь в текст (звук никуда
 * не уходит), ИИ на сервере раскладывает текст по карте зубов, плану и заметке, врач проверяет и
 * нажимает «Сохранить». Без нажатия ничего не пишется. Нет распознавания — поле для текста
 * (на телефоне есть микрофон на клавиатуре); нет ИИ — текст идёт в заметку как есть.
 * Права — как у заметки (врач приёма и админ): блок показывают, только когда заметка открылась.
 */
/** Кнопка «🎤 Сказать Альтрону» — в строке подписи заметки (VisitNote): она зовёт start(). */
export type DictationHandle = { start: () => void }

export function Dictation({ appointment: a, current, onActive, ref }: {
  ref?: Ref<DictationHandle>
  appointment: Appointment
  /** Заметка сейчас: к ней (к её разделам) добавится надиктованное. */
  current: CurrentNote
  onActive: (active: boolean) => void
}) {
  const [step, setStep] = useState<'idle' | 'speak' | 'review'>('idle')
  const [text, setText] = useState('')
  const [interim, setInterim] = useState('')
  const [listening, setListening] = useState(false)
  const [micProblem, setMicProblem] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [saved, setSaved] = useState('')
  // Запись хоть раз начиналась в этой диктовке: до этого — экран «прочитать и нажать «Начать запись»»
  const [started, setStarted] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const Speech = speechRecognition()
  const canSpeak = Speech != null && !micProblem

  // Врач хочет, чтобы запись шла (нажал «Начать запись»/«Дописать» и ещё не «Стоп»/«Готово»).
  // Браузер сам заканчивает распознавание после тишины (Safari, Chrome) — тогда тихо начинаем заново.
  const wanted = useRef(false)
  const textNow = useRef('')
  // Текст и в состоянии (экран), и в ref (обработчики распознавания читают самое свежее)
  const putText = (t: string) => {
    textNow.current = t
    setText(t)
  }
  const quiet = useRef({ restarts: 0, since: 0 })
  const [pauseNote, setPauseNote] = useState('')
  // «Готово» во время записи: ждём, пока браузер допишет последние слова (onend), и только тогда разбор
  const finishing = useRef(false)
  const finishTimer = useRef<number | undefined>(undefined)
  const [waitingEnd, setWaitingEnd] = useState(false)

  // Закрыли карточку во время записи — микрофон выключаем
  useEffect(() => () => {
    wanted.current = false
    finishing.current = false
    window.clearTimeout(finishTimer.current)
    recognition.current?.stop()
  }, [])

  // Звук не хранится: закрыть карточку с надиктованным — только с вопросом
  useUnsaved(step !== 'idle' && (step === 'review' || text.trim() !== ''))

  const go = (next: 'idle' | 'speak' | 'review') => {
    setStep(next)
    onActive(next !== 'idle')
  }

  const begin = () => {
    if (!Speech) return false
    const r = new Speech()
    r.lang = 'ru-RU'
    r.continuous = true
    r.interimResults = true
    // Сказанное до этой записи (дописал руками, говорил в несколько заходов, браузер перезапускался)
    const before = textNow.current.trim()
    let draft = ''
    r.onresult = (e) => {
      if (recognition.current !== r) return
      let final = ''
      draft = ''
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!
        if (res.isFinal) final += res[0].transcript
        else draft += res[0].transcript
      }
      if (final.trim() || draft.trim()) quiet.current = { restarts: 0, since: clock() }
      const next = [before, final.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' ')
      putText(next)
      setInterim(draft)
    }
    r.onerror = (e) => {
      if (recognition.current !== r) return
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
        wanted.current = false
        setMicProblem('Нет доступа к микрофону — разрешите его в браузере или напишите текстом')
      } else if (e.error === 'network') {
        wanted.current = false
        setPauseNote('Нет связи с распознаванием речи — запись остановлена.')
      }
    }
    r.onend = () => {
      if (recognition.current !== r) return
      // Недоговорённое слово, которое браузер не успел дописать, не теряем
      if (draft.trim()) {
        const next = [textNow.current.trim(), draft.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' ')
        putText(next)
      }
      draft = ''
      setInterim('')
      if (finishing.current) {
        finish()
        return
      }
      if (wanted.current) {
        const q = quiet.current
        if (q.restarts < MAX_QUIET_RESTARTS && clock() - q.since < MAX_QUIET_MS) {
          q.restarts++
          if (begin()) return
        } else {
          setPauseNote('Долго тихо — запись остановлена.')
        }
      }
      wanted.current = false
      setListening(false)
    }
    recognition.current = r
    try {
      r.start()
      return true
    } catch {
      recognition.current = null
      return false
    }
  }
  const listen = () => {
    setPauseNote('')
    quiet.current = { restarts: 0, since: clock() }
    wanted.current = true
    if (begin()) {
      setListening(true)
      setStarted(true)
    } else wanted.current = false
  }
  const stop = () => {
    wanted.current = false
    recognition.current?.stop()
    setListening(false)
  }

  const start = () => {
    setSaved('')
    putText('')
    setReview(null)
    setPauseNote('')
    setStarted(false)
    // Запись не начинается сама (2026-12-11, владелец: «пока читаешь, запись идёт — надо сначала понять,
    // потом записывать»): сначала одна строка подсказки и «🎤 Начать запись»
    go('speak')
  }
  useImperativeHandle(ref, () => ({ start }))

  const parse = useMutation<Proposal, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/dictation/parse', { params: { path: { id: a.id } }, body: { text: textNow.current.trim() } })),
    onSuccess: (p) => {
      setReview(reviewOf(p, current, true))
      go('review')
    },
    onError: (e) => {
      // Нет ИИ (не подключён, выключен клиникой, не ответил) — текст как заметка, врач поправит
      if (e.status === 409) {
        setReview({ ...reviewOf({ note: text }, current, false), problem: e.message })
        go('review')
      }
    },
  })
  // Разбор — только по «Готово»/«Разобрать» и ровно один раз
  const finish = () => {
    if (!finishing.current) return
    finishing.current = false
    window.clearTimeout(finishTimer.current)
    setWaitingEnd(false)
    setListening(false)
    if (textNow.current.trim()) parse.mutate()
  }
  const toParse = () => {
    if (finishing.current || parse.isPending) return
    finishing.current = true
    wanted.current = false
    const r = recognition.current
    if (listening && r) {
      setWaitingEnd(true)
      r.stop()
      // Браузер не прислал onend — не ждём вечно
      if (finishing.current) finishTimer.current = window.setTimeout(finish, 1500)
    } else {
      finish()
    }
  }

  const cancel = () => {
    finishing.current = false
    window.clearTimeout(finishTimer.current)
    setWaitingEnd(false)
    stop()
    setReview(null)
    go('idle')
  }

  if (step === 'idle') {
    // Кнопка «🎤 Сказать Альтрону» — крупной строкой под подписью заметки; здесь только «Сохранено» после разбора
    return saved ? <p className="tone-ok small" role="status">{saved}</p> : null
  }

  if (step === 'speak') {
    const busy = parse.isPending || waitingEnd
    const shown = listening && interim ? `${text} ${interim.trim()}`.trim() : text
    const hasText = !!text.trim() || !!interim.trim()
    const parseError = parse.error && parse.error.status !== 409 && <p className="error" role="alert">{errorText(parse.error)}</p>

    // 1. До записи: прочитать одну строку и нажать «Начать запись»
    if (canSpeak && !started && !listening && !text.trim()) {
      return (
        <section className="dictation" aria-label="Диктовка">
          <h3>Диктовка</h3>
          <p className="dictation-hint">{DICTATION_HINT}</p>
          <SayExample />
          <MoreHint />
          <div className="actions">
            <button type="button" className="btn primary dictation-go" onClick={listen}>🎤 Начать запись</button>
            <button type="button" className="btn ghost" onClick={cancel}>Отмена</button>
          </div>
          <p className="hint small">Звук не сохраняется</p>
        </section>
      )
    }

    // 2. Идёт запись: только индикатор, текст и «Готово» / «Стоп»
    if (listening) {
      return (
        <section className="dictation" aria-label="Диктовка">
          <p className="dictation-live" role="status"><span className="dictation-dot" aria-hidden="true" />Идёт запись…</p>
          <textarea aria-label="Текст диктовки" rows={4} maxLength={5000} value={shown} readOnly
            placeholder="Говорите — текст появится здесь" />
          <div className="actions">
            <button type="button" className="btn primary" disabled={!hasText || busy} onClick={toParse}>
              {busy ? <><Spinner />Разбираем…</> : 'Готово'}</button>
            <button type="button" className="btn" disabled={busy} onClick={stop}>Стоп</button>
            <button type="button" className="btn ghost" onClick={cancel}>Отмена</button>
          </div>
          {parseError}
        </section>
      )
    }

    // 3. Остановлено (или браузер не распознаёт речь): поправить текст и «Разобрать»
    return (
      <section className="dictation" aria-label="Диктовка">
        <h3>Диктовка</h3>
        {!canSpeak && <>
          <p className="hint small">{micProblem || 'Браузер не распознаёт речь.'} Нажмите микрофон на клавиатуре или напишите текстом.</p>
          <p className="dictation-hint">{DICTATION_HINT}</p>
          <SayExample />
          <MoreHint />
        </>}
        {canSpeak && pauseNote && <p className="hint small" role="status">{pauseNote}</p>}
        <textarea aria-label="Текст диктовки" rows={4} maxLength={5000} value={text}
          placeholder={canSpeak ? 'Здесь появится сказанное' : 'Вставьте или напишите текст'} onChange={(e) => putText(e.target.value)} />
        <div className="actions">
          <button type="button" className="btn primary" disabled={!text.trim() || busy} onClick={toParse}>
            {busy ? <><Spinner />Разбираем…</> : 'Разобрать'}</button>
          {canSpeak && <button type="button" className="btn voice-btn" disabled={busy} onClick={listen}>
            {text.trim() ? '🎤 Дописать' : '🎤 Начать запись'}</button>}
          <button type="button" className="btn ghost" onClick={cancel}>Отмена</button>
        </div>
        <p className="hint small">Звук не сохраняется</p>
        {parseError}
      </section>
    )
  }

  return (
    <ProposalReview appointment={a} initial={review!}
      onSaved={(done) => { setSaved(done); setReview(null); putText(''); go('idle') }} onCancel={cancel} />
  )
}

/** Наглядный пример фразы: какой зуб, какие поверхности (О — жевательная, М — передняя…), что было и что сделали. */
function SayExample() {
  return (
    <figure className="say-example" aria-label="Пример фразы">
      <SurfaceDiagram number={27} value={['O', 'M']} state="CARIES" className="say-example-tooth" label="Пример: зуб 27, поверхности О и М" />
      <figcaption>
        <b>«27, О М — кариес, поставили пломбу»</b>
        <span className="hint small">зуб 27 · поверхности О и М · что было: кариес · что сделали: пломба. Поверхности называть необязательно.</span>
      </figcaption>
    </figure>
  )
}

/** «Что ещё можно сказать ›» — свёрнутый короткий список. */
function MoreHint() {
  return (
    <details className="dictation-more">
      <summary>Что ещё можно сказать <span aria-hidden="true">›</span></summary>
      <ul aria-label="Что ещё можно сказать">
        {DICTATION_MORE.map((m) => <li key={m.title}><b>{m.title}:</b> {m.say}</li>)}
      </ul>
    </details>
  )
}
