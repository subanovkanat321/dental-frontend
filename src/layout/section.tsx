import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { Page } from '../lib/route'
import { whenHistorySettled } from '../lib/back'
import { useSectionActive } from '../lib/section'
import { subHref } from '../lib/sub'
import { matches, useMedia } from '../lib/useMedia'
import { isUiV2 } from '../lib/uiVersion'
import { countLabel, countOf, isLoud, sumOf, type Sub } from './nav'
import { NavCount } from './NavCount'
import { FitMeasure, FitMore } from './FitMore'
import { useFitRow } from './fitRow'
import { Icon } from './Icon'
import { NavContext, type NavApi } from './useSection'
import { PhoneSearchButton } from '../search/PhoneSearchButton'
import { useItemTabsHidden } from './itemPages'

/** Подсказку «здесь переключаются разделы» показали и закрыли (или про вкладки рассказал тур — tour/Tour.tsx) — только флаг, без данных. */
export const SUB_HINT_KEY = 'crm.subSwitchHint'

function hintSeen(): boolean {
  try {
    return localStorage.getItem(SUB_HINT_KEY) === 'seen'
  } catch {
    return true // приватный режим — не надоедать
  }
}

function markHintSeen(): void {
  try {
    localStorage.setItem(SUB_HINT_KEY, 'seen')
  } catch {
    // приватный режим
  }
}

/**
 * «?» у заголовка раздела без подразделов. Раздел из «Ещё» на телефоне (мини-приложение): заголовок уже в шапке
 * «‹ Название» (а `h1` страницы скрыт), и «?» оставался один своей строкой под ней (владелец 2026-12-12, «Для пациента»:
 * «вопросительный знак подними выше») — кладём его в шапку рядом с лупой (`nav.miniHelpSlot`), а пустую строку прячет
 * crm.css. Компьютер и обычные страницы — «?» на месте, у заголовка.
 */
export function TitleHint({ children }: { children: ReactNode }) {
  const nav = useContext(NavContext)
  // Скрытый раздел (App держит открытые живыми) не кладёт «?» в шапку видимого
  const visible = useSectionActive()
  if (!nav?.mini || !nav.miniHelpSlot) return <>{children}</>
  return visible ? createPortal(<span className="sub-tabs-helps"><span className="sub-tabs-help">{children}</span></span>, nav.miniHelpSlot) : null
}

/**
 * Заголовок раздела с подразделами — все вкладки над страницей, в несколько строк, если не влезли (`SubTabs`, с 2026-11-30
 * и на телефоне; до того на телефоне была строка «Склад · Материалы ▾» — `SubTitleBar`, теперь только у экранов «внутрь»
 * UI v2 на компьютере). Порталом в место
 * от Shell, вне шапки страницы, чтобы прилипать при прокрутке всей страницы. `h1` подраздела остаётся для читалок
 * экрана, но не виден: подраздел подсвечен во вкладках (в строке), раздел — в меню. Без подразделов (или один) — обычный
 * заголовок; вне Shell (тесты страниц) — мелко «Раздел», крупно подраздел.
 */
