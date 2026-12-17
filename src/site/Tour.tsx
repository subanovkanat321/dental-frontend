import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { FREE_LINE } from '../lib/brand'
import { DEMO_PATH } from '../lib/demo'
import { TishHero } from './TishHero'
import { TOUR_START, TOUR_STEPS, TOUR_TRY } from './tourSteps'
import { getJson, useDemoEnabled, type Links } from './web'
import { waLink } from '../lib/phone'
import './tour.css'

/*
 * «Тур по Tish» (/tour) — для владельцев клиник, которые ещё не клиенты (шаг 7А, по опыту Dentist Plus: их публичный
 * «Тур по системе» — для продаж). Девять коротких шагов: большой скриншот телефона, заголовок в одну строку и польза
 * в 1–2 предложения — не список функций. С 2026-11-30 — слайд-шоу и на телефоне, и на компьютере: один слайд на экране,
 * стрелки ‹ ›, свайп (лента со scroll-snap), точки, клавиши ←/→ и «N из M». Автопрокрутки нет: владелец клиники читает
 * в своём темпе. Подробности для тех, кто уже работает, — в руководстве (/guide); здесь — только то, что помогает решиться.
 * Регистрация — компактная кнопка «Регистрация клиники» (OFFER, с 2026-12-11; до того «Попробовать бесплатно») вверху справа (раньше «Начать» внизу путали с «начать тур»)
 * и большая — на последнем слайде и в конце страницы. Ведёт на /start?from=tour → «Платформа → Аналитика → Откуда пришли
 * клиники» (V237 бэкенда; метка tour — только для регистрации, ClinicSignups.SIGNUP_ONLY). Скриншоты — на вымышленной
 * клинике («Стоматология «Тест»», пациенты «… Тестов»), public/tour, WebP 600×1298; грузятся лениво, кроме первого.
 */

const IMG = `${import.meta.env.BASE_URL}tour/`
const LAST = TOUR_STEPS.length - 1

/** ← — назад, → — вперёд. */
function arrowKey(e: { key: string; preventDefault: () => void }, current: number, go: (i: number) => void) {
  if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1) }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1) }
}

