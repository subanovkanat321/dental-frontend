import './labApp.css'
import type { ReactNode } from 'react'

import { ConfirmHost } from '../../layout/Confirm'
import { LangSwitch } from '../LangSwitch'
import type { LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import type { Stage } from './labData'
import { LabIcon } from './LabIcon'
import { ownText } from './labOwnTexts'
import { StageBadge } from './LabStage'
import { LabCard, LabEmpty } from './LabUi'
import { LOGO } from '../../lib/logo'

export type LinkState = 'loading' | 'ok' | 'gone' | 'offline'

/**
 * Страница по ссылке из WhatsApp — без входа и без меню, но того же вида, что кабинет: клиника и техник видят одно и то же
 * приложение. Пока данных нет — почему: ссылка устарела или пропал интернет (тогда — «Повторить»).
 */
export function LabLink({ lang, onLang, state, gone, home = 'site', onRetry, children }: { lang: LinkLang; onLang: (lang: LinkLang) => void; state: LinkState
  /** Ссылка устарела: у кого просить новую — у клиники или у лаборатории */
  gone: string
  /** Куда идти, если ссылка устарела: лаборатории — в свой кабинет (наряды там же), клинике — на сайт Tish */
  home?: 'cabinet' | 'site'; onRetry: () => void; children?: ReactNode }) {
  const tr = appText(lang)
  return (
    <div className="lab-app lab-link">
      <header className="lab-link-bar">
        <span className="lab-link-brand"><img src={LOGO} alt="" width="34" height="34" />Tish</span>
        <LangSwitch lang={lang} onChange={(l) => onLang(l as LinkLang)} />
      </header>
      <main className="lab-link-main">
        {state === 'loading' && <p className="hint">{tr('loading')}</p>}
        {state === 'gone' && <div role="alert"><LabEmpty icon="link" title={tr('linkGone')} hint={gone}>{home === 'cabinet' ? <a className="btn primary" href="/l">{tr('promoGo')}</a> : <a className="btn" href="/">{tr('toSite')}</a>}</LabEmpty></div>}
        {state === 'offline' && <div role="alert"><LabEmpty icon="refresh" title={tr('noNet')} hint={tr('noNetHint')}><button type="button" className="btn primary" onClick={onRetry}>{tr('retry')}</button></LabEmpty></div>}
        {state === 'ok' && children}
      </main>
      <ConfirmHost />
    </div>
  )
}

/** Лаборатории, которая открыла наряд по ссылке: все клиники сразу — в кабинете. */
export function LabCabinetPromo({ lang }: { lang: LinkLang }) {
  const tr = appText(lang)
  return <LabCard title={tr('promoTitle')} className="lab-promo"><p>{tr('promo')}</p><a className="btn" href="/l"><LabIcon name="orders" size={18} />{tr('promoGo')}</a></LabCard>
}

/** Работа строкой: что, в каком состоянии, срок и деньги. href — есть что открыть: у лаборатории это наряд, клинике хватает строки. */
export function LinkRow({ lang, number, work, rework, stage, href, onOpen, below, children }: { lang: LinkLang; number: number; work: ReactNode; rework?: boolean; stage: Stage; href?: string; onOpen?: () => void; below?: ReactNode; children: ReactNode }) {
  const inside = (
    <>
      <span className="li-n num">№ {number}</span>
      <span className="li-clinic">{work}{rework && <em className="lab-rework">{ownText(lang)('reworked')}</em>}</span>
      <span className="li-meta">{children}</span>
      <StageBadge lang={lang} stage={stage} />
    </>
  )
  return <li className="lab-item is-closed">{href ? <a className="lab-item-link" href={href} onClick={onOpen}>{inside}</a> : <div className="lab-item-link">{inside}</div>}{below}</li>
}