export function SectionTitle({ page, title, subTitle, hint }: { page: Page; title: string; subTitle?: string | null; hint?: ReactNode }) {
  const nav = useContext(NavContext)
  // Разделы, где уже были, остаются на странице скрытыми (App): вкладки — только у видимого
  const visible = useSectionActive()
  const phone = useMedia('(max-width: 760px)')
  // «Настройки», «Клиника», «Платформа» из «Ещё» на телефоне: пункты — списком (layout/ItemsList), шапка «‹ Пункт» — от Shell,
  // полосы вкладок подразделов нет (2026-12-10, владелец: серые таблетки «трудно заметить»)
  const listed = useItemTabsHidden(page)
  if (!subTitle) return <div className="with-hint"><h1>{title}</h1>{hint && <TitleHint>{hint}</TitleHint>}</div>
  if (nav && nav.subs(page).length > 1) {
    return (
      <>
        <h1 className="sr-only sect-h1">{subTitle}</h1>
        {/* Все вкладки на виду — и на телефоне (с 2026-11-30); строка «‹ Пункт» — только экраны «внутрь» UI v2 на компьютере */}
        {/* Телефон — снова строка «Пациенты · Все ▾» (владелец 2026-11-30: «это же было в дропдауне»): нажатие открывает
            список подразделов на весь экран в постоянном порядке (NavSheet); компьютер — все вкладки строками */}
        {/* Раздел из «Ещё» на телефоне (2026-12-09, мини-приложение): «‹ Название» — шапка от Shell, подразделы — все вкладками */}
        {visible && nav.tabsSlot && !listed && createPortal(((drillPage(page) && !phone) || phone) && !(phone && nav.mini)
          ? <SubTitleBar nav={nav} page={page} title={title} subTitle={subTitle} hint={hint} />
          : <SubTabs nav={nav} page={page} title={title} hint={hint} />, nav.tabsSlot)}
      </>
    )
  }
  return (
    <div className="with-hint sect-title">
      <div className="sect-titles"><span className="sect-crumb">{title}</span><h1>{subTitle}</h1></div>
      {hint}
    </div>
  )
}

/**
 * UI v2 (черновик, docs/ui-v2.md): пункты «Настроек» и «Клиники» — экраны «внутрь» и на телефоне, и на компьютере:
 * круглая «‹» (открывает список пунктов — лист NavSheet) и название по центру вместо вкладок.
 */
function drillPage(page: Page): boolean {
  return isUiV2() && (page === 'settings' || page === 'clinic')
}

/**
 * Место «?» подраздела в строке над страницей: строка отдаёт его Shell (nav.helpSlot), подраздел кладёт туда свой
 * «?» (SubHelp, layout/PageHead.tsx). Возвращает ref для места и есть ли там уже «?» подраздела.
 */
function useHelpSlot(nav: NavApi): [(el: HTMLSpanElement | null) => void, boolean] {
  const [slotEl, setSlotEl] = useState<HTMLSpanElement | null>(null)
  const { setHelpSlot: giveSlot } = nav
  const setHelpSlot = useCallback((el: HTMLSpanElement | null) => {
    setSlotEl(el)
    giveSlot(el)
  }, [giveSlot])
  const [subHelp, setSubHelp] = useState(false)
  useLayoutEffect(() => {
    if (!slotEl) return
    const check = () => setSubHelp(slotEl.childElementCount > 0)
    check()
    const observer = new MutationObserver(check)
    observer.observe(slotEl, { childList: true })
    return () => observer.disconnect()
  }, [slotEl])
  return [setHelpSlot, subHelp]
}

/**
 * Телефон (с 2026-11-20): над страницей — не полоса вкладок, а одна строка-заголовок «▣ Склад · Материалы ▾».
 * Владелец: вкладки обрезались посреди слова («Материалы · Расходы на склад · Зак…»), непонятно, что там, и
 * открывают их редко. Строка всегда целиком говорит, где ты, и открывает тот же лист подразделов, что и нажатие
 * на раздел в нижнем меню (layout/NavSheet.tsx). Число нового в других подразделах — бейджем у ▾ (сумма, красным —
 * если ждёт действия). Справа — «?» подраздела или раздела, как было у вкладок. Прилипает к верху при прокрутке.
 * Первый раз — пузырь-подсказка «Здесь — подразделы…» (флаг `crm.subSwitchHint`).
 */
