import { useEffect, useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { RatingBadge } from './Reviews'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { reviewDate } from './reviewText'
import { SignupPill, SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import { pricePath } from './pricePath'
import { inlineStages } from './stageText'
import { fromTish, getJson, SITE_HOME } from './web'
import { EstimateDetails, PriceFootnote, UnitNote } from './PriceHonesty'
import { PriceChecklist } from '../lib/PriceChecklist'
import { ReportPrice } from './ReportPrice'
import { LOGO } from '../lib/logo'
import { checklistForTopic } from '../lib/priceChecklistKind'
import { Cheapest } from './Cheapest'
import { LangSwitch } from './LangSwitch'
import { langHref, langParam, usePriceLang, type PriceLang } from './priceLang'
import { PRICE_TEXTS } from './priceTexts'

export type PricePage = Schemas['PricePagesPage']
export type PriceTopic = Schemas['PricePagesTopic']
type PriceClinic = Schemas['PricePagesClinic']


/**
 * Страницы цен для Google и Яндекса (/prices, /prices/<услуга>[/<город>], PricePages бэкенда): «Удаление зуба в Бишкеке —
 * цены в 3 клиниках». Таблица клиник каталога — цена «от» из их прайса, рейтинг (от 3 оценок), «Записаться»; пояснение
 * услуги без медсоветов, частые вопросы, другие города и услуги. Роботам тот же текст отдаёт nginx (SSI) без JS — его
 * React заменяет. Цены считает сервер, фронт только показывает. Русский и кыргызский (?lang=ky): подписи — здесь, тексты
 * услуг и вопросы — от сервера на языке страницы; цены одни и те же.
 */
export function Prices() {
  const { slug, city } = pricePath()
  const [lang, setLang] = usePriceLang()
  const header = <PriceHeader lang={lang} onLang={setLang} />
  return slug ? <TopicPage slug={slug} city={city} lang={lang} header={header} /> : <PriceIndex lang={lang} header={header} />
}

/** Шапка страниц цен и статей: «Назад», «Регистрация клиники», «Рус / Кыр» и знак Tish. */
export function PriceHeader({ lang, onLang }: { lang: PriceLang; onLang: (l: PriceLang) => void }) {
  const t = PRICE_TEXTS[lang]
  return (
    <SiteHeader back={t.back}>
      <span className="site-top-right">
        {/* «Для клиник» — в подвале: с переключателем языка шапка на телефоне не помещалась (страница ездила вбок) */}
        <SignupPill lang={lang} />
        <LangSwitch lang={lang} onChange={onLang} compact />
        <a className="site-brand" href={SITE_HOME} aria-label="Tish">
          <img src={LOGO} alt="" width={26} height={26} /><span className="site-brand-name"> Tish</span></a>
      </span>
    </SiteHeader>
  )
}

function PriceIndex({ lang, header }: { lang: PriceLang; header: ReactNode }) {
  const t = PRICE_TEXTS[lang]
  const [topics, setTopics] = useState<PriceTopic[] | null | 'error'>(null)
  useEffect(() => {
    document.title = PRICE_TEXTS[lang].docTitle
    void getJson<PriceTopic[]>(`/web/prices${langParam(lang)}`).then(({ data }) => setTopics(data ?? 'error'))
  }, [lang])
  return (
    <main className="site-page wide prices-page tish-look">
      {header}
      <Crumbs lang={lang} />
      <TishHero size="compact" pill={t.pill} title={t.heroTitle} lead={t.lead} />
      {topics === null ? <Loading className="site-message" text={t.loading} /> : topics === 'error' ? (
        <p className="site-message">{t.loadError}</p>
      ) : !topics.length ? <p className="site-message">{t.soon} <a href="/clinics">{t.allClinics}</a></p> : (
        <ul className="price-topics">
          {topics.map((x) => (
            <li key={x.slug}>
              <a className="site-card price-topic" href={langHref(x.url, lang)}>
                <strong>{x.title}</strong>
                <span className="hint"><b className="num">{t.from(x.minSom)}</b> · {t.clinicsCount(x.count)}</span>
                {/* Середина цен по клиникам (медиана) — честнее, чем одно «от» */}
                {x.spread.count > 2 && x.spread.medianSom > x.minSom && <span className="hint small">{t.usually(x.spread.medianSom)}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
      <footer className="site-footer"><a href="/clinics">{t.allClinics}</a> · <a href={langHref('/articles', lang)}>{t.articles}</a> · <a href="/about">{t.forClinics}</a></footer>
    </main>
  )
}

function Crumbs({ title, lang }: { title?: string; lang: PriceLang }) {
  const t = PRICE_TEXTS[lang]
  return (
    <nav className="price-crumbs hint small" aria-label={t.here}>
      <a href="/clinics">{t.clinics}</a> › {title ? <><a href={langHref('/prices', lang)}>{t.prices}</a> › <span>{title}</span></> : <span>{t.prices}</span>}
    </nav>
  )
}

function TopicPage({ slug, city, lang, header }: { slug: string; city: string | null; lang: PriceLang; header: ReactNode }) {
  const t = PRICE_TEXTS[lang]
  const [state, setState] = useState<{ page: PricePage | null; status: number } | null>(null)
  useEffect(() => {
    const query = langParam(lang, city ? `city=${encodeURIComponent(city)}` : '')
    void getJson<PricePage>(`/web/prices/${encodeURIComponent(slug)}${query}`).then(({ data, status }) => setState({ page: data, status }))
  }, [slug, city, lang])
  const page = state?.page
  useEffect(() => {
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    if (page) document.title = `${page.h1} | Tish`
  }, [page])
  if (!state) return <main className="site-page wide prices-page tish-look">{header}<Loading className="site-message" text={t.loading} /></main>
  if (!page) {
    return (
      <main className="site-page wide prices-page tish-look">
        {header}
        <Crumbs lang={lang} />
        <div className="site-message">
          <p>{state.status === 404 ? t.noTopic : t.loadError}</p>
          <p><a className="btn" href={langHref('/prices', lang)}>{t.allPrices}</a> <a className="btn" href="/clinics">{t.allClinics}</a></p>
        </div>
      </main>
    )
  }
  return (
    <main className="site-page wide prices-page tish-look">
      {header}
      <Crumbs title={page.title} lang={lang} />
      <TishHero size="compact" pill={t.topicPill} title={page.h1}>
        <p className="price-summary">
          <span className="site-badge ok">{t.range(page.minSom, page.maxSom)}</span>
          <span className="hint">{t.clinicsCount(page.clinics.length)} · {t.pricesOn(reviewDate(page.updatedOn, lang))}</span>
        </p>
      </TishHero>
      {page.cities.length > 1 && (
        <nav className="city-chips" aria-label={t.city}>
          <a href={langHref(`/prices/${page.slug}`, lang)} aria-current={page.city ? undefined : 'page'}>{t.allCities}</a>
          {page.cities.map((c) => (
            <a key={c.slug} href={langHref(`/prices/${page.slug}/${c.slug}`, lang)} aria-current={page.city === c.name ? 'page' : undefined}>{c.name} · {c.count}</a>
          ))}
        </nav>
      )}
      {/* «Где дешевле» (2026-12-02): самая доступная клиника и разброс цен — считает сервер по той же таблице */}
      <Cheapest spread={page.spread} what={genitiveOf(page, lang)} where={page.where} date={page.updatedOn} lang={lang} />
      {page.fullPrice && <FullPriceBox full={page.fullPrice} lang={lang} />}
      <ol className="price-list" aria-label={t.list}>
        {page.clinics.map((c) => <PriceRow key={c.pageUrl} clinic={c} showCity={!page.city && page.cities.length > 1} lang={lang} />)}
      </ol>
      <PriceFootnote lang={lang} />
      <ReportPrice lang={lang} />
      {checklistForTopic(page.slug) && <PriceChecklist kind={checklistForTopic(page.slug)!} lang={lang} open />}
      <div className="site-cols price-more">
        <section className="site-card price-about">
          <h2>{t.about}</h2>
          {page.intro.map((p) => <p key={p}>{p}</p>)}
        </section>
        <section className="site-card price-faq">
          <h2>{t.faq}</h2>
          {page.faq.map((f, i) => (
            <details key={f.question} open={i === 0}>
              <summary>{f.question}</summary>
              <p>{f.answer}</p>
            </details>
          ))}
        </section>
      </div>
      {page.articles.length > 0 && (
        <section className="price-related" aria-labelledby="price-articles-title">
          <h2 id="price-articles-title">{t.articles}</h2>
          <ul className="price-related-list">
            {page.articles.map((a) => <li key={a.slug}><a href={langHref(a.url, lang)}>{a.title}</a></li>)}
          </ul>
        </section>
      )}
      {page.related.length > 0 && (
        <section className="price-related" aria-labelledby="price-related-title">
          <h2 id="price-related-title">{t.related}</h2>
          <ul className="price-related-list">
            {page.related.map((r) => <li key={r.slug}><a href={langHref(r.url, lang)}>{r.title}</a></li>)}
          </ul>
        </section>
      )}
      <footer className="site-footer"><a href="/clinics">{t.allClinics}</a> · <a href={langHref('/prices', lang)}>{t.allPrices}</a> · <a href={langHref('/articles', lang)}>{t.articles}</a> · <a href="/about">{t.forClinics}</a></footer>
    </main>
  )
}

/**
 * «Сколько стоит всё лечение» над таблицей (имплантация, коронка, каналы, брекеты, зуб мудрости): цена в таблице — за одну
 * услугу, а лечение складывается из этапов. «≈ от … до …» — самая низкая и самая высокая сумма по этапам среди клиник
 * (сервер); совпали или клиника одна — одна цифра «≈ от …»; сумм нет — только этапы.
 */
export function FullPriceBox({ full, lang = 'ru' }: { full: NonNullable<PricePage['fullPrice']>; lang?: PriceLang }) {
  const t = PRICE_TEXTS[lang]
  return (
    <section className="site-card full-price" aria-labelledby="full-price-title">
      <h2 id="full-price-title">{t.fullTitle}</h2>
      <p>{t.fullLead(full.title)}<strong>{inlineStages(full.stages, ' + ')}</strong>
        {full.optional.length > 0 && <>, {t.ifNeeded} — {inlineStages(full.optional, ', ')}</>}.</p>
      {full.minSom != null
        // «от 63 800 сом» или «от 63 800 до 84 000 сом»: верх — только если он выше низа
        ? <p className="full-price-sum">{t.fullSum(t.range(full.minSom, full.maxSom ?? full.minSom), full.count)}</p>
        : <p className="hint">{t.fullNone}</p>}
      <p className="hint small">{full.note} * {full.disclaimer}</p>
    </section>
  )
}

export function PriceRow({ clinic: c, showCity, lang = 'ru' }: { clinic: PriceClinic; showCity: boolean; lang?: PriceLang }) {
  const t = PRICE_TEXTS[lang]
  // Запись на своём сайте клиники (V439) — туда, в новой вкладке
  const page = fromTish(c.pageUrl)
  const book = fromTish(c.bookingUrl ?? c.telegramUrl) ?? c.ownBookingUrl ?? `${page}#book`
  const external = book.startsWith('https://t.me') || book === c.ownBookingUrl
  const where = [showCity ? c.city : null, c.address].filter(Boolean).join(', ')
  return (
    <li className="site-card price-row">
      <div className="price-row-main">
        <h2><a href={page}>{c.name}</a></h2>
        <RatingBadge rating={c.rating} lang={lang} />
        {c.verified && <p className="site-badges"><VerifiedBadge lang={lang} className="site-badge verified" /></p>}
        {where && <p className="hint small">📍 {where}</p>}
        <ul className="price-row-services">
          {c.services.map((s) => <li key={s.name}><span>{s.name}</span><span className="num">{t.from(s.priceSom)}<UnitNote unit={s.unit} /></span></li>)}
        </ul>
        {c.estimate && <EstimateDetails estimate={c.estimate} lang={lang} />}
      </div>
      <div className="price-row-side">
        <p className="price-from"><b className="num">{t.from(c.priceSom)}</b></p>
        <a className="btn primary" href={book} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{t.book}</a>
        <a className="btn ghost small" href={page}>{t.more}</a>
      </div>
    </li>
  )
}

/** «удаление зуба» для «Самая доступная цена на …»: из заголовка «Удаление зуба в Бишкеке — цены…» не вырезаем, а берём название услуги. */
function genitiveOf(page: PricePage, lang: PriceLang): string {
  const lower = /^[A-Za-z]/.test(page.title) ? page.title : page.title.charAt(0).toLowerCase() + page.title.slice(1)
  return lang === 'ky' ? lower : GENITIVE[page.slug] ?? lower
}

/** Винительный падеж там, где он отличается от названия страницы (как genitive у тем /web/prices). */
const GENITIVE: Record<string, string> = {
  'chistka-zubov': 'профессиональную чистку зубов', 'lechenie-kariesa': 'лечение кариеса и пломбу', 'implantaciya': 'имплантацию зубов',
  'koronka-na-zub': 'коронку на зуб', 'konsultaciya-stomatologa': 'консультацию стоматолога', 'detskiy-stomatolog': 'приём детского стоматолога',
  'lechenie-kanalov': 'лечение каналов зуба', 'all-on-4': 'All-on-4 и All-on-6',
}
