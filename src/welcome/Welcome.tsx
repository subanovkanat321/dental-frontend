import { useEffect, useState } from 'react'

import { festiveShown } from '../lib/season'

import { playBuzz, unlockSound } from './buzz'
import './welcome.css'
import { WelcomeScene } from './Scene'
import { welcomeWord } from './word'

/** Сколько висит приветствие, потом плавно уходит (владелец 2026-11-30: «2–3 сек»; сценка успевает за ~2 с). */
const WELCOME_MS = 2400
const FADE_MS = 450
/** Вернулись в открытое приложение (iPhone держит его в фоне) после такой паузы — это новый вход, здороваемся снова. */
const AWAY_MS = 20 * 60 * 1000

/**
 * Приветствие на весь экран при входе в приложение (владелец 2026-11-30: «вместо обновления — „Доброе утро, имя“, 2–3 сек,
 * потом открывается приложение»; «каждый раз, когда заходят»): сценка у кресла (Scene.tsx), «Доброе утро,» и имя (первое слово из профиля),
 * ниже клиника. Приложение под ним уже грузится — приветствие и есть экран загрузки. Нажатие — сразу в работу.
 * Показываем при каждом открытии и при возврате в приложение после {@link AWAY_MS} в фоне (переключились на WhatsApp
 * на минуту — без приветствия). В автотестах не показываем (закрывало бы экран).
 * В новогодний сезон врач на сценке — Дед Мороз, если клиника не выключила оформление (clinicOff) и сотрудник не скрыл его у себя.
 */
export function Welcome({ name, clinic, clinicOff }: { name?: string | null; clinic?: string | null; clinicOff?: boolean | null }) {
  const [shown, setShown] = useState(() => import.meta.env.MODE !== 'test')
  const [leaving, setLeaving] = useState(false)
  // Первое касание — разрешение на звук для следующих заставок
  useEffect(() => { if (import.meta.env.MODE !== 'test') unlockSound() }, [])
  // Возврат из фона после долгой паузы — снова приветствие
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) {
        setLeaving(false)
        setShown(true)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  useEffect(() => {
    if (!shown) return
    // «ззз» — когда на сценке жужжит наконечник (0,65–1,45 с); телефон не разрешил звук — тишина
    const buzz = window.setTimeout(() => playBuzz(800), 650)
    const fade = window.setTimeout(() => setLeaving(true), WELCOME_MS)
    const gone = window.setTimeout(() => setShown(false), WELCOME_MS + FADE_MS)
    return () => { window.clearTimeout(buzz); window.clearTimeout(fade); window.clearTimeout(gone) }
  }, [shown])
  if (!shown) return null
  const first = (name ?? '').trim().split(/\s+/)[0]
  const skip = () => { setLeaving(true); window.setTimeout(() => setShown(false), FADE_MS) }
  return (
    <div className={leaving ? 'welcome leaving' : 'welcome'} role="status" onClick={skip}>
      {/* Владелец 2026-11-30: приветствие наверху — сразу, с первой секунды; под ним сценка «врач лечит пациента под
          лампой, ззз»; внизу маленький «Tish» */}
      <div className="welcome-hello">
        <p className="welcome-word">{welcomeWord(new Date())}{first ? ',' : ''}</p>
        {first && <p className="welcome-name">{first} <span aria-hidden="true">👋</span></p>}
        {clinic && <p className="welcome-clinic">{clinic}</p>}
      </div>
      <WelcomeScene newYear={festiveShown(clinicOff)} />
      <span className="welcome-logo" aria-hidden="true">Tish</span>
    </div>
  )
}
