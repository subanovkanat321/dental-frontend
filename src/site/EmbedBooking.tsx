import { useEffect, useRef, useState } from 'react'

import { translator } from '../patient/i18n'
import { startEmbedBridge, type EmbedBridge } from './embedBridge'
import { accentStyle, serviceFromUrl } from './embedParams'
import { LangSwitch } from './LangSwitch'
import WebBooking from './WebBooking'
import { clinicCode, useSiteLang } from './web'
import './embed.css'

/**
 * Страница записи для фрейма на сайте клиники (/c/<код>/embed, «Запись с вашего сайта»): только мастер записи — без шапки,
 * подвала, фона и блоков сайта клиники. Открывает её виджет tish.kg/widget.js; можно встроить и своим <iframe>.
 * Работает без cookie (запись на сайте их не использует — сторонние cookie во фрейме браузер может блокировать) и без
 * localStorage (язык — try/catch в useSiteLang). Метка канала ?from=widget уходит с заявкой: в «Пациентах от Tish» —
 * «С вашего сайта». Внизу — «Открыть в новой вкладке» на случай, если фрейм где-то тесен или неудобен.
 */
export function EmbedBooking() {
  const code = clinicCode()
  // ?lang= из data-lang виджета — важнее сохранённого (useSiteLang), English тоже
  const [lang, setLang] = useSiteLang(true)
  const t = translator(lang)
  const bridge = useRef<EmbedBridge | null>(null)
  const [style] = useState(() => accentStyle())
  const [service] = useState(() => serviceFromUrl())

  useEffect(() => {
    bridge.current = startEmbedBridge()
    return () => bridge.current?.stop()
  }, [])

  const from = new URLSearchParams(window.location.search).get('from') === 'widget' ? '?from=widget' : ''
  return (
    <main className="embed-page" style={style ?? undefined}>
      {code
        ? <WebBooking code={code} lang={lang} embedded service={service} onBooked={() => bridge.current?.post({ type: 'booked' })} />
        : <p className="site-message">{t('noConnection')}</p>}
      <footer className="embed-foot">
        <LangSwitch compact en lang={lang} onChange={setLang} />
        {code && <a href={`/c/${code}${from}#book`} target="_blank" rel="noopener">{t('embedNewTab')}</a>}
        <a className="embed-brand" href="https://tish.kg/" target="_blank" rel="noopener">{t('embedPowered')}</a>
      </footer>
    </main>
  )
}