export function Tour() {
  const track = useRef<HTMLOListElement>(null)
  const [current, setCurrent] = useState(0)
  const [links, setLinks] = useState<Links>({})
  // «Посмотреть демо» — рядом с итоговой кнопкой, только когда демо включено (GET /web/demo)
  const demo = useDemoEnabled()
  useEffect(() => { void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {})) }, [])
  const wa = links.supportWhatsapp ? waLink(links.supportWhatsapp) : null

  // Текущий слайд — по прокрутке ленты (свайп, стрелки, точки — всё через scrollLeft; слайд шириной в ленту)
  useEffect(() => {
    const el = track.current
    if (!el) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!el.clientWidth) return
        setCurrent(Math.max(0, Math.min(LAST, Math.round(el.scrollLeft / el.clientWidth))))
      })
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])

  const go = useCallback((i: number) => {
    const n = Math.max(0, Math.min(LAST, i))
    setCurrent(n)
    const el = track.current
    if (!el) return
    const smooth = !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
    el.scrollTo?.({ left: n * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  const onKey = (e: KeyboardEvent<HTMLElement>) => arrowKey(e, current, go)

  // Клавиши ←/→ работают и без фокуса на слайдах (компьютер: открыл страницу — листает стрелками)
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (document.activeElement && document.activeElement !== document.body) return
      arrowKey(e, current, go)
    }
    document.addEventListener('keydown', onDocKey)
    return () => document.removeEventListener('keydown', onDocKey)
  }, [current, go])

  const now = TOUR_STEPS[current] ?? TOUR_STEPS[0]!
  return (
    <div className="tour">
      <header className="tour-top">
        <a className="tour-brand" href="/about" aria-label="Tish — всё о программе">
          <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={20} height={30} /> Tish</a>
        <nav className="tour-top-links" aria-label="Ссылки">
          <a href="/about">О Tish</a>
          <a href="/login">Вход для клиники</a>
          <a className="tour-btn primary small" href={TOUR_START}>{TOUR_TRY}</a>
        </nav>
      </header>

      <main>
        {/* Первый экран в стиле /about (2026-12-17): общий TishHero — зуб на фоне, плашка, заголовок переливом; на телефоне низкий */}
        <section className="tour-hero" aria-labelledby="tour-title">
          <TishHero titleId="tour-title" size="compact" center pill="Тур по Tish · 2 минуты"
            title={<>Как клиника работает в Tish — <span className="tl-grad">за {TOUR_STEPS.length} шагов</span></>}
            lead="От записи пациента до кассы. Скриншоты — настоящая программа на вымышленной клинике." />
        </section>

        <section className="tour-carousel" aria-roledescription="слайд-шоу" aria-label="Шаги тура" onKeyDown={onKey}>
          <p className="sr-only" aria-live="polite">Шаг {current + 1} из {TOUR_STEPS.length}: {now.title}</p>
          <div className="tour-stage">
            {/* Большие стрелки по бокам слайда — для мыши на компьютере; для клавиатуры и экранного диктора — те, что под слайдом */}
            <button type="button" className="tour-arrow tour-arrow-side prev" onClick={() => go(current - 1)} disabled={current === 0}
              aria-hidden="true" tabIndex={-1}>‹</button>
            <ol ref={track} className="tour-steps" tabIndex={0} aria-label="Шаги: листайте влево и вправо или нажимайте стрелки">
              {TOUR_STEPS.map((s, i) => (
                <li key={s.img} id={`step-${i + 1}`} className="tour-step" aria-roledescription="слайд" aria-label={`Шаг ${i + 1} из ${TOUR_STEPS.length}`}>
                  <div className="tour-shot">
                    <div className="tour-phone">
                      <img src={`${IMG}${s.img}.webp`} alt={s.alt} width={600} height={1298} decoding="async"
                        loading={i === 0 ? 'eager' : 'lazy'} fetchPriority={i === 0 ? 'high' : undefined} />
                    </div>
                  </div>
                  <div className="tour-copy">
                    <p className="tour-num"><span className="num">{String(i + 1).padStart(2, '0')}</span> из {TOUR_STEPS.length}</p>
                    <h2>{s.title}</h2>
                    <p>{s.text}</p>
                    {i === LAST && (
                      <div className="tour-step-final">
                        <a className="tour-btn primary big" href={TOUR_START} tabIndex={i === current ? undefined : -1}>{TOUR_TRY}</a>
                        <p className="tour-note">{FREE_LINE}</p>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <button type="button" className="tour-arrow tour-arrow-side next" onClick={() => go(current + 1)} disabled={current === LAST}
              aria-hidden="true" tabIndex={-1}>›</button>
          </div>
          {/* Под слайдом: ‹ точки › и «N из M» — одинаково на телефоне и компьютере */}
          <div className="tour-nav">
            <button type="button" className="tour-arrow" onClick={() => go(current - 1)} disabled={current === 0} aria-label="Предыдущий шаг">‹</button>
            <div className="tour-nav-mid">
              <div className="tour-dots" role="group" aria-label="Перейти к шагу">
                {TOUR_STEPS.map((s, i) => (
                  <button key={s.img} type="button" className="tour-dot" aria-label={`Шаг ${i + 1}: ${s.title}`}
                    aria-current={i === current ? 'step' : undefined} onClick={() => go(i)} />
                ))}
              </div>
              <span className="tour-count num" aria-hidden="true">{current + 1} из {TOUR_STEPS.length}</span>
            </div>
            <button type="button" className="tour-arrow" onClick={() => go(current + 1)} disabled={current === LAST} aria-label="Следующий шаг">›</button>
          </div>
        </section>

        <section className="tour-final" aria-labelledby="tour-final">
          <h2 id="tour-final">Попробуйте на своей клинике — <span className="tour-grad">бесплатно</span></h2>
          <p className="tour-lead">{FREE_LINE} Клиника создаётся за пару минут — с телефона или компьютера.</p>
          <div className="tour-ctas">
            <a className="tour-btn primary big" href={TOUR_START}>{TOUR_TRY}</a>
            {demo && <a className="tour-btn big" href={DEMO_PATH}><span aria-hidden="true">👀</span> Посмотреть демо</a>}
            {wa && <a className="tour-btn big" href={wa} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">💬</span> Спросить в WhatsApp</a>}
          </div>
          <p className="tour-note">Хотите подробнее? <a href="/about">Всё о Tish</a> · <a href="/guide">Руководство со скриншотами</a> · <a href="/join#form">Помогите подключить</a></p>
          <p className="tour-note">Скриншоты — настоящая программа на вымышленной клинике: все имена и телефоны придуманы.</p>
        </section>
      </main>

      <footer className="tour-footer"><a href="/go">tish.kg</a> · <a href="/login">Вход для клиники</a> · <a href="/privacy">Конфиденциальность</a> · © {new Date().getFullYear()} Tish</footer>
    </div>
  )
}
