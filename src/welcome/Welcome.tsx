import { useEffect, useState } from 'react'

import './welcome.css'
import { welcomeWord } from './word'

/** Сколько висит приветствие, потом плавно уходит (владелец 2026-11-30: «2–3 сек»). */
const WELCOME_MS = 2200
const FADE_MS = 450
/** Не чаще: обновили страницу или вернулись в приложение через минуту — сразу работа, без приветствия. */
const QUIET_MS = 2 * 60 * 60 * 1000
const SEEN = 'tish.welcome.at'

/** Показывать ли сейчас: не показывали последние 2 часа на этом устройстве. Только читаем (StrictMode зовёт дважды). */
function due(now: number): boolean {
  try {
    return now - Number(localStorage.getItem(SEEN) ?? 0) >= QUIET_MS
  } catch {
    return true
  }
}

/** Отметить показ — только время, не личные данные. */
function markSeen(now: number): void {
  try {
    localStorage.setItem(SEEN, String(now))
  } catch {
    // хранилище закрыто — в следующий раз покажем снова
  }
}

/**
 * Приветствие на весь экран при входе в приложение (владелец 2026-11-30: «вместо обновления — „Доброе утро, имя“, 2–3 сек,
 * потом открывается приложение»): Тишка, «Доброе утро,» и имя (первое слово из профиля), ниже клиника. Приложение
 * под ним уже грузится — приветствие и есть экран загрузки. Нажатие — сразу в работу. Не чаще раза в 2 часа на
 * устройстве; в автотестах не показываем (закрывало бы экран).
 */
export function Welcome({ name, clinic }: { name?: string | null; clinic?: string | null }) {
  const [shown, setShown] = useState(() => import.meta.env.MODE !== 'test' && due(Date.now()))
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!shown) return
    markSeen(Date.now())
    const fade = window.setTimeout(() => setLeaving(true), WELCOME_MS)
    const gone = window.setTimeout(() => setShown(false), WELCOME_MS + FADE_MS)
    return () => { window.clearTimeout(fade); window.clearTimeout(gone) }
  }, [shown])
  if (!shown) return null
  const first = (name ?? '').trim().split(/\s+/)[0]
  const skip = () => { setLeaving(true); window.setTimeout(() => setShown(false), FADE_MS) }
  return (
    <div className={leaving ? 'welcome leaving' : 'welcome'} role="status" onClick={skip}>
      <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={168} height={160} />
      <p className="welcome-word">{welcomeWord(new Date())}{first ? ',' : ''}</p>
      {first && <p className="welcome-name">{first} <span aria-hidden="true">👋</span></p>}
      {clinic && <p className="welcome-clinic">{clinic}</p>}
    </div>
  )
}