function SubTitleBar({ nav, page, title, subTitle, hint }: { nav: NavApi; page: Page; title: string; subTitle: string; hint?: ReactNode }) {
  const subs = nav.subs(page)
  const active = nav.active(page)
  const [setHelpSlot, subHelp] = useHelpSlot(nav)
  // Подсказка про «нижнее меню» — только телефону (в UI v2 эта строка бывает и на компьютере, у «Настроек»)
  const [tip, setTip] = useState(() => !hintSeen() && !(drillPage(page) && !matches('(max-width: 760px)')))
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const closeTip = () => {
    if (!tip) return
    markHintSeen()
    setTip(false)
  }
  // Новое в других подразделах (в открытом его и так видно на странице)
  const others = subs.filter((s) => s.key !== active)
  const sum = sumOf(nav.counts, page, others, nav.loud)
  const open = nav.sheet === page
  // UI v2 (черновик): пункт «Настроек» и «Клиники» — экран «внутрь»: круглая «‹» слева (открывает тот же список
  // пунктов) и название по центру; разделы-списки — крупный заголовок и подраздел «таблеткой» (только CSS)
  // Телефон — та же тонкая строка «Настройки · Мой профиль ▾», что у остальных разделов (владелец, 2026-11-26: «сверху
  // „Мой профиль“ простым текстом — поменяй»); экран «внутрь» с круглой «‹» — только компьютер
  const phone = useMedia('(max-width: 760px)')
  const drill = drillPage(page) && !phone
  return (
    <nav className={['sub-tabs sub-bar', drill && 'v2-drill', tip && 'with-tip'].filter(Boolean).join(' ')} data-tour="sub-tabs" aria-label={`Подразделы: ${title}`} data-stuck={stuck || undefined}>
      <button type="button" className="sub-bar-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={`${title} · ${subTitle}: выбрать подраздел${sum.total ? ` (новое в других: ${sum.total})` : ''}`}
        onClick={() => { closeTip(); nav.openSheet(page) }}>
        {drill ? <span className="v2-back-glyph" aria-hidden="true">‹</span> : <>
          <span className="sub-bar-ico" style={{ color: `var(--ico-${page})` }}><Icon name={page} /></span>
          <span className="sub-bar-sect">{title}</span>
          <span className="sub-bar-dot" aria-hidden="true">·</span>
          {/* Обёртка — для UI v2: подраздел «таблеткой» под крупным заголовком; в прежнем оформлении её как бы нет (display: contents) */}
          <span className="sub-bar-pick">
            <strong className="sub-bar-sub">{subTitle}</strong>
            <svg className="sub-bar-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            {/* Новое в ДРУГИХ подразделах — «+N» за ▾, а не числом у названия: «Лаборатория 1» читалось как
                «в открытом подразделе одна новая» (аудит 2026-12-03) */}
            {sum.total > 0 && (
              <span className={`nav-count sub-bar-more${sum.loud ? '' : ' quiet'}`} title={`Новое в других подразделах: ${sum.total}`} aria-hidden="true">
                +{sum.total > 99 ? '99' : sum.total}
              </span>
            )}
          </span>
        </>}
      </button>
      {drill && <p className="v2-drill-title" aria-hidden="true">{subTitle}</p>}
      <span className="sub-tabs-helps">
        {hint && !subHelp && <span className="sub-tabs-help">{hint}</span>}
        <span ref={setHelpSlot} className="sub-tabs-help sub-help" />
      </span>
      {/* Лупа — поиск по приложению (только телефон: на компьютере поиск в меню) */}
      {phone && <PhoneSearchButton className="sub-bar-search" />}
      {tip && (
        <div className="sect-tip" role="note" onClick={closeTip}>
          <span>Здесь — подразделы «{title}»: {tipNames(nav, page, others)} Нажмите сюда или на «{title}» в нижнем меню.</span>
          <button type="button" className="sect-tip-close" aria-label="Закрыть подсказку" onClick={(e) => { e.stopPropagation(); closeTip() }}>✕</button>
        </div>
      )}
    </nav>
  )
}

/** Открытый подраздел раздела в прошлый раз: Платформа и Клиника рисуют шапку заново в каждом подразделе */
const lastActive = new Map<Page, string | null>()

