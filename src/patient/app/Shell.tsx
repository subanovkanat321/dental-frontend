import type { MouseEvent, ReactNode } from 'react'

import { LineIcon } from '../../layout/LineIcon'
import { LOGO } from '../../lib/logo'
import { BackButton } from '../../lib/MainButton'
import { OutLinkHint } from '../../lib/OutLinkHint'
import { useMedia } from '../../lib/useMedia'
import { leave } from './leave'
import type { Ctx, Screen } from './model'
import { hashOf, parentOf, sectionOf, SECTIONS, WIDE, type Section, type SectionInfo } from './nav'
import { LangSwitch } from './Switches'
import { PaAvatar } from './ui'

/** Сколько ждёт внимания в разделе: приёмы впереди, план без ответа, долг. bad — красным. */
export type Badges = Partial<Record<Section, { n: number; bad?: boolean }>>

/** Ссылка раздела: обычное нажатие — внутри приложения, с Ctrl или колёсиком — как любая ссылка, новой вкладкой. */
export function NavLink({ ctx, to, className, current, label, children }: { ctx: Ctx; to: Screen; className: string; current?: boolean; label?: string; children: ReactNode }) {
  const open = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    ctx.go(to)
  }
  return <a className={className} href={hashOf(to)} aria-current={current ? 'page' : undefined} aria-label={label} onClick={open}>{children}</a>
}

function Badge({ badge }: { badge?: { n: number; bad?: boolean } }) {
  if (!badge?.n) return null
  return <span className={`pa-badge${badge.bad ? ' is-bad' : ''}`}>{badge.n > 99 ? '99+' : badge.n}</span>
}

function clinicOf(ctx: Ctx): string {
  return ctx.me.clinic?.brandName || ctx.me.clinic?.name || 'Tish'
}

/** Меню слева на компьютере: клиника, «Записаться» и все разделы сразу — ничего не спрятано в «Ещё». */
function Side({ ctx, badges }: { ctx: Ctx; badges: Badges }) {
  const { me, t, lang } = ctx
  const here = sectionOf(ctx.screen)
  return (
    <aside className="pa-side">
      <NavLink ctx={ctx} to={{ name: 'home' }} className="pa-brand">
        <img src={LOGO} alt="" width={40} height={40} />
        <span><strong>{clinicOf(ctx)}</strong><small>{t('paMyCabinet')}</small></span>
      </NavLink>
      <button type="button" className="btn primary pa-side-book" onClick={() => ctx.go({ name: 'book' })}><LineIcon name="plus" size={18} />{t('paBook')}</button>
      <nav aria-label={t('paMenu')}>
        {SECTIONS.map((s) => (
          <NavLink key={s.key} ctx={ctx} to={s.screen} current={here === s.key} className={`pa-nav tone-${s.key}`}>
            <span className="pa-nav-ico" aria-hidden="true"><LineIcon name={s.icon} size={18} /></span>
            <span className="pa-nav-name">{t(s.label)}</span>
            <Badge badge={badges[s.key]} />
          </NavLink>
        ))}
      </nav>
      <div className="pa-side-foot">
        <LangSwitch lang={lang} onChange={ctx.onLang} />
        {me.patientLogin && <button type="button" className="pa-out" onClick={() => leave(t)}><LineIcon name="out" size={18} />{t('logout')}</button>}
      </div>
    </aside>
  )
}

