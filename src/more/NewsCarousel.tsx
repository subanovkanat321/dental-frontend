import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { openMine, type Page } from '../lib/route'
import { openLink, telegram } from '../lib/telegram'
import { shortDate } from '../lib/time'
import { useMedia } from '../lib/useMedia'
import { howtoSets, sectionHowto } from '../stories/howto'
import { useStoriesSeen } from '../stories/seen'
import { StoryViewer } from '../stories/StoryViewer'
import type { StorySet } from '../stories/types'
import { TIPS, tipsFor, type Tip } from '../tips/catalog'
import { useTipsState } from '../tips/state'
import { promoSlides, seededRandom, type PromoSlide } from './promoSlides'
import { newsInSection, tipInSection } from './sectionMatch'
import './carousel.css'

type Me = Schemas['BookingViewsMe']
type News = Schemas['TishNewsControllerItem']

/**
 * Сколько стоит слайд (мс). Владелец просил «каждые 1–2 секунды», но за 1–2 с подпись, заголовок в две строки и строку
 * под ним не прочитать: ~12–15 слов — это 3–4 с чтения. 4 с — успевают прочитать и не скучают; палец, мышь или фокус на
 * карусели — пауза, «уменьшение движения» — без автолистания.
 */
export const SLIDE_MS = 4000

/** Больше слайдов — вместо точек счёт «3 / 42»: два десятка точек не различить и в них не попасть. */
const MAX_DOTS = 8

/** Новостей с сервера: все они — слайды (прочитанные — в конце). */
const NEWS_LIMIT = 10

/** Свайп длиннее — следующий/предыдущий слайд (px). */
const SWIPE = 40

/** «Новости Tish» — последние, что владелец отправил из бота в «Сообщество» → «Новости Tish» (GET /api/tish-news). Общие для всех клиник. */
function useTishNews(enabled: boolean) {
  return useQuery({
    queryKey: ['tish-news', NEWS_LIMIT],
    queryFn: () => unwrap(api.GET('/api/tish-news', { params: { query: { limit: NEWS_LIMIT } } })),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  })
}

/** Новость — набор из одного слайда со своим id: открыли — она прочитана (stories/seen.ts, ключ `news-<id>`). */
function newsAsSet(n: News): StorySet {
  return {
    id: `news-${n.id ?? ''}`.slice(0, 60),
    title: 'Новости Tish',
    icon: '📢',
    tone: 'var(--accent)',
    version: '1',
    slides: [{ key: n.id ?? n.title!, title: n.title!, text: n.text || undefined, meta: n.sentAt ? `Новости Tish · ${shortDate(n.sentAt)}` : 'Новости Tish' }],
  }
}

/** Куда ведёт совет: пункт «Я» / «Помощи» — новой записью с «‹ Назад», ссылка — наружу, руководство — его глава. */
function runTip(tip: Tip) {
  const a = tip.action
  if ('link' in a) return openLink(a.link)
  if ('guide' in a) return openMine('help', `guide/${a.guide}`)
  const [page, ...rest] = a.show.split('/')
  if ((page === 'me' || page === 'help') && rest.length) openMine(page, rest.join('/'))
  else window.location.hash = `/${a.show}`
}

/**
 * Карусель «Новости и советы» (2026-12-12, владелец прислал баннер банковского приложения: «вот такие сторисы можно
 * сделать? они каждые 1–2 секунды как слайд сами меняются… текущие новости в таком виде и все советы, новости»).
 * Одно место вместо трёх блоков: кружков-историй, «Совета дня» и «Новостей Tish» в «Ещё» (и того же по разделу на
 * странице раздела телефона). Источники — прежние: новости Tish (GET /api/tish-news), каталог советов по правам роли
 * (tips/catalog) и истории «как сделать» (stories/howto). Порядок — {@link promoSlides}.
 *
 * Советов нет, если человек сам нажал «Не показывать советы» (`hidden` в GET /api/me/tips). Просто выключенное по
 * умолчанию окно «Совет дня» (V275) советы в карусели не прячет.
 *
 * @param section страница раздела телефона: только новости, советы и истории этого раздела
 * @param compact компьютер (меню «Помощь»): ниже и мельче
 * @param onGo совет ведёт в другое место — закрыть то, что открыто поверх (меню «Помощь»)
 */
