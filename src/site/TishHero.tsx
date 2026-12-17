import type { CSSProperties, ReactNode } from 'react'

import './tishHero.css'

/**
 * Первый экран страниц Tish в стиле /about и главной (2026-12-17, очередь п.6а): мягкий серо-лиловый фон с пятнами
 * бирюзы и индиго, тонкая сетка, большой белый зуб (public/about/hero-tooth.svg) «дышит» на фоне, плашка с живой точкой,
 * крупный заголовок — выделенные слова переливом (`<span className="tl-grad">`). Справа — картинка (visual), над ней
 * всплывают плашки (chips) того, что Tish делает сам.
 *
 * Общий для /crm, /join, каталога, цен, статей, «Узнать» и тура: один вид — один файл стилей (tishHero.css), страница
 * своих правил героя не пишет. Блок — div, не section: на страницах уже есть «регионы», на которые опираются тесты.
 *
 * @param size big — лендинг (/crm, /join); compact — страница, где главное ниже (цены, статьи, тур, каталог)
 * @param center заголовок по центру, зуб — за ним (как на /about); без него — текст слева, зуб справа
 */
export function TishHero({ titleId, pill, title, lead, children, visual, chips, size = 'big', center, className }: {
  titleId?: string; pill?: ReactNode; title: ReactNode; lead?: ReactNode; children?: ReactNode; visual?: ReactNode
  chips?: readonly string[]; size?: 'big' | 'compact'; center?: boolean; className?: string
}) {
  const cls = ['tl-hero', `tl-${size}`, center ? 'tl-center' : '', visual ? 'tl-split' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <div className={cls}>
      <div className="tl-hero-bg" aria-hidden="true"><i /><i /><i /></div>
      <div className="tl-hero-tooth" aria-hidden="true" />
      <div className="tl-hero-copy">
        {pill && <p className="tl-hero-pill"><span className="tl-live" aria-hidden="true" />{pill}</p>}
        <h1 id={titleId} className="tl-hero-title">{title}</h1>
        {lead && <p className="tl-hero-lead">{lead}</p>}
        {children}
      </div>
      {visual && (
        <div className="tl-hero-vis">
          {visual}
          {chips && chips.length > 0 && (
            <ul className="tl-hero-chips" aria-hidden="true">
              {chips.map((c, i) => <li key={c} style={{ '--i': i } as CSSProperties}>{c}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
