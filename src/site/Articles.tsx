import { useEffect, useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { PriceChecklist } from '../lib/PriceChecklist'
import { checklistForTopic } from '../lib/priceChecklistKind'
import { PriceFootnote } from './PriceHonesty'
import { ReportPrice } from './ReportPrice'
import { FullPriceBox, PriceHeader, PriceRow } from './Prices'
import { PRICE_TEXTS } from './priceTexts'
import { langHref, langParam, usePriceLang, type PriceLang } from './priceLang'
import { TishHero } from './TishHero'
import { getJson } from './web'
import { MED_NOTE } from '../lib/medNote'

export type ArticlePage = Schemas['ArticlePagesPage']
export type ArticleSummary = Schemas['ArticlePagesSummary']

/** Подписи статей; сам текст статьи и вопросы присылает сервер на языке страницы (?lang=ky). */
const TEXTS = {
  ru: {
    docTitle: 'Полезно знать: цены на лечение зубов и что делать — статьи Tish | Tish',
    pill: 'Статьи о лечении зубов', heroTitle: <>Полезно <span className="tl-grad">знать</span></>,
    lead: <>Простыми словами о лечении зубов — <strong>с ценами клиник Tish</strong> и записью онлайн.</>,
    title: 'Полезно знать', loadError: 'Не удалось загрузить статьи — обновите страницу через минуту.', noArticle: 'Такой статьи нет.',
    articleError: 'Не удалось загрузить статью — обновите страницу через минуту.', all: 'Все статьи', more: 'Ещё статьи',
    clinicsTitle: (what: string, from: string) => `Клиники Tish: ${what.toLowerCase()} — ${from}`,
    allPrices: (title: string, n: number | null) => `Все цены: ${title}${n ? ` — ${n} клиник` : ''} ›`,
  },
  ky: {
    docTitle: 'Пайдалуу маалымат: тиш дарылоонун баалары жана эмне кылуу керек — Tish макалалары | Tish',
    pill: 'Тиш дарылоо жөнүндө макалалар', heroTitle: <>Пайдалуу <span className="tl-grad">маалымат</span></>,
    lead: <>Тиш дарылоо жөнүндө жөнөкөй тил менен — <strong>Tishтеги клиникалардын баалары</strong> жана онлайн жазылуу менен.</>,
    title: 'Пайдалуу маалымат', loadError: 'Макалаларды жүктөй алган жокпуз — бир мүнөттөн кийин бетти жаңыртыңыз.',
    noArticle: 'Мындай макала жок.', articleError: 'Макаланы жүктөй алган жокпуз — бир мүнөттөн кийин бетти жаңыртыңыз.',
    all: 'Бардык макалалар', more: 'Дагы макалалар',
    clinicsTitle: (what: string, from: string) => `Tishтеги клиникалар: ${what.charAt(0).toLowerCase()}${what.slice(1)} — ${from}`,
    allPrices: (title: string, n: number | null) => `Бардык баалар: ${title}${n ? ` — ${n} клиника` : ''} ›`,
  },
}

/** Статья из адреса /articles/<slug>; /articles — список. */
function articleSlug(path = window.location.pathname): string | null {
  return path.replace(/\/$/, '').match(/^\/articles\/([a-z0-9-]+)$/)?.[1] ?? null
}

/**
 * Статьи «Полезно знать» (/articles, ArticlePages бэкенда) — продолжение страниц цен для Google: ответ на частый вопрос
 * простыми словами, а в конце — клиники Tish с живыми ценами связанной услуги и «Записаться», частые вопросы, другие статьи.
 * Роботам тот же текст отдаёт nginx (SSI) без JS — React его заменяет. Тексты общие, без диагнозов; цены считает сервер. Русский и кыргызский (?lang=ky), как страницы цен.
 */
export function Articles() {
  const slug = articleSlug()
  const [lang, setLang] = usePriceLang()
  const header = <PriceHeader lang={lang} onLang={setLang} />
  return slug ? <ArticleView slug={slug} lang={lang} header={header} /> : <ArticleIndex lang={lang} header={header} />
}

function Crumbs({ title, lang }: { title?: string; lang: PriceLang }) {
  const p = PRICE_TEXTS[lang]
  const t = TEXTS[lang]
  return (
    <nav className="price-crumbs hint small" aria-label={p.here}>
      <a href="/clinics">{p.clinics}</a> › {title ? <><a href={langHref('/articles', lang)}>{t.title}</a> › <span>{title}</span></> : <span>{t.title}</span>}
    </nav>
  )
}

function ArticleIndex({ lang, header }: { lang: PriceLang; header: ReactNode }) {
  const t = TEXTS[lang]
  const p = PRICE_TEXTS[lang]
  const [list, setList] = useState<ArticleSummary[] | null | 'error'>(null)
  useEffect(() => {
    document.title = TEXTS[lang].docTitle
    void getJson<ArticleSummary[]>(`/web/articles${langParam(lang)}`).then(({ data }) => setList(data ?? 'error'))
  }, [lang])
  return (
    <main className="site-page wide prices-page tish-look">
      {header}
      <Crumbs lang={lang} />
      <TishHero size="compact" pill={t.pill} title={t.heroTitle} lead={t.lead} />
      {list === null ? <Loading className="site-message" text={p.loading} /> : list === 'error' ? (
        <p className="site-message">{t.loadError}</p>
      ) : <ArticleCards list={list} lang={lang} />}
      <footer className="site-footer"><a href="/clinics">{p.allClinics}</a> · <a href={langHref('/prices', lang)}>{p.prices}</a> · <a href="/about">{p.forClinics}</a></footer>
    </main>
  )
}

/** Карточки статей — список /articles и «Ещё статьи» внизу статьи. */
export function ArticleCards({ list, lang = 'ru' }: { list: ArticleSummary[]; lang?: PriceLang }) {
  return (
    <ul className="article-cards">
      {list.map((a) => (
        <li key={a.slug}><a className="site-card article-card" href={langHref(a.url, lang)}><strong>{a.title}</strong><span className="hint">{a.description}</span></a></li>
      ))}
    </ul>
  )
}

function ArticleView({ slug, lang, header }: { slug: string; lang: PriceLang; header: ReactNode }) {
  const t = TEXTS[lang]
  const p = PRICE_TEXTS[lang]
  const [state, setState] = useState<{ page: ArticlePage | null; status: number } | null>(null)
  useEffect(() => {
    void getJson<ArticlePage>(`/web/articles/${encodeURIComponent(slug)}${langParam(lang)}`).then(({ data, status }) => setState({ page: data, status }))
  }, [slug, lang])
  const page = state?.page
  useEffect(() => {
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    if (page) document.title = `${page.title} | Tish`
  }, [page])
  if (!state) return <main className="site-page wide prices-page tish-look">{header}<Loading className="site-message" text={p.loading} /></main>
  if (!page) {
    return (
      <main className="site-page wide prices-page tish-look">
        {header}
        <Crumbs lang={lang} />
        <div className="site-message">
          <p>{state.status === 404 ? t.noArticle : t.articleError}</p>
          <p><a className="btn" href={langHref('/articles', lang)}>{t.all}</a> <a className="btn" href="/clinics">{p.allClinics}</a></p>
        </div>
      </main>
    )
  }
  const checklist = page.prices ? checklistForTopic(page.prices.slug) : null
  return (
    <main className="site-page wide prices-page article-page tish-look">
      {header}
      <Crumbs title={page.title} lang={lang} />
      <TishHero size="compact" pill={t.title} title={page.title} />
      <article className="article-body">
        {page.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
            {s.items.length > 0 && <ul>{s.items.map((i) => <li key={i}>{i}</li>)}</ul>}
          </section>
        ))}
        <p className="hint small">{MED_NOTE[lang]}</p>
      </article>
      {checklist && <PriceChecklist kind={checklist} lang={lang} />}
      {page.fullPrice && page.fullPrice.minSom != null && <FullPriceBox full={page.fullPrice} lang={lang} />}
      {page.prices && page.clinics.length > 0 && (
        <section className="article-clinics" aria-labelledby="article-clinics-title">
          <h2 id="article-clinics-title">{t.clinicsTitle(page.prices.title, p.from(page.minSom ?? 0))}</h2>
          <ol className="price-list" aria-label={p.list}>
            {page.clinics.map((c) => <PriceRow key={c.pageUrl} clinic={c} showCity={false} lang={lang} />)}
          </ol>
          <PriceFootnote lang={lang} />
          <ReportPrice lang={lang} />
          <p><a className="price-link" href={langHref(page.prices.url, lang)}>{t.allPrices(page.prices.title, page.clinicCount > page.clinics.length ? page.clinicCount : null)}</a></p>
        </section>
      )}
      <section className="site-card price-faq">
        <h2>{p.faq}</h2>
        {page.faq.map((f, i) => (
          <details key={f.question} open={i === 0}>
            <summary>{f.question}</summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </section>
      <section className="price-related" aria-labelledby="article-more-title">
        <h2 id="article-more-title">{t.more}</h2>
        <ArticleCards list={page.related} lang={lang} />
      </section>
      <footer className="site-footer"><a href="/clinics">{p.allClinics}</a> · <a href={langHref('/prices', lang)}>{p.prices}</a> · <a href={langHref('/articles', lang)}>{t.title}</a> · <a href="/about">{p.forClinics}</a></footer>
    </main>
  )
}
