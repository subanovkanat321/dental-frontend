import { useEffect, useState } from 'react'

import './welcome.css'
import { welcomeWord } from './word'

/** Сколько висит приветствие, потом плавно уходит (владелец 2026-11-30: «2–3 сек»). */
const WELCOME_MS = 3000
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
      {/* Заставка-сценка (владелец 2026-11-30: «как стоматолог лечит зуб пациенту»): Тишка приземляется с пятнышком
          кариеса → прилетает бормашина и «жужжит» → пятнышко исчезает → искорки чистого зуба → «Tish» и приветствие */}
      <div className="welcome-brand" aria-hidden="true">
        <span className="welcome-tooth">
          <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={156} height={148} />
          <span className="welcome-caries" />
          <svg className="welcome-drill" viewBox="0 0 120 40" width="120" height="40">
            <rect x="20" y="12" width="96" height="16" rx="8" fill="#cfd8dc" stroke="#78909c" strokeWidth="2" />
            <rect x="96" y="10" width="8" height="20" rx="3" fill="var(--accent)" />
            <rect x="6" y="15" width="18" height="10" rx="4" fill="#b0bec5" stroke="#78909c" strokeWidth="2" />
            <rect x="0" y="18" width="8" height="4" rx="2" fill="#607d8b" />
          </svg>
          <svg className="welcome-spark s1" viewBox="0 0 24 24"><path d="M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z" /></svg>
          <svg className="welcome-spark s2" viewBox="0 0 24 24"><path d="M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z" /></svg>
          <svg className="welcome-spark s3" viewBox="0 0 24 24"><path d="M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z" /></svg>
        </span>
        <span className="welcome-logo">{'Tish'.split('').map((ch, n) => <span key={n} style={{ animationDelay: `${1.2 + n * 0.07}s` }}>{ch}</span>)}</span>
      </div>
      <p className="welcome-word">{welcomeWord(new Date())}{first ? ',' : ''}</p>
      {first && <p className="welcome-name">{first} <span aria-hidden="true">👋</span></p>}
      {clinic && <p className="welcome-clinic">{clinic}</p>}
    </div>
  )
}
