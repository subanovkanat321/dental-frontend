import { Component, type ErrorInfo, type ReactNode } from 'react'

import { chromeMajor } from '../lib/browser'
import { tishWhatsapp } from '../lib/brand'
import { reportError } from '../lib/clientErrors'
import { isStaleChunk, reloadForStaleChunk } from '../lib/staleChunk'

/**
 * Предохранитель раздела: если экран упал, вместо белого экрана — «Что-то пошло не так» и
 * «Обновить», остальное приложение работает. Вышла новая версия, а вкладка старая — один раз
 * перезагружаемся сами: врач получит новую версию, не заметив обновления.
 */
/** Старше этого Chrome/Edge Tish не поддерживает (как в «Браузер устарел», layout/OldBrowserNotice). */
const MIN_CHROME = 109

/**
 * Где стоит предохранитель: section — раздел CRM (есть меню: «Открыть расписание»); root — всё приложение (упало целиком:
 * «Открыть вход заново»). Без него — страницы пациента и сайта: только «Обновить» и «Попробовать ещё раз».
 * «Написать в поддержку» (2026-12-18, владелец: «была только кнопка обновить, и ничего не происходило») — ссылкой в WhatsApp:
 * работает, даже когда приложение не открывается. В сообщении — только текст ошибки, без данных пациентов.
 */
type Place = 'section' | 'root'

export class ErrorBoundary extends Component<{ children: ReactNode; place?: Place }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  // Перешли на другой подраздел (#/platform/finance → #/platform/ai) — упавший экран не держит соседние:
  // предохранитель стоит на весь раздел, и без сброса «Что-то пошло не так» оставалось на всех вкладках
  private onHash = () => {
    if (this.state.error != null) this.setState({ error: null })
  }

  componentDidMount() {
    window.addEventListener('hashchange', this.onHash)
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this.onHash)
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // Новая версия, кусок кода старой пропал — один раз перезагрузка (lib/staleChunk); уже перезагружались —
    // «Обновить». Нет сети — это не новая версия: не перезагружаемся в офлайн, показываем «Обновить»
    if (isStaleChunk(error) && navigator.onLine !== false) {
      reloadForStaleChunk(error)
      return
    }
    // Без данных пациентов: только текст ошибки и где она случилась
    const component = info.componentStack?.split('\n')[1]?.trim()
    console.error('Экран упал:', error instanceof Error ? error.message : error, component)
    // Владельцу в бот (lib/clientErrors): только имя компонента, без props
    reportError(error, { component: component?.replace(/^(in|at)\s+/, '').split(/[\s(@]/)[0] })
  }

  render() {
    if (this.state.error == null) return this.props.children
    const { place } = this.props
    const version = chromeMajor(navigator.userAgent)
    const old = version != null && version < MIN_CHROME
    const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error)
    const report = `Здравствуйте! В Tish не открывается экран: «${message.slice(0, 200)}»${version != null ? ` (Chrome ${version})` : ''}`
    return (
      <div className="card-block crash" role="alert">
        <h2>Что-то пошло не так</h2>
        {old
          ? <p className="hint">Похоже, дело в браузере: Chrome {version} устарел, Tish работает в Chrome и Edge {MIN_CHROME} и новее. Обновите его: ⋮ → Справка → О браузере Google Chrome, затем «Перезапустить» — и откройте Tish снова.</p>
          : <p className="hint">Этот экран не открылся. Данные не потеряны — обновите приложение. Если повторится — напишите нам, поможем.</p>}
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => window.location.reload()}>Обновить</button>
          <button type="button" className="btn" onClick={() => this.setState({ error: null })}>Попробовать ещё раз</button>
          {place === 'section' && (
            <button type="button" className="btn" onClick={() => { window.location.hash = '/schedule'; this.setState({ error: null }) }}>Открыть расписание</button>
          )}
          {place === 'root' && <a className="btn" href="/login">Открыть вход заново</a>}
          {place != null && <a className="btn" href={tishWhatsapp(report)} target="_blank" rel="noopener noreferrer">Написать в поддержку</a>}
        </div>
      </div>
    )
  }
}
