/**
 * «Русский / Кыргызча» в шапке страниц сайта. Отдельным файлом, а не из ClinicSite: каталог /clinics, страница врача и
 * страница услуги берут только переключатель — без всего сайта клиники (около 110 КБ кода и 60 КБ стилей).
 */
export function LangSwitch({ lang, onChange }: { lang: 'ru' | 'ky'; onChange: (l: 'ru' | 'ky') => void }) {
  return (
    <div className="lang-switch" role="group" aria-label="Тил / Язык">
      <button type="button" aria-pressed={lang === 'ru'} onClick={() => onChange('ru')}>Русский</button>
      <button type="button" aria-pressed={lang === 'ky'} onClick={() => onChange('ky')}>Кыргызча</button>
    </div>
  )
}