/**
 * Подразделы — все сразу, вкладками по порядку (с 2026-11-30, владелец: «показывать все вкладки открыто, на всю ширину;
 * не влезли — второй строкой», и на телефоне, и на компьютере). Без прокрутки вбок и без списка «⌄»: всё на виду. Порядок
 * не меняется никогда — открытый подраздел просто подсвечен на своём месте (заливка `primary-soft`, текст `primary-ink`,
 * полоска снизу). Новое — числом у вкладки. «?» — в конце: раздела или подраздела (`SubHelp`), не оба.
 * Компьютер — прилипает к верху при прокрутке; телефон — нет (в 2–3 строки она съела бы пол-экрана).
 *
 * Ссылки с `aria-current`, а не `role=tab`: каждая — свой адрес (#/раздел/подраздел), «назад»
 * браузера возвращает в прежний подраздел.
 *
 * Раздел из «Ещё» на телефоне (`nav.mini`, с 2026-12-10, владелец: «сверху вкладки сделай нормальнее, а то чуть каша»):
 * вкладки — одной строкой, а не 2–3 рваными строками. Открытая — только полоской снизу (без заливки: «таблетки» — у
 * переключателей внутри страницы). Без прокрутки вбок (2026-12-10, владелец: «давай не прокручивать направо, а кнопку
 * вниз поставим»): в строке — вкладки, что влезли целиком, открытая — всегда; остальные — под «▾» в конце строки, она
 * раскрывает все вкладки прямо под строкой (fitRow.tsx). «?» — в шапке «‹ Название» рядом с лупой (`nav.miniHelpSlot`).
 */
