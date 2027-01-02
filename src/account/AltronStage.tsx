import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { api, unwrap, type Schemas } from '../api/client'
import { useNewQuestions } from '../api/questions'
import { useBack } from '../lib/back'
import { plural } from '../lib/plural'
import { openLink } from '../lib/telegram'
import { somNumber, timeOf, ZONE } from '../lib/time'
import { useDialog } from '../lib/useDialog'
import { useWakeLock } from '../lib/wakeLock'
import { useRequestCount } from '../patients/requestCount'
import { Orb } from '../voice/Orb'
import { VOICE_NAME } from '../voice/persona'
import { StopIcon } from '../voice/StopIcon'
import { TalkIcon } from '../voice/TalkIcon'
import type { StopBy, TalkAnswer, TalkState } from '../voice/useTalk'
import { dayTodos } from './dayTodos'
import './altron.css'

type Me = Schemas['BookingViewsMe']
type QuickChip = Schemas['AssistChatQuickChip']

const STATUS: Record<TalkState, string> = { off: 'пауза', listening: 'слушаю', thinking: 'думаю', speaking: 'отвечаю' }
const TITLE: Record<TalkState, string> = { off: 'Нажмите на шар и спросите', listening: 'Слушаю…', thinking: 'Думаю…', speaking: 'Отвечаю…' }
const HINT: Record<TalkState, string> = {
  off: 'Например: «Кто следующий?» или «Запиши Бакыта на завтра в 15:00»',
  listening: 'Говорите — замолчите, и я отвечу',
  thinking: 'Секунду',
  // Чем остановить ответ — отдельной строкой ниже (HOW): она видна и тогда, когда на этой строке стоит вопрос
  speaking: '',
}
/**
 * Чем остановить ответ, который звучит (владелец, 2027-01-02: «чтобы Альтрона можно было остановить… хорошо, стоп, дальше»).
 * На устройстве (word) называем слова, которые маленький распознаватель ловит надёжнее короткого «стоп».
 */
const HOW: Record<StopBy, string> = {
  speech: 'Чтобы остановить, скажите «стоп» или «хорошо» — или сразу новый вопрос',
  word: 'Чтобы остановить, скажите «хорошо» или «понятно» — или нажмите на шар',
  tap: 'Чтобы остановить, нажмите на шар',
}
const ORB_LABEL: Record<TalkState, string> = {
  off: 'Начать разговор',
  listening: 'Я договорил — ответить',
  thinking: `${VOICE_NAME} думает`,
  speaking: 'Остановить ответ',
}

const DATE = new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' })
const CLOCK = new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' })

/** Подсказок «Спросите» на экране: остальные готовые вопросы — в чате. */
export const STAGE_CHIPS = 5

/**
 * Экран «Альтрона» (2026-12-23, владелец показал чужого голосового помощника: «когда Альтрон отвечает, смотри, что
 * появляется на экране, — это очень круто»). Разговор голосом идёт на весь экран: в центре живой шар (voice/Orb) —
 * слушает, думает, отвечает; под ним вопрос, ответ и кнопки карточки («Да» можно сказать, а можно нажать); вокруг —
 * день клиники из `GET /api/assist/day`, по правам роли: ближайшие приёмы, касса, что требует внимания, дела на
 * сегодня. Строка панели открывает своё место в приложении, подсказка «Спросите» — задаёт вопрос.
 * <p>
 * Сцена тёмная в обеих темах (как 3D-карта зубов): это отдельный режим, а не раздел. Пациент — только инициалы, как в
 * карточке дня: экран видно из кресла. Свой вид, не копия: цвета Tish, обычные подписи без моноширинного шрифта.
 */
