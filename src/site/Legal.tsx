import { Fragment, useEffect, type ReactNode } from 'react'

import { DELETION, PLACEHOLDER, PRIVACY, TERMS, type Block, type Lang, type LegalDoc } from './legal/content'
import { legalLine } from '../lib/brand'
import { UI } from './legal/labels'
import { SiteHeader } from './SiteHeader'
import { useSiteLang } from './web'
import './legal/legal.css'

/** «[заполнит владелец …]» — подсветкой: видно, что ещё не заполнено. */
function withPlaceholders(text: string): ReactNode {
  const parts: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(PLACEHOLDER)) {
    parts.push(text.slice(last, m.index), <mark key={m.index} className="legal-todo">{m[0]}</mark>)
    last = m.index + m[0].length
  }
  parts.push(text.slice(last))
  return parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)
}

function renderBlock(block: Block, key: number): ReactNode {
  if (typeof block === 'string') return <p key={key}>{withPlaceholders(block)}</p>
  return <ul key={key}>{block.list.map((item) => <li key={item}>{withPlaceholders(item)}</li>)}</ul>
}

/** Язык из адреса (?lang=ky — ссылка из карточки магазина на кыргызском) важнее сохранённого. */
function useLegalLang(): [Lang, (l: Lang) => void] {
  const [lang, setLang] = useSiteLang()
  const fromUrl = new URLSearchParams(window.location.search).get('lang')
  useEffect(() => {
    if ((fromUrl === 'ru' || fromUrl === 'ky') && fromUrl !== lang) setLang(fromUrl)
    // только при открытии страницы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return [lang, setLang]
}

/** Подвал правовых страниц: ссылки друг на друга. */
export function LegalLinks({ lang = 'ru' }: { lang?: Lang }) {
  const t = UI[lang]
  return (
    <>
      <a href="/privacy">{t.privacy}</a> · <a href="/terms">{t.terms}</a> · <a href="/account-delete">{t.deletion}</a>
    </>
  )
}

/** Страница-документ: заголовок, пометка-черновик для владельца, оглавление, разделы. */
export function LegalPage({ docs, draft = false, children }: { docs: Record<Lang, LegalDoc>; draft?: boolean; children?: (lang: Lang) => ReactNode }) {
  const [lang, setLang] = useLegalLang()
  const doc = docs[lang]
  const t = UI[lang]
  useEffect(() => {
    document.title = `${doc.title} — Tish`
  }, [doc.title])
  return (
    <main className="site-page legal">
      <SiteHeader />
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      <h1>{doc.title}</h1>
      <p className="hint legal-updated">{t.updated}</p>
      {/* Пометка владельцу — только для новых непроверенных текстов: посетителям «черновик» показывать незачем (2026-12-30) */}
      {draft && <aside className="legal-draft" role="note">⚖️ {t.draft}</aside>}
      <p className="legal-lead">{doc.lead}</p>
      {children?.(lang)}
      {doc.sections.length > 3 && (
        <nav className="legal-toc" aria-label={t.contents}>
          <h2>{t.contents}</h2>
          <ol>{doc.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title.replace(/^\d+\.\s*/, '')}</a></li>)}</ol>
        </nav>
      )}
      {doc.sections.map((s) => (
        <section key={s.id} id={s.id} className="legal-section" aria-labelledby={`${s.id}-title`}>
          <h2 id={`${s.id}-title`}>{s.title}</h2>
          {s.body.map(renderBlock)}
        </section>
      ))}
      <footer className="site-footer legal-footer">
        <LegalLinks lang={lang} /> · <a href="/">{t.home}</a> · © {new Date().getFullYear()} Tish
        <br /><span className="legal-entity">{legalLine(lang)}</span>
      </footer>
    </main>
  )
}

export function Privacy() {
  return <LegalPage docs={PRIVACY} />
}

export function Terms() {
  return <LegalPage docs={TERMS} />
}

/** /account-delete — после удаления (?done=1) сверху «Аккаунт удалён». */
export function AccountDelete() {
  const done = new URLSearchParams(window.location.search).get('done') === '1'
  return (
    <LegalPage docs={DELETION} draft={false}>
      {(lang) => done && (
        <p className="legal-done" role="status">{lang === 'ky' ? '✅ Аккаунтуңуз өчүрүлдү. Tishти колдонгонуңуз үчүн рахмат.' : '✅ Ваш аккаунт удалён. Спасибо, что пользовались Tish.'}</p>
      )}
    </LegalPage>
  )
}