export function NewsCarousel({ me, section, compact, onGo }: { me: Me; section?: Page; compact?: boolean; onGo?: () => void }) {
  const staff = Boolean(me.doctor)
  const news = useTishNews(staff).data?.news
  const tipsState = useTipsState(staff)
  const phone = useMedia('(max-width: 760px)')
  const { isSeen, markSeen } = useStoriesSeen()
  const [viewer, setViewer] = useState<{ sets: StorySet[]; start: number } | null>(null)

  // Ждём ответа о советах: иначе у нажавших «Не показывать советы» они мелькнули бы на секунду
  const hideTips = tipsState.data ? tipsState.data.hidden === true : !tipsState.isError
  const used = tipsState.data?.used
  const tips = useMemo(() => (hideTips ? [] : tipsFor(me, { phone, telegram: Boolean(telegram()) }, [], used ?? [])
    .filter((t) => !section || tipInSection(t, section))), [me, phone, section, hideTips, used])
  const stories = useMemo(() => (section ? sectionHowto(me, section) : howtoSets(me)), [me, section])
  const list = useMemo(() => (news ?? []).filter((n) => n.title && (!section || newsInSection(n, section))), [news, section])
  // Прочитана: открывали её саму или (до карусели) смотрели «Что нового» до неё — тогда версия набора 'news' — id новости
  const isRead = useMemo(() => {
    const all = news ?? []
    const mark = all.findIndex((n) => n.id && isSeen({ id: 'news', title: '', icon: '', slides: [], version: n.id }))
    return (n: News) => isSeen(newsAsSet(n)) || (mark >= 0 && all.indexOf(n) >= mark)
  }, [news, isSeen])
  // Порядок — случайный на каждый заход (зерно на время показа: при перерисовке слайды не прыгают)
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const slides = useMemo(() => promoSlides({ news: list, isRead, tips, stories, random: seededRandom(seed) }), [list, isRead, tips, stories, seed])

  const open = (s: PromoSlide) => {
    const [kind, id] = [s.kind, s.key.slice(s.key.indexOf(':') + 1)]
    if (kind === 'tip') {
      const tip = TIPS.find((t) => t.id === id)
      if (tip) {
        onGo?.()
        runTip(tip)
      }
    } else if (kind === 'news') {
      // Все новости карусели (в её порядке) — по одной; листать дальше можно в просмотре
      const order = slides.filter((x) => x.kind === 'news').map((x) => list.find((n) => `news:${n.id ?? n.title}` === x.key)!)
      setViewer({ sets: order.map(newsAsSet), start: order.findIndex((n) => `news:${n.id ?? n.title}` === s.key) })
    } else {
      setViewer({ sets: stories, start: stories.findIndex((x) => x.id === id) })
    }
  }

  if (!staff || slides.length === 0) return null
  return (
    <>
      <Carousel slides={slides} compact={compact} onOpen={open}
        label={section ? 'Новости и советы раздела' : 'Новости и советы'} />
      {viewer && <StoryViewer sets={viewer.sets} start={Math.max(0, viewer.start)} onClose={() => setViewer(null)} onShown={markSeen} />}
    </>
  )
}