export function AltronStage({ me, state, heard, asked, answer, note, stopBy = 'tap', level, beat, chips, onTap, onChoose, onQuick, onOpen, onStop, onClose,
  now = new Date() }: {
  me?: Me
  state: TalkState
  /** Чем остановить ответ, который звучит: голосом, словом остановки или только нажатием на шар */
  stopBy?: StopBy
  /** Что слышно прямо сейчас (распознавание браузера) */
  heard: string
  /** Последний вопрос */
  asked: string
  answer: TalkAnswer | null
  /** Почему остановились или молчим */
  note: string | null
  level: () => number | null
  beat: () => number
  chips: QuickChip[]
  /** Нажали на шар: начать, «я договорил» или остановить ответ */
  onTap: () => void
  /** Кнопка карточки — вместо слова */
  onChoose: (action: () => Promise<TalkAnswer>, label: string) => void
  onQuick: (chip: QuickChip) => void
  /** Ссылка внутри приложения («appointment=12») — экран закрывается */
  onOpen: (link: string) => void
  /** «Закончить» — остановить разговор и закрыть экран */
  onStop: () => void
  onClose: () => void
  now?: Date
}) {
  const staff = Boolean(me?.doctor)
  // Экран может стоять открытым весь день (монитор у регистратуры) — день клиники обновляем раз в минуту
  const q = useQuery({ queryKey: ['assist-day'], queryFn: () => unwrap(api.GET('/api/assist/day')), enabled: staff, staleTime: 60_000,
    refetchInterval: 60_000, retry: false })
  const requests = useRequestCount(staff).data?.count ?? 0
  const questions = useNewQuestions(staff).data?.count ?? 0
  const day = q.data
  const attention = day ? dayTodos(day, requests, questions) : []
  // Выручку видит не каждая роль (решает сервер); видна — долги показываем рядом с ней, а не среди дел
  const cash = day?.revenueSom != null
  const debts = cash ? attention.find((t) => t.key === 'debts') : undefined
  // Дела — своей панелью, поэтому в «Требует внимания» их строку не повторяем
  const todos = attention.filter((t) => t.key !== 'tasks' && t !== debts)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  useBack(onClose)
  useDialog(onClose, dialog, closeBtn)
  // Часы экрана: раз в полминуты достаточно
  const [clock, setClock] = useState(now)
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const talking = state !== 'off'
  // Идёт разговор — экран не гаснет: руки заняты, трогать его некому
  useWakeLock(talking)
  const line = state === 'listening' && heard ? `«${heard}»` : asked ? `«${asked}»` : HINT[state]
  const open = (link?: string, url?: string) => {
    if (link) onOpen(link)
    else if (url) openLink(url)
  }
  return createPortal(
    <div ref={dialog} className="altron" role="dialog" aria-modal="true" aria-label={`${VOICE_NAME} — разговор голосом`} data-state={state}>
      <header className="altron-bar">
        <div className="altron-id">
          <strong>{VOICE_NAME}</strong>
          <span>помощник Tish</span>
        </div>
        <p className="altron-status"><i aria-hidden="true" />{STATUS[state]}</p>
        <span className="altron-clock"><b className="num">{CLOCK.format(clock)}</b> · {DATE.format(clock)}</span>
        <button ref={closeBtn} type="button" className="altron-close" aria-label="Закрыть" onClick={onClose}>✕</button>
      </header>
      <div className="altron-grid">
        <div className="altron-center">
          <button type="button" className="altron-orb" aria-label={ORB_LABEL[state]} disabled={state === 'thinking'} onClick={onTap}>
            <Orb state={state === 'off' ? 'idle' : state} level={level} beat={beat} />
            {state === 'off' && <TalkIcon />}
            {state === 'speaking' && <StopIcon />}
          </button>
          <h2 className="altron-title" role="status">{TITLE[state]}</h2>
          <p className="altron-heard">{line}</p>
          {/* Как остановить ответ — сразу под вопросом: под длинным ответом подсказку не видно. Место держим весь разговор,
              чтобы ответ не прыгал, когда «Альтрон» замолкает */}
          {talking && <p className="altron-how">{state === 'speaking' ? HOW[stopBy] : ''}</p>}
          {note && <p className="altron-note" role="status">{note}</p>}
          {answer && (
            <section className="altron-answer" aria-label="Ответ">
              {answer.template && <span className="altron-badge">По данным клиники — без ИИ</span>}
              <p className="altron-text">{answer.text}</p>
              {(answer.yes || answer.no || answer.choices?.length || answer.links?.length) ? (
                <div className="altron-buttons">
                  {answer.yes && <button type="button" className="altron-btn yes" disabled={state === 'thinking'} onClick={() => onChoose(answer.yes!, 'Да')}>Да</button>}
                  {answer.no && <button type="button" className="altron-btn" disabled={state === 'thinking'} onClick={() => onChoose(answer.no!, 'Нет')}>Нет</button>}
                  {answer.choices?.map((c) => (
                    <button key={c.label} type="button" className="altron-btn" disabled={state === 'thinking'} onClick={() => onChoose(c.pick, c.label)}>{c.label}</button>
                  ))}
                  {answer.links?.map((l) => (
                    <button key={l.label} type="button" className="altron-btn link" onClick={() => open(l.link, l.url)}>{l.label}</button>
                  ))}
                </div>
              ) : null}
            </section>
          )}
          <div className="altron-foot">
            <button type="button" className="altron-btn" onClick={onStop}>Закончить</button>
            {/* «Стоп» заканчивает разговор, когда «Альтрон» слушает; пока он отвечает, «стоп» только обрывает ответ */}
            {state === 'listening' && <span className="altron-tip">или скажите «стоп»</span>}
          </div>
        </div>
        {day && (
          <div className="altron-side first">
            <section className="altron-panel" aria-labelledby="altron-today">
              <h3 id="altron-today">Сегодня{day.own ? '' : ' · вся клиника'}</h3>
              <p className="altron-big">
                <b className="num">{day.total}</b>
                <span>{day.own ? plural(day.total, 'мой приём', 'моих приёма', 'моих приёмов') : plural(day.total, 'приём', 'приёма', 'приёмов')}</span>
              </p>
              <p className="altron-sub">пришли {day.done} · ещё ждём {day.left}</p>
              {day.upcoming.length > 0 ? (
                <ul className="altron-rows" aria-label="Ближайшие приёмы">
                  {day.upcoming.map((a) => (
                    <li key={a.link}>
                      <button type="button" className="altron-row" onClick={() => onOpen(a.link)}>
                        <time className="num">{timeOf(a.startAt)}</time>
                        <span className="who">{a.patient}</span>
                        {a.doctor && <span className="dim">{a.doctor}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="altron-sub">{day.total > 0 ? 'Сегодня больше никого не ждём' : 'Сегодня приёмов нет'}</p>}
              <p className="altron-sub tail">Завтра — {day.tomorrow} {plural(day.tomorrow, 'приём', 'приёма', 'приёмов')}</p>
            </section>
            {cash && day.revenueSom != null && (
              <section className="altron-panel" aria-labelledby="altron-cash">
                <h3 id="altron-cash">{day.own ? 'Моя выручка сегодня' : 'Выручка сегодня'}</h3>
                <button type="button" className="altron-big as-button" onClick={() => onOpen('screen=cash')}>
                  <b className="num">{somNumber(day.revenueSom)}</b>
                  <span>сом</span>
                </button>
                {debts?.link && (
                  <ul className="altron-rows">
                    <li><button type="button" className="altron-row" onClick={() => onOpen(debts.link!)}><span className="who">{debts.text}</span></button></li>
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
        <div className="altron-side second">
          {todos.length > 0 && (
            <section className="altron-panel" aria-labelledby="altron-todos">
              <h3 id="altron-todos">Требует внимания</h3>
              <ul className="altron-rows">
                {todos.map((t) => (
                  <li key={t.key}>
                    <button type="button" className={t.hot ? 'altron-row hot' : 'altron-row'}
                      onClick={() => (t.quick ? onQuick({ id: t.quick, label: t.text }) : t.link && onOpen(t.link))}>
                      <span aria-hidden="true">{t.icon}</span>
                      <span className="who">{t.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {day && day.todo.length > 0 && (
            <section className="altron-panel" aria-labelledby="altron-tasks">
              <h3 id="altron-tasks">Дела на сегодня · {day.tasks}</h3>
              <ul className="altron-rows">
                {day.todo.map((t) => (
                  <li key={t.link}>
                    <button type="button" className={t.overdue ? 'altron-row hot' : 'altron-row'} onClick={() => onOpen(t.link)}>
                      <span className="who">{t.title}</span>
                      {t.dueAt && <span className="dim num">{t.overdue ? 'срок прошёл' : `до ${timeOf(t.dueAt)}`}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {day.tasks > day.todo.length && (
                <button type="button" className="altron-more" onClick={() => onOpen('screen=tasks')}>Ещё {day.tasks - day.todo.length} — все задачи</button>
              )}
            </section>
          )}
          {chips.length > 0 && (
            <section className="altron-panel" aria-labelledby="altron-ask">
              <h3 id="altron-ask">Спросите вслух или нажмите</h3>
              <div className="altron-chips">
                {chips.slice(0, STAGE_CHIPS).map((c) => (
                  <button key={c.id} type="button" className="altron-chip" disabled={state === 'thinking'} onClick={() => onQuick(c)}>{c.label}</button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