function SubTabs({ nav, page, title, hint }: { nav: NavApi; page: Page; title: string; hint?: ReactNode }) {
  const subs = nav.subs(page)
  const active = nav.active(page)
  const bar = useRef<HTMLElement>(null)
  const [stuck, setStuck] = useState(false)
  const mini = Boolean(nav.mini)
  // Место «?» подраздела: отдаём его Shell (nav.helpSlot) и следим, положил ли туда подраздел свой «?»
  const [setHelpSlot, subHelp] = useHelpSlot(nav)

  // Переключили подраздел, пролистав страницу вниз (панель прилипла) — новый подраздел с начала
  useLayoutEffect(() => {
    const was = lastActive.get(page)
    if (was !== undefined && was !== active && window.scrollY > 0) window.scrollTo(0, 0)
    lastActive.set(page, active)
  }, [page, active])

  // Высота панели (одна строка или две) — шапкам страницы и таблиц, которые прилипают под ней (--tabs-h, crm.css)
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    const root = document.documentElement
    // Считаем только то, что остаётся у верха при прокрутке. В новом виде над вкладками крупный заголовок раздела
    // (72px), он уезжает (sticky top: −72px): без вычета шапка страницы прилипала на 72px ниже вкладок, и строки
    // списка просвечивали над поиском (владелец 2026-12-01: «поиск опускается при прокрутке»). Панель не прилипает
    // (static, телефон) — отступа нет
    const put = () => {
      const slot = el.closest('.sub-tabs-slot')
      const style = slot ? getComputedStyle(slot) : null
      const sticky = !style || style.position === 'sticky'
      const shift = style ? Math.min(0, parseFloat(style.top) || 0) : 0
      const height = (el.offsetHeight || 46) + shift
      root.style.setProperty('--tabs-h', `${sticky ? Math.max(0, height) : 0}px`)
    }
    put()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(put) : null
    observer?.observe(el)
    window.addEventListener('resize', put)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', put)
      root.style.removeProperty('--tabs-h')
    }
  }, [])

  // Одна строка (раздел из «Ещё»): что не влезло — под «▾» (fitRow.tsx)
  const activeIndex = subs.findIndex((s) => s.key === active)
  const fit = useFitRow(bar, mini, subs.length, activeIndex, `${subs.map((s) => s.key).join()}|${JSON.stringify(nav.counts)}`)
  const hiddenSubs = fit.hidden.map((i) => subs[i]!)
  const hiddenSum = sumOf(nav.counts, page, hiddenSubs, nav.loud)
  // Страницу прокрутили — панель прилипла к верху: лёгкая тень под ней
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // «?» в конце строки: раздела — или подраздела (SubHelp кладёт его в sub-help порталом). Оба сразу
  // не показываем — два одинаковых кружка подряд не различить: остаётся «?» подраздела, он про то, что
  // на экране; общее про раздел — в «Помощь → Руководство». Раздел из «Ещё» — в шапку рядом с лупой
  const helps = (
    <span className="sub-tabs-helps">
      {hint && !subHelp && <span className="sub-tabs-help">{hint}</span>}
      <span ref={setHelpSlot} className="sub-tabs-help sub-help" />
    </span>
  )
  return (
    <nav ref={bar} className={mini ? 'sub-tabs sub-tabs-wrap sub-tabs-mini' : 'sub-tabs sub-tabs-wrap'} data-tour="sub-tabs" data-title={title} aria-label={`Подразделы: ${title}`}
      data-stuck={stuck || undefined} data-open={(mini && fit.open) || undefined}>
      <div id={`sub-tabs-${page}`} className="sub-tabs-list">
        {subs.map((s, i) => {
          if (!fit.visible(i)) return null
          const on = s.key === active
          const n = countOf(nav.counts, page, s.key)
          const loud = isLoud(nav.loud, page, s.key)
          return (
            <a key={s.key} className={on ? 'sub-tab active' : 'sub-tab'} href={subHref(page, s.key)} aria-current={on ? 'page' : undefined}
              aria-label={n ? countLabel(page, s.key, s.title, n) : nav.mini && s.short && !fit.open ? s.title : undefined} data-count={n > 0 ? (loud ? 'loud' : 'quiet') : undefined}
              onClick={(e) => {
                e.preventDefault()
                if (fit.open) {
                  // Выбрали в раскрытом списке — свернуть, потом перейти (шаг «назад» списка снимается первым, lib/back.ts)
                  fit.setOpen(false)
                  if (!on) whenHistorySettled(() => nav.go(page, s.key))
                } else if (!on) nav.go(page, s.key)
              }}>
              {/* Раскрытый список — полные названия: места хватает */}
              {nav.mini && s.short && !fit.open ? s.short : s.title}
              <NavCount n={n} loud={loud} />
            </a>
          )
        })}
      </div>
      {mini && fit.fold && <FitMore open={fit.open} onToggle={() => fit.setOpen(!fit.open)} badge={hiddenSum.total} loud={hiddenSum.loud} controls={`sub-tabs-${page}`} />}
      {mini && (
        <FitMeasure refEl={fit.measure} className="sub-tabs-measure">
          {subs.map((s) => (
            <span key={s.key} className={s.key === active ? 'sub-tab active' : 'sub-tab'}>
              {s.short ?? s.title}<NavCount n={countOf(nav.counts, page, s.key)} loud={isLoud(nav.loud, page, s.key)} />
            </span>
          ))}
        </FitMeasure>
      )}
      {mini && nav.miniHelpSlot ? createPortal(helps, nav.miniHelpSlot) : helps}
    </nav>
  )
}

/**
 * Подразделы для подсказки: сперва те, где бывает новое (лист ожидания, вопросы). До четырёх — все по названию
 * (раньше два и «…»: «Лаборатория» в «Складе» пряталась за многоточием), больше — четыре и «и ещё N».
 */
function tipNames(nav: NavApi, page: Page, others: Sub[]): string {
  const counted = (s: Sub) => (`${page}/${s.key}` in nav.counts ? 0 : 1)
  const sorted = others.length > TIP_NAMES ? [...others].sort((a, b) => counted(a) - counted(b)) : others
  const names = sorted.slice(0, TIP_NAMES).map((s) => `«${s.title}»`)
  return `${names.join(', ')}${others.length > TIP_NAMES ? ` и ещё ${others.length - TIP_NAMES}.` : '.'}`
}

const TIP_NAMES = 4
