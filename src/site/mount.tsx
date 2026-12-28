// Первым: запас для старых браузеров (Chrome 90 на компьютерах клиник) — до остального кода
import '../lib/legacy'
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

// Мало начертаний: страница сайта открывается с телефона по мобильному интернету. Латиница — для
// «Tish», «Telegram», «WhatsApp» и цифр телефонов (без неё они рисовались системным шрифтом)
import '../fonts.css'
import '@fontsource/golos-text/cyrillic-400.css'
import '@fontsource/golos-text/latin-400.css'
import '@fontsource/golos-text/cyrillic-500.css'
import '@fontsource/golos-text/latin-500.css'
import '@fontsource/golos-text/cyrillic-600.css'
import '@fontsource/golos-text/latin-600.css'
import { startErrorReports } from '../lib/clientErrors'
import { startOutLinks } from '../lib/outLinks'
import { OutLinkHint } from '../lib/OutLinkHint'
import '../tokens.css'
import './site.css'
import { SiteBg } from './SiteBg'
import { Festive } from '../lib/Festive'

/**
 * Страницы сайта (/clinics, /c/<код>, /join, /go) — отдельные лёгкие входы Vite: без CRM, без
 * React Query и без скрипта Telegram. Свой HTML у каждой — свои og:-теги для превью ссылки.
 */
export function mount(page: ReactNode, { theme = 'light', background = true, festive = true }: { theme?: 'light' | 'system'
  /** false — без общего фона tish.kg: страница записи во фрейме на чужом сайте (/c/<код>/embed) — белая и простая */
  background?: boolean
  /**
   * Новогоднее оформление с 1.12 по 10.01 (lib/Festive). false — у страницы своё (сайт клиники: с её настройкой
   * clinic.festiveOff) или его не нужно (запись во фрейме на чужом сайте)
   */
  festive?: boolean } = {}): void {
  // Всегда светлые, как посты Instagram: в тёмной теме телефона (и во встроенном браузере
  // Instagram) страница была тёмной. data-theme=light отключает тёмные цвета из tokens.css
  // /about тоже всегда светлая и белая (владелец, 2026-11-26); theme: 'system' — по настройке системы, как у CRM
  if (theme === 'light') document.documentElement.dataset.theme = 'light'
  // Ошибки страницы — владельцу в бот, как у CRM (lib/clientErrors)
  startErrorReports()
  // «Позвонить», WhatsApp, Telegram: страницу часто открывают из чата, внутри Telegram (lib/outLinks)
  startOutLinks()
  // Общий мягкий фон tish.kg (владелец 2026-12-02: «добавь фон к сайту») — тот же язык, что у сайтов клиник (.cs-bg):
  // пятна бирюзы и тёплого, зерно. У страницы клиники свой фон в её цвете — там этот слой скрыт (site.css, :has(.cs-bg))
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {background && <SiteBg />}
      {festive && <Festive />}
      {page}
      <OutLinkHint />
    </StrictMode>,
  )
}
