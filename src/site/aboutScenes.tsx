import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { reducedMotion, useCountUp, useSeen } from './motion'

/*
 * «Живые сцены» сайта для клиник (/about, владелец 2026-12-16: «у Diagnocat прям вау — сделай у нас так же»).
 * Приём оттуда — не видео, а маленькие сцены продукта на CSS, которые оживают, когда до них докрутили: переписка с ботом,
 * каналы, сходящиеся в Tish, бегущая строка, слова, которые «проявляются» прокруткой, и числа, что доезжают до итога.
 * Всё своё: наши цвета, наш продукт, вымышленные пациент и клиника. Меньше движения (prefers-reduced-motion) или нет
 * IntersectionObserver (тесты, старый браузер) — сразу итоговая картинка, без анимации.
 */

/** Сколько шагов сцены уже показано: идёт по таймеру, когда сцена на экране; в конце — пауза и сначала. */
function useSteps(total: number, play: boolean, stepMs: number, pauseMs: number): number {
  const still = reducedMotion()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!play || still) return
    const t = setTimeout(() => setStep((s) => (s >= total ? 0 : s + 1)), step >= total ? pauseMs : step === 0 ? 500 : stepMs)
    return () => clearTimeout(t)
  }, [play, still, step, total, stepMs, pauseMs])
  return still || !play ? total : step
}

type Line = { who: 'patient' | 'bot' | 'typing' | 'note'; body: ReactNode }

const CHAT: Line[] = [
  { who: 'patient', body: 'Здравствуйте! Можно на чистку в субботу?' },
  { who: 'typing', body: null },
  { who: 'bot', body: <>Конечно 🙂 В субботу свободно:<span className="chat-slots"><span>10:00</span><span className="pick">11:30</span><span>14:00</span></span></> },
  { who: 'patient', body: '11:30 👍' },
  { who: 'bot', body: <>✅ Записали: суббота, 11:30 — профчистка. Накануне напомним.</> },
  { who: 'note', body: <>📅 Новая запись из бота · 23:15</> },
]

/**
 * Пациент пишет боту ночью — бот сам отвечает и записывает. Ряды появляются по одному, «печатает…» — три точки;
 * последний — уведомление клинике. Имя клиники и пациент вымышленные.
 */
