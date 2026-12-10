import { useIsFetching, useQueries } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { festiveShown } from '../lib/season'
import { todayIn } from '../lib/time'

import { playBuzz, unlockSound } from './buzz'
import { useAppReady } from './ready'
import './welcome.css'
import { WelcomeScene } from './Scene'
import { greeting, todayLine, todayScope } from './today'
import { welcomeWord } from './word'

type Me = Schemas['BookingViewsMe']

/** Всё загрузилось — ждём столько тишины в запросах (раздел мог ещё не начать свои), потом уходим. */
const SETTLE_MS = 120
/** Короткое растворение — не пауза: приложение под заставкой уже готово. */
const FADE_MS = 200
/** Предохранитель: завис один запрос — заставка всё равно уходит, раздел покажет свою «Загрузку». */
const MAX_MS = 6000

/**
 * Заставка при входе в приложение (владелец 2026-11-30: «Доброе утро, имя»): приветствие с именем сотрудника, клиника,
 * строка «Сегодня у вас 8 приёмов» и сценка у кресла (Scene.tsx), внизу «Tish». Это и есть экран загрузки
 * (владелец 2026-12-10: «без задержки»): висит, пока открывается раздел и отвечают его первые запросы, и сразу уходит —
 * без минимального времени (раньше — всегда 2,4 с + 0,45 с растворения и ещё раз после 20 минут в фоне). Нажатие —
 * сразу в работу. В автотестах не показываем (закрывало бы экран).
 * В новогодний сезон врач на сценке — Дед Мороз, если клиника не выключила оформление (clinicOff) и сотрудник не скрыл его у себя.
 */
export function Welcome({ me }: { me: Me }) {
  const [shown, setShown] = useState(() => import.meta.env.MODE !== 'test')
  const [leaving, setLeaving] = useState(false)
  const appReady = useAppReady()
  // Строка «Сегодня у вас N приёмов» грузится сама и заставку не держит
  const fetching = useIsFetching({ predicate: (q) => q.queryKey[0] !== 'counts' })
  // Первое касание — разрешение на звук для следующих заставок
  useEffect(() => { if (import.meta.env.MODE !== 'test') unlockSound() }, [])
  useEffect(() => {
    if (!shown || leaving || !appReady || fetching > 0) return
    const settle = window.setTimeout(() => setLeaving(true), SETTLE_MS)
    return () => window.clearTimeout(settle)
  }, [shown, leaving, appReady, fetching])
  useEffect(() => {
    if (!shown) return
    // «вжжж» — когда на сценке жужжит наконечник (0,65–1,45 с); заставка ушла раньше или телефон не разрешил звук — тишина
    const buzz = window.setTimeout(() => playBuzz(800), 650)
    const cap = window.setTimeout(() => setLeaving(true), MAX_MS)
    return () => { window.clearTimeout(buzz); window.clearTimeout(cap) }
  }, [shown])
  useEffect(() => {
    if (!leaving) return
    const gone = window.setTimeout(() => setShown(false), FADE_MS)
    return () => window.clearTimeout(gone)
  }, [leaving])
  if (!shown) return null
  return <WelcomeView me={me} leaving={leaving} onSkip={() => setLeaving(true)} />
}

/** Сам экран заставки (без таймеров) — его рисуют тесты. */
export function WelcomeView({ me, leaving = false, onSkip, now = new Date() }: { me: Me; leaving?: boolean; onSkip?: () => void; now?: Date }) {
  const scope = todayScope(me)
  const today = todayIn()
  // Тот же запрос и ключ, что «N записей сегодня» в выборе врача (DoctorPicker): расписание потом берёт его из кэша
  const counts = useQueries({
    queries: (scope?.doctorIds ?? []).map((id) => ({
      queryKey: ['counts', id, today, 1],
      queryFn: () => unwrap(api.GET('/api/appointments/counts', { params: { query: { from: today, days: 1, doctorId: id } } })),
      staleTime: 60_000,
    })),
  })
  const line = scope ? todayLine(scope.kind, counts.map((q) => (q.data ? q.data[0]?.booked ?? 0 : null))) : null
  return (
    <div className={leaving ? 'welcome leaving' : 'welcome'} role="status" onClick={onSkip}>
      {/* Владелец 2026-12-10: приветствие прямо над сценкой, вся группа по центру экрана; внизу маленький «Tish» */}
      <div className="welcome-main">
        <div className="welcome-hello">
          <h1 className="welcome-word">{greeting(welcomeWord(now), me.fullName)}</h1>
          {me.clinic?.brandName && <p className="welcome-clinic">{me.clinic.brandName}</p>}
          {/* Место под строку держим всегда: пришли числа — экран не прыгает */}
          <p className="welcome-today">{line && <span>{line}</span>}</p>
        </div>
        <WelcomeScene newYear={festiveShown(me.clinic?.festiveOff, now)} />
      </div>
      <span className="welcome-logo" aria-hidden="true">Tish</span>
    </div>
  )
}
