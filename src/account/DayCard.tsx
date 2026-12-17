import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { useNewQuestions } from '../api/questions'
import { plural } from '../lib/plural'
import { somNumber, timeOf, ZONE } from '../lib/time'
import { useRequestCount } from '../patients/requestCount'
import { greeting } from '../welcome/today'
import { welcomeWord } from '../welcome/word'
import { dayTodos } from './dayTodos'

type Me = Schemas['BookingViewsMe']

const DATE = new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' })

/**
 * Карточка дня сверху окна «Tish AI» (бэклог «Ассистент Tish в приложении», 2026-12-17; как «Сегодня у вас» в Booka AI):
 * приветствие по времени суток, приёмы сегодня (всего · пришли · ждём), кто следующий и что требует внимания — каждая
 * строка открывает раздел. Цифры дня — `GET /api/assist/day` (сервер, по правам роли: денег и медкарты нет у тех, кому они
 * закрыты — поле null), заявки и вопросы — те же счётчики, что у значков меню (общий кэш, лишних запросов нет). Считает
 * программа, без ИИ — лимит не тратится. Пациент — только инициалы: окно видно с экрана.
 */
export function DayCard({ me, onOpen, onQuick, now = new Date() }: {
  me: Me
  /** Ссылка внутри приложения («appointment=12», «screen=tasks») — как кнопки ассистента */
  onOpen: (link: string) => void
  /** Готовый вопрос чата по коду («ALERTS») — ответ в чате */
  onQuick: (id: string) => void
  now?: Date
}) {
  const staff = Boolean(me.doctor)
  const q = useQuery({ queryKey: ['assist-day'], queryFn: () => unwrap(api.GET('/api/assist/day')), enabled: staff, staleTime: 60_000, retry: false })
  const requests = useRequestCount(staff).data?.count ?? 0
  const questions = useNewQuestions(staff).data?.count ?? 0
  const day = q.data
  const todos = day ? dayTodos(day, requests, questions) : []
  const stats = day ? [
    { key: 'total', n: day.total, label: day.own ? plural(day.total, 'мой приём', 'моих приёма', 'моих приёмов') : plural(day.total, 'приём', 'приёма', 'приёмов') },
    { key: 'done', n: day.done, label: 'пришли' },
    { key: 'left', n: day.left, label: 'ещё ждём' },
  ] : []
  return (
    <section className="day-card" aria-labelledby="day-card-title">
      <div className="day-card-head">
        <h3 id="day-card-title" className="day-card-hello">{greeting(welcomeWord(now), me.fullName)}</h3>
        <span className="day-card-date">{DATE.format(now)}{day && !day.own ? ' · вся клиника' : ''}</span>
      </div>
      {staff && q.isPending && <p className="hint small day-card-wait">Считаем ваш день…</p>}
      {day && (
        <>
          <div className="day-card-stats">
            {stats.map((s) => (
              <button key={s.key} type="button" className="day-card-stat" onClick={() => onOpen('screen=schedule')} aria-label={`${s.n} ${s.label}`}>
                <span className="day-card-n">{s.n}</span>
                <span className="day-card-label">{s.label}</span>
              </button>
            ))}
            {day.revenueSom != null && (
              <button type="button" className="day-card-stat money" onClick={() => onOpen('screen=cash')}
                aria-label={`${day.own ? 'Моя выручка' : 'Выручка'} сегодня: ${somNumber(day.revenueSom)} сом`}>
                <span className="day-card-n">{somNumber(day.revenueSom)}</span>
                <span className="day-card-label">{day.own ? 'моя выручка, сом' : 'выручка, сом'}</span>
              </button>
            )}
          </div>
          {day.next ? (
            <button type="button" className="day-card-next" onClick={() => onOpen(day.next!.link)}>
              <span className="day-card-next-label">Следующий</span>
              <span className="day-card-next-who"><b>{timeOf(day.next.startAt)}</b> · {day.next.patient}{day.next.doctor ? ` · ${day.next.doctor}` : ''}</span>
              <span className="day-card-go" aria-hidden="true">›</span>
            </button>
          ) : day.total > 0 && <p className="hint small day-card-none">Сегодня больше никого не ждём 🙌</p>}
          {todos.length > 0 && (
            <ul className="day-card-todos" aria-label="Требует внимания">
              {todos.map((t) => (
                <li key={t.key}>
                  <button type="button" className={t.hot ? 'day-card-todo hot' : 'day-card-todo'}
                    onClick={() => (t.quick ? onQuick(t.quick) : t.link && onOpen(t.link))}>
                    <span aria-hidden="true">{t.icon}</span><span className="day-card-todo-text">{t.text}</span><span className="day-card-go" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