function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden')
  useEffect(() => {
    const on = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  return hidden
}

/** Цветов слайдов (tone-0…tone-5 в carousel.css): соседние слайды — разного цвета, как баннеры банка. */
export const TONES = 6

/** Мышиные события и фокус, пришедшие сразу после касания, — эмуляция браузера, а не мышь и не клавиатура (мс). */
const AFTER_TOUCH = 800

/**
 * Сама карусель — по образцу WAI-ARIA «Carousel»: `aria-roledescription="карусель"`, слайд — группа «3 из 12», пока
 * листается сама — живой области нет (читалка не перебивает), на паузе — `polite`. Сама листает каждые {@link SLIDE_MS}
 * и при «уменьшении движения» (на iPhone оно часто включено — тогда без анимации сдвига); пауза — мышь над ней, фокус с
 * клавиатуры внутри, палец на экране, вкладка скрыта; кнопка «❚❚» останавливает совсем. ←/→ с клавиатуры — когда
 * фокус внутри. Справа выглядывает край следующего слайда — видно, что баннеров несколько; нажатие на край — дальше.
 *
 * 2026-12-12, владелец: «почему сам не меняется?» — на iPhone касание слайда рождает эмулированный `mouseenter` (и фокус
 * кнопки), а `mouseleave` не приходит, пока не коснуться другого места: «мышь над каруселью» залипала навсегда. Теперь
 * мышь и фокус сразу после касания ({@link AFTER_TOUCH}) не считаются.
 */
export function Carousel({ slides, label, compact, onOpen, ms = SLIDE_MS }: {
  slides: PromoSlide[]
  label: string
  compact?: boolean
  onOpen: (slide: PromoSlide) => void
  ms?: number
}) {
  const n = slides.length
  // Помним ключ слайда, а не номер: дозагрузились советы — показанный слайд остаётся на месте
  const [at, setAt] = useState<string | null>(null)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [touching, setTouching] = useState(false)
  const [stopped, setStopped] = useState(false)
  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  const hidden = useHidden()
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const touchedAt = useRef(-Infinity)
  const fromTouch = () => Date.now() - touchedAt.current < AFTER_TOUCH
  const found = slides.findIndex((s) => s.key === at)
  const i = found >= 0 ? found : 0
  const slide = slides[i]!
  const next = n > 1 ? slides[(i + 1) % n]! : null
  const auto = n > 1 && !stopped
  const running = auto && !hover && !focus && !touching && !hidden

  useEffect(() => {
    if (!running) return
    const t = window.setTimeout(() => setAt(slides[(i + 1) % n]!.key), ms)
    return () => window.clearTimeout(t)
  }, [running, i, n, ms, slides])

  const go = (d: number) => setAt(slides[((i + d) % n + n) % n]!.key)
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false)
  }

  return (
    <section className={compact ? 'promo compact' : 'promo'} aria-roledescription="карусель" aria-label={label}
      onMouseEnter={() => { if (!fromTouch()) setHover(true) }} onMouseLeave={() => setHover(false)}
      onFocus={() => { if (!fromTouch()) setFocus(true) }} onBlur={onBlur}
      onKeyDown={(e) => {
        if (n < 2) return
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      }}
      onTouchStart={(e) => {
        const t = e.touches[0]
        if (t) touch.current = { x: t.clientX, y: t.clientY }
        swiped.current = false
        touchedAt.current = Date.now()
        setHover(false)
        setTouching(true)
      }}
      onTouchEnd={(e) => {
        const t = e.changedTouches[0]
        const from = touch.current
        touch.current = null
        touchedAt.current = Date.now()
        setTouching(false)
        if (!t || !from || n < 2) return
        const dx = t.clientX - from.x
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(t.clientY - from.y)) {
          swiped.current = true
          go(dx < 0 ? 1 : -1)
        }
      }}
      onTouchCancel={() => { touch.current = null; setTouching(false) }}>
      <div className="promo-track">
        <div className="promo-main">
          <div className="promo-live" aria-live={running ? 'off' : 'polite'}>
            <div className="promo-slide-wrap" role="group" aria-roledescription="слайд" aria-label={`${i + 1} из ${n}`}>
              <button type="button" key={slide.key} className={`promo-slide kind-${slide.kind} tone-${i % TONES}${reduced ? '' : ' moving'}`}
                onClick={() => {
                  if (swiped.current) { swiped.current = false; return }
                  onOpen(slide)
                }}>
                <SlideBody slide={slide} />
                <span className="sr-only">. {slide.cta}</span>
              </button>
            </div>
          </div>
          {n > 1 && (
            <div className="promo-controls">
              {n <= MAX_DOTS
                ? (
                  <span className="promo-dots">
                    {slides.map((s, k) => (
                      <button key={s.key} type="button" className={k === i ? 'promo-dot on' : 'promo-dot'} aria-current={k === i ? 'true' : undefined}
                        aria-label={`Слайд ${k + 1}: ${s.title}`} onClick={() => setAt(s.key)}><span /></button>
                    ))}
                  </span>
                  )
                : <span className="promo-count" aria-hidden="true">{i + 1} / {n}</span>}
              <button type="button" className="promo-pause" aria-pressed={stopped}
                aria-label={stopped ? 'Листать самим' : 'Остановить листание'} onClick={() => setStopped((s) => !s)}>
                {stopped ? '▶' : '❚❚'}
              </button>
            </div>
          )}
          {n > 1 && (
            <>
              <button type="button" className="promo-arrow prev" aria-label="Предыдущий слайд" onClick={() => go(-1)}>‹</button>
              <button type="button" className="promo-arrow next" aria-label="Следующий слайд" onClick={() => go(1)}>›</button>
            </>
          )}
        </div>
        {/* Край следующего слайда: для глаз и пальца; читалкам и Tab — стрелка «Следующий слайд» */}
        {next && (
          <div key={next.key} className={`promo-peek promo-slide kind-${next.kind} tone-${((i + 1) % n) % TONES}`} aria-hidden="true"
            onClick={() => go(1)}>
            <SlideBody slide={next} />
          </div>
        )}
      </div>
    </section>
  )
}

function SlideBody({ slide }: { slide: PromoSlide }) {
  return (
    <>
      <span className="promo-text">
        <span className="promo-label">{slide.label}{slide.fresh && <span className="promo-new"> · новое</span>}</span>
        <span className="promo-title">{slide.title}</span>
        {slide.accent && <span className="promo-accent">{slide.accent}</span>}
      </span>
      <span className="promo-art" aria-hidden="true">{slide.art}</span>
    </>
  )
}
