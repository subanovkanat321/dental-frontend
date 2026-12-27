import { Fragment, useEffect, useRef, useState } from 'react'

import { brandInitial } from '../lib/clinicSite'
import { scrollToSection } from './motion'

/** Общее у сайтов на Tish — клиники (/c/<код>) и лаборатории (/lab/<код>): знак, название и липкое меню разделов. */

/**
 * Знак клиники: её логотип (загружает руководитель в «Настройки → сайт и документы», тот же, что в шапке документов), нет
 * логотипа или картинка не открылась — первая буква названия на цвете сайта. Логотип — как есть, без обрезки: высота знака,
 * ширина по пропорциям (не шире трёх высот), на белой «плашке» — читается на любом цвете сайта. Рядом всегда название
 * текстом, поэтому alt пустой.
 */
export function BrandMark({ className, logo, name }: { className: string; logo?: string | null; name: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (logo && broken !== logo) {
    return <img className={`${className} is-logo`} src={logo} alt="" decoding="async" onError={() => setBroken(logo)} />
  }
  return <span className={className} aria-hidden="true">{brandInitial(name)}</span>
}

/** Разделы в липкой шапке: текущий подсвечен; на телефоне — лента с прокруткой вбок. */
export function SectionNav({ sections, label, active, name, logo }: { sections: [string, string][]; label: string; active: string | null; name: string; logo?: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Активный пункт — в видимую часть ленты (телефон: лента листается вбок); вернулись наверх — лента снова с начала
    const chip = ref.current?.querySelector<HTMLElement>('[aria-current="true"]')
    ref.current?.scrollTo?.({ left: chip ? chip.offsetLeft - 16 : 0, behavior: 'smooth' })
  }, [active])
  return (
    <nav className="cs-nav" aria-label={label}>
      <div className="cs-wrap cs-nav-inner">
        <a className="cs-nav-name" href="#cs-name" onClick={(e) => {
          e.preventDefault()
          window.scrollTo?.({ top: 0, behavior: 'smooth' })
        }}><BrandMark className="cs-nav-logo" logo={logo} name={name} />{name}</a>
        <div className="cs-nav-links" ref={ref}>
          {sections.map(([id, text]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined} onClick={(e) => {
              e.preventDefault()
              scrollToSection(id)
            }}>{text}</a>
          ))}
        </div>
      </div>
    </nav>
  )
}

/** Название без разрыва внутри слова через дефис: «Ак-Тиш» не делится на «Ак-» и «Тиш» в конце строки. */
export function NameText({ name }: { name: string }) {
  const words = name.split(' ')
  return <>{words.map((w, i) => <Fragment key={i}>{i > 0 && ' '}{w.includes('-') ? <span className="cs-nowrap">{w}</span> : w}</Fragment>)}</>
}

/** WhatsApp в круглой кнопке шапки. */
export const WaGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="20" height="20"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.1-.2Z" /></svg>
)
