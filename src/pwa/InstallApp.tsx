import { useState } from 'react'

import { openLink, telegram } from '../lib/telegram'
import { telegramHears } from '../lib/telegramBridge'
import { appInstalled, install, isIos, usePwa } from './pwa'
import './pwa.css'

/** Значок «Поделиться» Safari — квадрат со стрелкой вверх, как на iPhone. */
export function ShareIcon() {
  return (
    <svg className="pwa-share" aria-label="«Поделиться»" role="img" viewBox="0 0 24 24" width="18" height="18">
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M12 3v12M8 7l4-4 4 4M7 10H5v11h14V10h-2" />
    </svg>
  )
}

/** Три точки «⋯» в круге — кнопка меню нового Safari (iOS 26) внизу справа. */
function MoreIcon() {
  return <span className="pwa-more" role="img" aria-label="«⋯»">⋯</span>
}

/**
 * iPhone, Safari. В iOS 26 значка «Поделиться» внизу нет — он в меню «⋯» справа от адреса;
 * в старых iOS — сразу внизу посередине. Рисуем нижнюю полосу Safari, чтобы было видно, куда жать.
 */
function IosSteps() {
  return (
    <>
      <div className="pwa-safari" aria-hidden="true">
        <span className="pwa-safari-btn">‹</span>
        <span className="pwa-safari-url">{window.location.host}</span>
        <span className="pwa-safari-btn hot">⋯<span className="pwa-safari-tap">нажмите</span></span>
      </div>
      <ol className="pwa-steps">
        <li>Нажмите <MoreIcon /> <strong>внизу справа</strong> экрана.</li>
        <li>Нажмите <ShareIcon /> <strong>Поделиться</strong>.<br />
          <span className="hint">Нет кнопки <MoreIcon />? Тогда сразу нажмите <ShareIcon /> внизу посередине.</span></li>
        <li>Пролистайте вниз и нажмите <strong>На экран «Домой»</strong> (не видно — <strong>Ещё</strong>).</li>
        <li>Нажмите <strong>Добавить</strong> — готово, значок Tish на экране.</li>
        <li className="hint">{ALREADY_ON_HOME}</li>
      </ol>
    </>
  )
}

/** Страница «Скачать Tish» (/app): установка как приложение — с неё браузер и предлагает установку. */
function appUrl(): string {
  return `${window.location.origin}/app`
}

/**
 * «Я → Установить приложение» (блок «Я» внизу меню; заголовок — в шапке пункта): CRM на экран телефона или компьютера, как программа —
 * своё окно без адресной строки, значок Tish. Как именно — зависит от того, где открыта.
 */
export function InstallApp() {
  return (
    <section className="settings-group" aria-label="Установить приложение">
      <div className="card-block pwa-install"><InstallBody /></div>
      <ShareAppLink />
    </section>
  )
}

/**
 * Ссылка «Скачать Tish» коллегам: один адрес — tish.kg/app, открыли на телефоне или компьютере → установили.
 * «Поделиться» (телефон) или «Скопировать» — отправить в WhatsApp/Telegram.
 */
function ShareAppLink() {
  const [done, setDone] = useState('')
  const url = appUrl()
  const share = () => {
    if (typeof navigator.share === 'function') {
      navigator.share({ title: 'Tish', text: 'Tish на телефон или компьютер — как приложение:', url }).then(() => setDone(''), () => {})
      return
    }
    navigator.clipboard?.writeText(url).then(() => setDone('Ссылка скопирована ✓'), () => setDone('Не получилось скопировать — выделите ссылку'))
  }
  return (
    <div className="card-block pwa-share">
      <p><strong>Ссылка для сотрудников</strong> — откроют на телефоне или компьютере и установят Tish в пару нажатий.</p>
      <p className="pwa-link"><input readOnly aria-label="Ссылка «Скачать Tish»" value={url} onFocus={(e) => e.currentTarget.select()} /></p>
      <div className="actions">
        <button type="button" className="btn" onClick={share}>{typeof navigator.share === 'function' ? 'Поделиться с коллегами' : 'Скопировать для коллег'}</button>
        <a className="btn" href={url} target="_blank" rel="noopener noreferrer">Открыть в новой вкладке</a>
      </div>
      {done && <p className="tone-ok" role="status">{done}</p>}
    </div>
  )
}

/**
 * iPhone показывает «Открыть» вместо «Добавить», когда Tish уже есть на экране «Домой» (например, добавили раньше из
 * Safari): второй значок того же приложения iOS не ставит, а предлагает открыть установленное (владелец, 2026-11-26).
 */
