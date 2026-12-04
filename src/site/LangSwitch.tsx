import type { SiteLang } from './web'

/**
 * «Русский / Кыргызча / English» в шапке страниц сайта. Отдельным файлом, а не из ClinicSite: каталог /clinics, страница врача и
 * страница услуги берут только переключатель — без всего сайта клиники (около 110 КБ кода и 60 КБ стилей).
 * English — только на страницах, переведённых на английский (`en`): главная, каталог, сайт клиники, врач, услуга, запись.
 */
export function LangSwitch<L extends SiteLang>({ lang, onChange, compact, en = false }: { lang: L; onChange: (l: L) => void
  /** на телефоне коротко «Рус | Кыр | Eng» (рядом есть ещё ссылка в шапке, /clinics); имя кнопки для читалки — полное */
  compact?: boolean
  /** показать «English» */
  en?: boolean }) {
  const label = (full: string, short: string) => (compact ? <><span className="ls-full">{full}</span><span className="ls-short">{short}</span></> : full)
  const choices: [SiteLang, string, string][] = [['ru', 'Русский', 'Рус'], ['ky', 'Кыргызча', 'Кыр'], ...(en ? [['en', 'English', 'Eng'] as [SiteLang, string, string]] : [])]
  return (
    <div className={compact ? 'lang-switch compact' : 'lang-switch'} role="group" aria-label="Тил / Язык / Language">
      {choices.map(([code, full, short]) => (
        <button key={code} type="button" lang={code} aria-pressed={lang === code} aria-label={compact ? full : undefined} onClick={() => onChange(code as L)}>{label(full, short)}</button>
      ))}
    </div>
  )
}
