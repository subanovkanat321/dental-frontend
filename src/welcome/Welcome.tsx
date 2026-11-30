import { useEffect, useState } from 'react'

import './welcome.css'
import { welcomeWord } from './word'

/** Сколько висит приветствие, потом плавно уходит (владелец 2026-11-30: «2–3 сек»). */
const WELCOME_MS = 2600
const FADE_MS = 450
/** Вернулись в открытое приложение (iPhone держит его в фоне) после такой паузы — это новый вход, здороваемся снова. */
const AWAY_MS = 20 * 60 * 1000

/**
 * Приветствие на весь экран при входе в приложение (владелец 2026-11-30: «вместо обновления — „Доброе утро, имя“, 2–3 сек,
 * потом открывается приложение»; «каждый раз, когда заходят»): Тишка, «Доброе утро,» и имя (первое слово из профиля),
 * ниже клиника. Приложение под ним уже грузится — приветствие и есть экран загрузки. Нажатие — сразу в работу.
 * Показываем при каждом открытии и при возврате в приложение после {@link AWAY_MS} в фоне (переключились на WhatsApp
 * на минуту — без приветствия). В автотестах не показываем (закрывало бы экран).
 */
export function Welcome({ name, clinic }: { name?: string | null; clinic?: string | null }) {
  const [shown, setShown] = useState(() => import.meta.env.MODE !== 'test')
  const [leaving, setLeaving] = useState(false)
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
    const fade = window.setTimeout(() => setLeaving(true), WELCOME_MS)
    const gone = window.setTimeout(() => setShown(false), WELCOME_MS + FADE_MS)
    return () => { window.clearTimeout(fade); window.clearTimeout(gone) }
  }, [shown])
  if (!shown) return null
  const first = (name ?? '').trim().split(/\s+/)[0]
  const skip = () => { setLeaving(true); window.setTimeout(() => setShown(false), FADE_MS) }
  return (
    <div className={leaving ? 'welcome leaving' : 'welcome'} role="status" onClick={skip}>
      {/* Заставка (владелец 2026-11-30, «как у O!Travel, но своё»): Тишка выпрыгивает → рядом выезжает «Tish» →
          по зубу пробегает блеск «чистого зуба» и пролетает звёздочка → приветствие */}
      <div className="welcome-brand" aria-hidden="true">
        <span className="welcome-tooth">
          <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={120} height={114} />
          <span className="welcome-shine" />
        </span>
        <span className="welcome-logo">Tish</span>
        <svg className="welcome-star" viewBox="0 0 24 24" width="28" height="28"><path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z" /></svg>
      </div>
      <p className="welcome-word">{welcomeWord(new Date())}{first ? ',' : ''}</p>
      {first && <p className="welcome-name">{first} <span aria-hidden="true">👋</span></p>}
      {clinic && <p className="welcome-clinic">{clinic}</p>}
    </div>
  )
}