/** Шапка телефона: клиника, язык и профиль. */
function Top({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  return (
    <header className="pa-top">
      <NavLink ctx={ctx} to={{ name: 'home' }} className="pa-brand">
        <img src={LOGO} alt="" width={32} height={32} />
        <strong>{clinicOf(ctx)}</strong>
      </NavLink>
      <LangSwitch short lang={lang} onChange={ctx.onLang} />
      <NavLink ctx={ctx} to={{ name: 'profile' }} className="pa-top-me" label={t('paProfile')} current={sectionOf(ctx.screen) === 'profile'}><PaAvatar name={me.fullName} size="sm" /></NavLink>
    </header>
  )
}

const TABS: Section[] = ['home', 'visits', 'family']

/** «Таблетка» внизу на телефоне: Главная, Приёмы, «＋», Семья, Ещё. Остальные разделы — плитками в «Ещё». */
function Tabs({ ctx, badges }: { ctx: Ctx; badges: Badges }) {
  const { t } = ctx
  const here = sectionOf(ctx.screen)
  const more = ctx.screen.name === 'more' || (here != null && here !== 'profile' && !TABS.includes(here))
  const waiting = SECTIONS.some((s) => !TABS.includes(s.key) && badges[s.key]?.n)
  const tab = (s: SectionInfo) => (
    <NavLink key={s.key} ctx={ctx} to={s.screen} className="pa-tab" current={here === s.key}>
      <LineIcon name={s.icon} size={24} /><span>{t(s.tab ?? s.label)}</span>
    </NavLink>
  )
  const [home, visits, family] = TABS.map((key) => SECTIONS.find((s) => s.key === key)!)
  return (
    <nav className="pa-tabs" aria-label={t('paMenu')}>
      {tab(home!)}{tab(visits!)}
      <NavLink ctx={ctx} to={{ name: 'book' }} className="pa-tab-add" label={t('paBook')} current={ctx.screen.name === 'book'}><LineIcon name="plus" size={26} /></NavLink>
      {tab(family!)}
      <NavLink ctx={ctx} to={{ name: 'more' }} className="pa-tab" current={more}>
        <LineIcon name="more" size={24} /><span>{t('paMore')}</span>{waiting && <i className="pa-dot" />}
      </NavLink>
    </nav>
  )
}

/** Плитки «Ещё» на телефоне: разделы, до которых нет кнопки на самом экране. Профиль — кружок в шапке, здесь его не повторяем. */
export function SectionTiles({ ctx, badges }: { ctx: Ctx; badges: Badges }) {
  const { t } = ctx
  const list = SECTIONS.filter((s) => !TABS.includes(s.key) && s.key !== 'profile')
  return (
    <nav className="pa-tiles" aria-label={t('paMenu')}>
      {list.map((s) => (
        <NavLink key={s.key} ctx={ctx} to={s.screen} className={`pa-tile tone-${s.key}`}>
          <span className="pa-ico is-lg" aria-hidden="true"><LineIcon name={s.icon} size={24} /></span>
          <span className="pa-tile-text"><strong>{t(s.label)}</strong><small>{t(s.hint)}</small></span>
          <Badge badge={badges[s.key]} />
        </NavLink>
      ))}
    </nav>
  )
}

/**
 * Оболочка приложения пациента — одна для Telegram, сайта (/my, /me) и приложения на телефоне: на компьютере меню слева и
 * содержимое во всю ширину, на телефоне шапка и «таблетка» внизу. data-own-icons — кнопки со своими линейными значками:
 * эмодзи по подписи (lib/buttonIcons) сюда не ставятся.
 */
export function Shell({ ctx, badges, children }: { ctx: Ctx; badges: Badges; children: ReactNode }) {
  const wide = useMedia(WIDE)
  const parent = parentOf(ctx.screen)
  const back = ctx.back ?? (parent && (() => ctx.go(parent)))
  return (
    <div className={`pa${wide ? ' is-wide' : ''}`} data-own-icons>
      {/* Стрелка Telegram и свайп от края. До содержимого: окна и шаги внутри экрана закрываются раньше самого экрана (lib/back) */}
      <BackButton onBack={back} />
      {wide ? <Side ctx={ctx} badges={badges} /> : <Top ctx={ctx} />}
      <main className="pa-main patient">
        {parent && back && <button type="button" className="pa-back" onClick={back}><LineIcon name="back" size={18} />{ctx.t('paBack')}</button>}
        {children}
      </main>
      {!wide && <Tabs ctx={ctx} badges={badges} />}
      <OutLinkHint />
    </div>
  )
}
