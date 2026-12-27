import type { ReactNode } from 'react'

import { SearchIcon } from '../search/SearchIcon'
import { NavCount } from './NavCount'

/** Значок сетки «Ещё»: раздел (Склад, Клиника…) или «Помощь». */
export type MoreTile = {
  /** Раздел (data-section — по нему оттенок значка, как у меню) */
  key: string
  title: string
  icon: ReactNode
  /** Красное число: что ждёт действия в разделе (сумма заметных чисел его подразделов) */
  count: number
  /** Подпись числа для читалок экрана */
  countLabel?: string
  /** Открытый сейчас раздел (вернулись в «Ещё» из него) — подсвечен */
  active?: boolean
  onOpen: () => void
}

/**
 * «Ещё» — сетка значков остальных разделов (с 2026-12-09, владелец: «как в приложении О!»): сверху свой аватар (страница «Я») и
 * поиск, ниже — значки по четыре в ряд: название коротко, красное число — где что-то ждёт. Нажатие на раздел открывает его
 * на весь экран со своей шапкой «‹ Название» и своими вкладками (Shell, layout/section.tsx); «‹», свайп от края и «назад»
 * возвращают сюда. Так же — аватар (#/me) и «Помощь» (#/help): страницы-списки со своей «‹»
 * (2026-12-10; были листами поверх сетки). Это страница (#/more), а не лист: «назад» из раздела ведёт в сетку, как в мини-приложении.
 *
 * С 2026-12-10 (владелец: «как главная банковского приложения»): под аватаром — «Моя клиника сегодня», поиск и плитки.
 * С 2026-12-12 над ними — карусель «Новости и советы» (more/NewsCarousel.tsx): новости Tish, советы и «как сделать» одной
 * лентой слайдов вместо кружков-историй, «Совета дня» и «Новостей Tish» под плитками.
 * С 2026-12-14 (владелец: «вкладки нужны видны сразу… не опускай их прям низко»): плитки — сразу под «…сегодня», на
 * телефоне 390×844 первый ряд виден без прокрутки; «Сайт клиники» и «Мой профиль врача» — строками под плитками.
 * С 2026-12-14 (владелец: «поиск подними») поиск — сразу под аватаром, над каруселью; первый ряд плиток всё ещё на экране.
 * С 2026-12-27 (владелец: «зачем дублировать?») плиток «Сообщество» и «Уведомления» нет: они и так на виду — вкладка внизу и 🔔 вверху.
 */
export function MoreGrid({ who, onSearch, tiles, promo, today, links }: {
  /** Кнопка «свой аватар → страница «Я»» */
  who: ReactNode
  onSearch: () => void
  tiles: MoreTile[]
  /** Карусель «Новости и советы» под аватаром (more/NewsCarousel.tsx) */
  promo?: ReactNode
  /** «Моя клиника сегодня» (и «Мои цифры» строкой) — сразу над плитками */
  today?: ReactNode
  /** «Сайт клиники» и «Мой профиль врача» строками — под плитками (more/MoreExtras.tsx) */
  links?: ReactNode
}) {
  return (
    <section className="more-grid-page" aria-label="Ещё разделы">
      <h1 className="sr-only">Ещё</h1>
      {who}
      <button type="button" className="more-search" data-section="search" onClick={onSearch}>
        <SearchIcon /> <span>Поиск по Tish</span>
      </button>
      {promo}
      {today}
      <ul className={tiles.length === 5 || tiles.length === 6 ? 'more-grid by-3' : 'more-grid'}>
        {tiles.map((t) => (
          <li key={t.key}>
            <button type="button" className={t.active ? 'more-tile active' : 'more-tile'} data-section={t.key}
              aria-label={t.count > 0 && t.countLabel ? `${t.title} · ${t.countLabel}` : t.title} onClick={t.onOpen}>
              <span className="more-tile-ico">
                {t.icon}
                <NavCount badge n={t.count} loud />
              </span>
              <span className="more-tile-title">{t.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {links}
    </section>
  )
}

/**
 * Шапка раздела, открытого из «Ещё» (телефон): «‹ Клиника» — назад в сетку, справа лупа. Подразделы — вкладками под ней
 * (layout/section.tsx, SubTabs), как на компьютере: все на виду, без выпадающего списка.
 */
export function MiniHead({ title, backLabel, onBack, children }: {
  title: string
  /** Подпись «‹» для читалок экрана; нет — «назад в «Ещё»» (страница раздела телефона — «назад к разделу») */
  backLabel?: string
  onBack: () => void
  children?: ReactNode
}) {
  return (
    <div className="mini-head">
      <button type="button" className="mini-back" aria-label={backLabel ?? `${title} — назад в «Ещё»`} onClick={onBack}>
        <span className="mini-back-glyph" aria-hidden="true">‹</span>
        <span className="mini-back-title">{title}</span>
      </button>
      {children}
    </div>
  )
}
