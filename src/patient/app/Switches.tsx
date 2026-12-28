import { useState } from 'react'

import { LineIcon, type LineIconName } from '../../layout/LineIcon'
import { setThemeChoice, themeChoice } from '../../lib/theme'
import type { Lang, T } from '../i18n'

/** Язык приложения: выбор уходит на сервер — на нём же пишет бот. short — шапка телефона: «RU / KY». */
export function LangSwitch({ lang, onChange, short = false }: { lang: Lang; onChange: (l: Lang) => void; short?: boolean }) {
  const items: [Lang, string, string][] = [['ru', 'Русский', 'RU'], ['ky', 'Кыргызча', 'KY']]
  return (
    <div className="pa-switch pa-lang" role="group" aria-label="Тил / Язык">
      {items.map(([code, label, code2]) => (
        <button key={code} type="button" aria-pressed={lang === code} aria-label={label} lang={code} onClick={() => onChange(code)}>{short ? code2 : label}</button>
      ))}
    </div>
  )
}

/** «Оформление»: светлая, тёмная или как в Telegram — только на этом устройстве (lib/theme). */
export function ThemeSwitch({ t }: { t: T }) {
  const [choice, setChoice] = useState(themeChoice)
  const items: ['light' | 'dark' | 'auto', string, LineIconName][] = [['light', t('themeLight'), 'sun'], ['dark', t('themeDark'), 'moon'], ['auto', t('themeAuto'), 'screen']]
  return (
    <div className="pa-switch" role="group" aria-label={t('profileTheme')}>
      {items.map(([code, label, icon]) => (
        <button key={code} type="button" aria-pressed={choice === code} onClick={() => { setThemeChoice(code); setChoice(code) }}><LineIcon name={icon} size={16} />{label}</button>
      ))}
    </div>
  )
}
