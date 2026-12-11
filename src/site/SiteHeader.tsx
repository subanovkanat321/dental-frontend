import type { MouseEvent, ReactNode } from 'react'

import { OFFER_I18N, signupLink } from '../lib/brand'
import { cameFromSite, SITE_HOME } from './web'

/**
 * Шапка страниц сайта: «‹ Назад» слева и знак Tish справа — во встроенном браузере Instagram
 * своей кнопки «назад» почти не видно. Справа — «Для клиник» (/about) и «Регистрация клиники» (/start). Справа — по желанию переключатель языка (страницы клиники). home — куда «Назад»,
 * если пришли по ссылке снаружи (страница клиники — в каталог /clinics).
 */
export function SiteHeader({ back = 'Назад', home = SITE_HOME, signup = true, children }: { back?: string; home?: string
  /** «Регистрация клиники» в шапке; на /join — нет: там она и так главная кнопка страницы */
  signup?: boolean; children?: ReactNode }) {
  const goBack = (e: MouseEvent) => {
    if (!cameFromSite()) return
    e.preventDefault()
    window.history.back()
  }
  return (
    <nav className="site-top" aria-label="Навигация">
      <a className="site-back" href={home} onClick={goBack} aria-label={back}><span aria-hidden="true">‹</span><span className="site-back-text"> {back}</span></a>
      {children ?? (
        <span className="site-top-right">
          {/* «Для клиник» → /about: на всех страницах сайта сверху (владелец, 2026-11-26) */}
          <a className="site-about" href="/about">Для клиник</a>
          {signup && <SignupPill />}
          <a className="site-brand" href={SITE_HOME} aria-label="Tish">
            <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={16} height={24} /><span className="site-brand-name"> Tish</span></a>
        </span>
      )}
    </nav>
  )
}

/**
 * «Регистрация клиники» в шапке сайта (2026-12-11, владелец: «добавь ещё что-то заметнее, типа регистрация»): таблетка
 * с рамкой цвета действия — заметнее тихой «Для клиник», но не залита: на страницах для пациентов главное — их поиск
 * и запись. Телефон — коротко «Регистрация». Метка ?from=header — в «Аналитике» видно, сколько клиник пришло из шапки.
 */
export function SignupPill({ lang = 'ru' }: { lang?: keyof typeof OFFER_I18N }) {
  const t = OFFER_I18N[lang]
  return (
    <a className="site-signup" href={signupLink('header')} aria-label={t.full}>
      <span className="site-signup-full">{t.full}</span><span className="site-signup-short" aria-hidden="true">{t.short}</span>
    </a>
  )
}