export const ALREADY_ON_HOME = 'Вместо «Добавить» кнопка «Открыть»? Значит, Tish уже стоит на экране «Домой» (может, добавили раньше из Safari) — найдите значок Tish. Поставить заново: удалите старый значок (подержите → «Удалить закладку») и добавьте снова.'

/** Что сделать для установки здесь и сейчас — кнопка, шаги для iPhone или подсказка из Telegram. */
export function InstallBody() {
  const { prompt, installed } = usePwa()
  const [copied, setCopied] = useState(false)
  const app = telegram()
  let body
  if (app) {
    const copy = () => {
      navigator.clipboard?.writeText(appUrl()).then(() => setCopied(true), () => setCopied(false))
    }
    const ios = isIos() || app.platform === 'ios'
    body = (
      <>
        <p>Из Telegram приложение не установить — только из браузера телефона ({ios ? 'Safari' : 'Chrome'}).</p>
        <ol className="pwa-steps">
          <li>Нажмите <strong>Скопировать ссылку</strong>.</li>
          <li>Откройте <strong>{ios ? 'Safari' : 'Chrome'}</strong>, нажмите на адресную строку и вставьте ссылку.</li>
          <li>Откроется страница «Скачать Tish» — там кнопка или подсказка, как установить.</li>
        </ol>
        <p className="pwa-link"><input readOnly aria-label="Ссылка для браузера" value={appUrl()} onFocus={(e) => e.currentTarget.select()} /></p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={copy}>{copied ? 'Ссылка скопирована ✓' : 'Скопировать ссылку'}</button>
          {app.openLink && !ios && (
            <button type="button" className="btn" onClick={() => { if (telegramHears()) app.openLink!(appUrl(), { try_browser: 'chrome' }); else openLink(appUrl()) }}>Открыть в браузере</button>
          )}
        </div>
      </>
    )
  } else if (installed || appInstalled()) {
    body = <p className="pwa-ok">Приложение установлено ✓</p>
  } else if (prompt) {
    body = (
      <>
        <p>Tish откроется отдельным окном со своим значком — как обычная программа, без вкладок браузера.</p>
        <div className="actions"><button type="button" className="btn primary" onClick={() => void install()}>Установить</button></div>
      </>
    )
  } else if (isIos() && /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)) {
    // Chrome, Firefox, Edge на iPhone: советуем Safari (владелец, 2026-11-26) — там шаги с картинками и меньше сюрпризов
    // («Открыть» вместо «Добавить» и т. п.); путь через этот браузер — запасным, свёрнутым
    const copySafari = () => {
      navigator.clipboard?.writeText(appUrl()).then(() => setCopied(true), () => setCopied(false))
    }
    body = (
      <>
        <p><strong>Установите через Safari</strong> — на iPhone так надёжнее всего.</p>
        <ol className="pwa-steps">
          <li>Скопируйте ссылку и откройте <strong>Safari</strong>.</li>
          <li>Вставьте ссылку в адресную строку и откройте — там будут шаги с картинками.</li>
        </ol>
        <p className="pwa-link"><input readOnly aria-label="Ссылка для Safari" value={appUrl()} onFocus={(e) => e.currentTarget.select()} /></p>
        <div className="actions"><button type="button" className="btn primary" onClick={copySafari}>{copied ? 'Ссылка скопирована ✓' : 'Скопировать ссылку'}</button></div>
        <details className="pwa-other">
          <summary>Всё-таки из этого браузера</summary>
          <ol className="pwa-steps">
            <li>Нажмите <ShareIcon /> <strong>Поделиться</strong> — в Chrome он справа в адресной строке (или в меню <strong>⋯</strong>).</li>
            <li>Выберите <strong>На экран «Домой»</strong> (нет в списке — нажмите <strong>Ещё</strong>).</li>
            <li>Нажмите <strong>Добавить</strong> — на экране появится значок Tish.</li>
            <li className="hint">Нет такого пункта — обновите iPhone до iOS 16.4 или новее либо установите через Safari.</li>
            <li className="hint">{ALREADY_ON_HOME}</li>
          </ol>
        </details>
      </>
    )
  } else if (isIos()) {
    body = <IosSteps />
  } else {
    body = (
      <ul className="pwa-steps">
        <li>Android: меню <strong>⋮</strong> в Chrome → <strong>Установить приложение</strong> (или «Добавить на главный экран»).</li>
        <li>Компьютер: значок установки справа в адресной строке Chrome или Edge, или меню <strong>⋮</strong> → «Установить Tish CRM».</li>
      </ul>
    )
  }
  return body
}
