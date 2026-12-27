import { useEffect, useState } from 'react'

import { LangSwitch } from '../LangSwitch'
import type { LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { LabIcon } from './LabIcon'
import type { Session } from './useLabSession'

/** Название лаборатории — не длиннее (как на сервере, LabLogins.NAME_MAX). */
const NAME_MAX = 80
const logo = `${import.meta.env.BASE_URL}tishka-icon.svg`
const PERKS = [['week', 'perkOrders'], ['money', 'perkMoney'], ['team', 'perkTeam'], ['whatsapp', 'perkWrite']] as const

/** Ссылка «Регистрация лаборатории» с других страниц (/l?new=1): форма открыта сразу. */
const cameToRegister = () => new URLSearchParams(window.location.search).has('new')

/**
 * Вход и регистрация (V560, владелец 2026-12-25: «как клиники, техники будут регистрироваться и открывать свой кабинет»).
 * Регистрация — тот же вход, только сначала спрашиваем название: оно станет названием лаборатории, когда номер подтверждён.
 * Главная кнопка — «Войти»: на /l без «?new» приходят те, кого позвали или кто уже регистрировался.
 */
export function LabLogin({ lang, onLang, view, busy, onLogin, onCancel }: {
  lang: LinkLang; onLang: (lang: LinkLang) => void; view: Exclude<Session, { kind: 'ok' }>; busy: boolean; onLogin: (labName?: string) => void; onCancel: () => void
}) {
  const tr = appText(lang)
  const [signup, setSignup] = useState(cameToRegister)
  const [labName, setLabName] = useState('')
  useEffect(() => { document.title = `${tr('title')} — Tish` }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const note = view.kind === 'login' && view.note ? <p className="error" role="alert">{view.text ?? tr(view.note)}</p> : null
  return (
    <div className="lab-app lab-entry">
      <section className="lab-entry-side">
        <a className="lab-entry-brand" href="/"><img src={logo} alt="" width="44" height="44" />{tr('app')}</a>
        <h1>{tr('title')}</h1>
        <p>{tr('lead')}</p>
        <ul>{PERKS.map(([icon, key]) => <li key={key}><span><LabIcon name={icon} size={22} /></span><div><strong>{tr(key)}</strong><small>{tr(`${key}Hint`)}</small></div></li>)}</ul>
      </section>
      <main className="lab-entry-main">
        <LangSwitch lang={lang} onChange={(l) => onLang(l as LinkLang)} />
        {view.kind === 'loading' && <p className="hint">{tr('loading')}</p>}
        {view.kind === 'login' && !signup && (
          <div className="lab-entry-card">
            <h2>{tr('enter')}</h2>
            {note}
            <button type="button" className="btn primary" disabled={busy} onClick={() => onLogin()}><LabIcon name="phone" size={18} />{tr('login')}</button>
            <p className="hint small">{tr('how')}</p>
            <hr />
            <h2>{tr('first')}</h2>
            <button type="button" className="btn" disabled={busy} onClick={() => setSignup(true)}><LabIcon name="lab" size={18} />{tr('register')}</button>
            <p className="hint small">{tr('already')}</p>
          </div>
        )}
        {view.kind === 'login' && signup && (
          <form className="lab-entry-card" onSubmit={(e) => { e.preventDefault(); if (labName.trim()) onLogin(labName.trim()) }}>
            <h2>{tr('register')}</h2>
            <p className="lab-entry-free"><LabIcon name="check" size={18} />{tr('free1')}</p>
            <label className="field"><span>{tr('labName')}</span>
              <input value={labName} maxLength={NAME_MAX} autoComplete="organization" enterKeyHint="go" required onChange={(e) => setLabName(e.target.value)} />
            </label>
            <p className="hint small">{tr('labNameWhy')}</p>
            {note}
            <button type="submit" className="btn primary" disabled={busy || !labName.trim()}>{tr('registerGo')}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => setSignup(false)}>{tr('back')}</button>
            <p className="hint small">{tr('how')}</p>
          </form>
        )}
        {view.kind === 'waiting' && (
          <div className="lab-entry-card" role="status">
            <h2>{tr('waiting')}</h2>
            <p>{tr('waitingHint')}</p>
            <a className="btn primary" href={view.link} target="_blank" rel="noopener noreferrer"><LabIcon name="chat" size={18} />{tr('openTelegram')}</a>
            <button type="button" className="btn" disabled={busy} onClick={onCancel}>{tr('cancel')}</button>
          </div>
        )}
        <p className="hint small">{tr('privacy')}</p>
      </main>
    </div>
  )
}
