import { useEffect, useRef, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { LAB_PAGE, TISH_INSTAGRAM, TISH_INSTAGRAM_NAME } from '../lib/brand'
import { Festive } from '../lib/Festive'
import { LOGO } from '../lib/logo'
import { homeSignupLink } from '../lib/referral'
import { HomeDoors } from './HomeDoors'
import { HomeFaq } from './HomeFaq'
import { HomeFind } from './HomeFind'
import { HomeFooter } from './HomeFooter'
import { HomeHow } from './HomeHow'
import { InstagramIcon } from './homeIcons'
import { HomeLogin } from './HomeLogin'
import { HomeMenu } from './HomeMenu'
import { useReveal, useScrolled } from './homeMotion'
import { HOME_TEXTS, MY } from './homeTexts'
import { langParam } from './priceLang'
import type { PriceTopic } from './Prices'
import { SiteBg } from './SiteBg'
import { getJson, homeLangOf, homePath, useSiteLang, type Links, type SiteLang } from './web'
import './places.css'
import './home.css'

/**
 * Главная tish.kg — для пациентов (владелец, 2026-12-31: «в основной странице всё для пациентов: поиск клиники, врача, запись…
 * потом кнопки для клиник, для лабов — тоже заметными»). Первый экран — HomeFind: поиск, список клиник и карта рядом. Ниже — как
 * записаться, две двери (клиникам и лабораториям), частые вопросы и подвал. Без входа и без Telegram; запись — на странице клиники.
 * signedIn — вошедший в Tish видит сайт и кнопку «Открыть Tish» вместо «Вход» (tish.kg — главная для всех).
 */
export function Home({ signedIn }: { signedIn?: () => void } = {}) {
  const [lang, setSiteLang] = useSiteLang(true)
  // Сменили язык на главной — и адрес: «/», «/ky», «/en» (им можно поделиться, обновление страницы язык не сбросит)
  const setLang = (next: SiteLang) => {
    setSiteLang(next)
    const { pathname, search, hash } = window.location
    if (pathname !== '/' && !homeLangOf(pathname)) return
    try {
      window.history.replaceState(window.history.state, '', `${homePath(next)}${search.replace(/([?&])lang=[^&]*&?/, '$1').replace(/[?&]$/, '')}${hash}`)
    } catch {
      // адрес не поменять (фрейм) — язык всё равно сменится
    }
  }
  const t = HOME_TEXTS[lang]
  useEffect(() => {
    document.title = t.docTitle
  }, [t.docTitle])
  // Связь — из «Сведений о платформе»; пусто или нет ответа — адреса Tish по умолчанию (lib/brand.ts)
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {}))
  }, [])
  // Страницы цен: услуги для кнопок «что нужно» и ссылки внизу; на кыргызской главной — по-кыргызски
  const priceLang = lang === 'ky' ? 'ky' : 'ru'
  const [topics, setTopics] = useState<PriceTopic[]>([])
  useEffect(() => {
    void getJson<PriceTopic[]>(`/web/prices${langParam(priceLang)}`).then(({ data }) => setTopics(data ?? []))
  }, [priceLang])
  // Шапка: прокрутили больше 24px — линия и мягкая тень под ней; разделы ниже первого экрана плавно проявляются
  const scrolled = useScrolled(24)
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  const toTop = () => {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    root.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className="home home-main" ref={root}>
      <div className="home-progress" aria-hidden="true" />
      <SiteBg />
      <Festive />
      <header className={scrolled ? 'home-top scrolled' : 'home-top'}>
        <div className="home-wrap home-top-row">
          <a className="home-brand" href="/" aria-label="Tish — на главную">
            <img src={LOGO} alt="" width={32} height={32} />
            <span>Tish</span>
          </a>
          <nav className="home-nav" aria-label={t.nav}>
            {/* Instagram Tish прямо в шапке (владелец 2026-12-09), значок без подписи — подпись в подвале */}
            <a className="home-insta" href={TISH_INSTAGRAM} target="_blank" rel="noopener noreferrer"
              aria-label={`Tish в Instagram ${TISH_INSTAGRAM_NAME}`} title={TISH_INSTAGRAM_NAME}><InstagramIcon /></a>
            {/* «Мой кабинет» пациента вне Telegram (ADR 0011 бэкенда) — в шапке: вернувшийся пациент ищет свою запись сверху. На
                телефоне места мало — там «Пациент» первым в окошке «Вход» (HomeLogin) */}
            <a className="home-insta home-my" href="/my"><LineIcon name="user" />{MY[lang]}</a>
            <HomeLang lang={lang} onChange={setLang} />
            {/* Рамкой, а не заливкой: первый экран — пациентам, залита только их «Найти» */}
            <a className="home-btn home-join" href={homeSignupLink('header')} aria-label={t.connect}>
              <span className="home-join-wide">{t.connect}</span><span className="home-join-narrow" aria-hidden="true">{t.connectShort}</span>
            </a>
            {signedIn
              ? <button type="button" className="home-btn home-login" onClick={signedIn}><span className="home-wide">{t.openApp}</span><span className="home-narrow">{t.openAppShort}</span></button>
              : <HomeLogin lang={lang} />}
            <HomeMenu lang={lang}><HomeLang lang={lang} onChange={setLang} /></HomeMenu>
          </nav>
        </div>
      </header>

      <main>
        {/* Клиникам и лабораториям — заметная полоса в самом верху (владелец 2026-12-17 и 2026-12-25); подробнее — двери ниже */}
        <div className="home-strips">
          <a className="home-strip" href="/about" aria-label={`${t.strip} ${t.stripLink}`}>
            <span aria-hidden="true">🏥</span> <span className="home-strip-wide">{t.strip} <b>{t.stripLink} →</b></span><b className="home-strip-short">{t.forClinics} →</b>
          </a>
          <a className="home-strip is-labs" href={LAB_PAGE} aria-label={`${t.labStrip} ${t.labStripLink}`}>
            <span aria-hidden="true">🦷</span> <span className="home-strip-wide">{t.labStrip} <b>{t.labStripLink} →</b></span><b className="home-strip-short">{t.forLabs} →</b>
          </a>
        </div>
        <HomeFind t={t} lang={lang} topics={topics} />
        <HomeHow lang={lang} onBook={toTop} />
        <HomeDoors lang={lang} />
        <HomeFaq t={t} lang={lang} topics={topics} />
      </main>
      <HomeFooter t={t} lang={lang} links={links} signedIn={signedIn} />
    </div>
  )
}

/** Переключатель языка шапки: коротко «Рус | Кыр», чтобы влезал в телефон рядом со входом. */
function HomeLang({ lang, onChange }: { lang: SiteLang; onChange: (l: SiteLang) => void }) {
  return (
    <div className="home-lang" role="group" aria-label="Тил / Язык / Language">
      <button type="button" lang="ru" aria-pressed={lang === 'ru'} aria-label="Русский" onClick={() => onChange('ru')}>Рус</button>
      <button type="button" lang="ky" aria-pressed={lang === 'ky'} aria-label="Кыргызча" onClick={() => onChange('ky')}>Кыр</button>
      <button type="button" lang="en" aria-pressed={lang === 'en'} aria-label="English" onClick={() => onChange('en')}>Eng</button>
    </div>
  )
}
