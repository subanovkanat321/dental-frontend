/**
 * «Русский / Кыргызча» в шапке страниц сайта. Отдельным файлом, а не из ClinicSite: каталог /clinics, страница врача и
 * страница услуги берут только переключатель — без всего сайта клиники (около 110 КБ кода и 60 КБ стилей).
 */
export function LangSwitch({ lang, onChange, compact }: { lang: 'ru' | 'ky'; onChange: (l: 'ru' | 'ky') => void
  /** на телефоне коротко «Рус | Кыр» (рядом есть ещё ссылка в шапке, /clinics); имя кнопки для читалки — полное */
  compact?: boolean }) {
  const label = (full: string, short: string) => (compact ? <><span className="ls-full">{full}</span><span className="ls-short">{short}</span></> : full)
  return (
    <div className={compact ? 'lang-switch compact' : 'lang-switch'} role="group" aria-label="Тил / Язык">
      <button type="button" aria-pressed={lang === 'ru'} aria-label={compact ? 'Русский' : undefined} onClick={() => onChange('ru')}>{label('Русский', 'Рус')}</button>
      <button type="button" aria-pressed={lang === 'ky'} aria-label={compact ? 'Кыргызча' : undefined} onClick={() => onChange('ky')}>{label('Кыргызча', 'Кыр')}</button>
    </div>
  )
}
