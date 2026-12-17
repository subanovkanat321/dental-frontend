import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { PriceChecklist } from '../lib/PriceChecklist'
import { checklistForTopic } from '../lib/priceChecklistKind'
import { PriceFootnote } from './PriceHonesty'
import { ReportPrice } from './ReportPrice'
import { FullPriceBox, PriceRow } from './Prices'
import { SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import { getJson } from './web'

export type ArticlePage = Schemas['ArticlePagesPage']
export type ArticleSummary = Schemas['ArticlePagesSummary']

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/** Статья из адреса /articles/<slug>; /articles — список. */
function articleSlug(path = window.location.pathname): string | null {
  return path.replace(/\/$/, '').match(/^\/articles\/([a-z0-9-]+)$/)?.[1] ?? null
}

/**
 * Статьи «Полезно знать» (/articles, ArticlePages бэкенда) — продолжение страниц цен для Google: ответ на частый вопрос
 * простыми словами, а в конце — клиники Tish с живыми ценами связанной услуги и «Записаться», частые вопросы, другие статьи.
 * Роботам тот же текст отдаёт nginx (SSI) без JS — React его заменяет. Тексты общие, без диагнозов; цены считает сервер.
 */
export function Articles() {
  const slug = articleSlug()
  return slug ? <ArticleView slug={slug} /> : <ArticleIndex />
}

function Crumbs({ title }: { title?: string }) {
  return (
    <nav className="price-crumbs hint small" aria-label="Вы здесь">
      <a href="/clinics">Клиники</a> › {title ? <><a href="/articles">Полезно знать</a> › <span>{title}</span></> : <span>Полезно знать</span>}
    </nav>
  )
}

function ArticleIndex() {
  const [list, setList] = useState<ArticleSummary[] | null | 'error'>(null)
  useEffect(() => {
    document.title = 'Полезно знать: цены на лечение зубов и что делать — статьи Tish | Tish'
    void getJson<ArticleSummary[]>('/web/articles').then(({ data }) => setList(data ?? 'error'))
  }, [])
  return (
    <main className="site-page wide prices-page tish-look">
      <SiteHeader />
      <Crumbs />
      <TishHero size="compact" pill="Статьи о лечении зубов" title={<>Полезно <span className="tl-grad">знать</span></>}
        lead={<>Простыми словами о лечении зубов — <strong>с ценами клиник Tish</strong> и записью онлайн.</>} />
      {list === null ? <Loading className="site-message" text="Загрузка…" /> : list === 'error' ? (
        <p className="site-message">Не удалось загрузить статьи — обновите страницу через минуту.</p>
      ) : <ArticleCards list={list} />}
      <footer className="site-footer"><a href="/clinics">Все клиники</a> · <a href="/prices">Цены</a></footer>
    </main>
  )
}

/** Карточки статей — список /articles и «Ещё статьи» внизу статьи. */
export function ArticleCards({ list }: { list: ArticleSummary[] }) {
  return (
    <ul className="article-cards">
      {list.map((a) => (
        <li key={a.slug}><a className="site-card article-card" href={a.url}><strong>{a.title}</strong><span className="hint">{a.description}</span></a></li>
      ))}
    </ul>
  )
}

function ArticleView({ slug }: { slug: string }) {
  const [state, setState] = useState<{ page: ArticlePage | null; status: number } | null>(null)
  useEffect(() => {
    void getJson<ArticlePage>(`/web/articles/${encodeURIComponent(slug)}`).then(({ data, status }) => setState({ page: data, status }))
  }, [slug])
  const page = state?.page
  useEffect(() => {
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    if (page) document.title = `${page.title} | Tish`
  }, [page])
  if (!state) return <main className="site-page wide prices-page tish-look"><SiteHeader /><Loading className="site-message" text="Загрузка…" /></main>
  if (!page) {
    return (
      <main className="site-page wide prices-page tish-look">
        <SiteHeader />
        <Crumbs />
        <div className="site-message">
          <p>{state.status === 404 ? 'Такой статьи нет.' : 'Не удалось загрузить статью — обновите страницу через минуту.'}</p>
          <p><a className="btn" href="/articles">Все статьи</a> <a className="btn" href="/clinics">Все клиники</a></p>
        </div>
      </main>
    )
  }
  const checklist = page.prices ? checklistForTopic(page.prices.slug) : null
  return (
    <main className="site-page wide prices-page article-page tish-look">
      <SiteHeader />
      <Crumbs title={page.title} />
      <TishHero size="compact" pill="Полезно знать" title={page.title} />
      <article className="article-body">
        {page.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
            {s.items.length > 0 && <ul>{s.items.map((i) => <li key={i}>{i}</li>)}</ul>}
          </section>
        ))}
      </article>
      {checklist && <PriceChecklist kind={checklist} />}
      {page.fullPrice && page.fullPrice.minSom != null && <FullPriceBox full={page.fullPrice} />}
      {page.prices && page.clinics.length > 0 && (
        <section className="article-clinics" aria-labelledby="article-clinics-title">
          <h2 id="article-clinics-title">Клиники Tish: {page.prices.title.toLowerCase()} — от {som(page.minSom ?? 0)} сом</h2>
          <ol className="price-list" aria-label="Клиники и цены">
            {page.clinics.map((c) => <PriceRow key={c.pageUrl} clinic={c} showCity={false} />)}
          </ol>
          <PriceFootnote />
          <ReportPrice />
          <p><a className="price-link" href={page.prices.url}>Все цены: {page.prices.title}{page.clinicCount > page.clinics.length ? ` — ${page.clinicCount} клиник` : ''} ›</a></p>
        </section>
      )}
      <section className="site-card price-faq">
        <h2>Частые вопросы</h2>
        {page.faq.map((f, i) => (
          <details key={f.question} open={i === 0}>
            <summary>{f.question}</summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </section>
      <section className="price-related" aria-labelledby="article-more-title">
        <h2 id="article-more-title">Ещё статьи</h2>
        <ArticleCards list={page.related} />
      </section>
      <footer className="site-footer"><a href="/clinics">Все клиники</a> · <a href="/prices">Цены</a> · <a href="/articles">Полезно знать</a></footer>
    </main>
  )
}