export function ChatScene() {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const step = useSteps(CHAT.length, seen, 1300, 3800)
  // «печатает…» видно, только пока следующий ряд — ответ бота
  const rows = CHAT.slice(0, step).filter((l, i) => l.who !== 'typing' || i === step - 1)
  return (
    <div ref={ref} className="scene chat-scene" role="img"
      aria-label="Переписка: пациент ночью просит записать на чистку, бот предлагает свободное время и записывает, клиника видит новую запись">
      <div className="chat-head" aria-hidden="true">
        <span className="chat-ava"><img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={16} height={24} /></span>
        <span><strong>Стоматология «Тест»</strong><small>бот · отвечает сразу</small></span>
        <span className="chat-time num">23:14</span>
      </div>
      <div className="chat-body" aria-hidden="true">
        {rows.map((l, i) => (
          <div key={i} className={`chat-row ${l.who}`}>
            {l.who === 'typing' ? <span className="chat-dots"><i /><i /><i /></span> : <span className="chat-bubble">{l.body}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

const CHANNELS: { label: string; ico: string; x: number; y: number }[] = [
  { label: 'Telegram-бот', ico: '✈️', x: 90, y: 70 },
  { label: 'Сайт клиники', ico: '🌐', x: 510, y: 70 },
  { label: 'Каталог tish.kg', ico: '🔎', x: 50, y: 210 },
  { label: 'Ссылка в Instagram', ico: '📸', x: 550, y: 210 },
  { label: 'Звонок в клинику', ico: '📞', x: 90, y: 350 },
  { label: 'Excel и другая программа', ico: '📄', x: 510, y: 350 },
]

/**
 * Все пути пациента — в одно расписание: линии рисуются от каналов к Tish, по ним бегут «заявки». Только то, что
 * есть на самом деле (Instagram — ссылкой на запись, не перепиской).
 */
export function HubScene() {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const still = reducedMotion()
  return (
    <div ref={ref} className={`scene hub-scene${seen ? ' play' : ''}`} role="img"
      aria-label="Telegram-бот, сайт клиники, каталог tish.kg, ссылка в Instagram, звонки и перенос из Excel — всё приходит в одно расписание Tish">
      <svg viewBox="0 0 600 420" aria-hidden="true">
        {CHANNELS.map((c, i) => {
          const d = `M${c.x} ${c.y} L300 210`
          return (
            <g key={c.label} style={{ '--i': i } as CSSProperties}>
              <path className="hub-line" d={d} pathLength={1} />
              {!still && seen && (
                <circle className="hub-packet" r="5">
                  <animateMotion dur="2.6s" begin={`${0.9 + i * 0.45}s`} repeatCount="indefinite" path={d} />
                </circle>
              )}
            </g>
          )
        })}
        <circle className="hub-ring" cx="300" cy="210" r="62" />
        <circle className="hub-core" cx="300" cy="210" r="46" />
      </svg>
      <span className="hub-center" aria-hidden="true">
        <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={26} height={39} /><b>Tish</b>
      </span>
      {CHANNELS.map((c, i) => (
        <span key={c.label} className="hub-node" aria-hidden="true"
          style={{ left: `${(c.x / 600) * 100}%`, top: `${(c.y / 420) * 100}%`, '--i': i } as CSSProperties}>
          <span className="ico">{c.ico}</span>{c.label}
        </span>
      ))}
    </div>
  )
}

/** Бегущая строка возможностей — две полосы навстречу; наведение — пауза; меньше движения — обычный перенос строк. */
export function Marquee({ rows }: { rows: string[][] }) {
  return (
    <div className="marquee" aria-label="Что есть в Tish">
      {rows.map((items, r) => (
        <div key={r} className={`marquee-row${r % 2 ? ' back' : ''}`}>
          <ul className="marquee-track">
            {items.map((x) => <li key={x}>{x}</li>)}
          </ul>
          {/* Копия — для бесшовного круга; читалкам не нужна */}
          <ul className="marquee-track copy" aria-hidden="true">
            {items.map((x) => <li key={x}>{x}</li>)}
          </ul>
        </div>
      ))}
    </div>
  )
}

/**
 * Фраза, которая «проявляется» прокруткой: слова из бледных становятся тёмными по мере того, как блок проходит экран.
 * Текст в DOM целиком — заголовок читается и без анимации.
 */
export function ScrollWords({ text, accent }: { text: string; accent?: string[] }) {
  const ref = useRef<HTMLSpanElement>(null)
  const words = text.split(' ')
  const [lit, setLit] = useState(() => (reducedMotion() || typeof requestAnimationFrame !== 'function' ? words.length : 0))
  useEffect(() => {
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') return
    let frame = 0
    const update = () => {
      frame = 0
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight || 1
      // 0 — верх фразы у низа экрана, 1 — у 35% высоты
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.65)))
      setLit(Math.round(p * words.length))
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame) }
  }, [words.length])
  return (
    <span ref={ref} className="scroll-words">
      {/* Читалкам — фраза целиком: пробелы между словами-span они теряют */}
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <span key={i}>
            <span className={`w${i < lit ? ' lit' : ''}${accent?.includes(w) ? ' acc' : ''}`}>{w}</span>{i < words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </span>
    </span>
  )
}

/** Число, что доезжает до итога, когда полоса цифр показалась. */
export function Stat({ value, suffix, label }: { value: number; suffix?: string; label: string }) {
  const [ref, seen] = useSeen<HTMLLIElement>()
  const n = useCountUp(value, seen, 1200)
  return (
    <li ref={ref} className="stat">
      <span className="stat-num num">{Math.round(n)}{suffix}</span>
      <span className="stat-label">{label}</span>
    </li>
  )
}
