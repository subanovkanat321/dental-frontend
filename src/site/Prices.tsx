import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { RatingBadge } from './Reviews'
import { VerifiedBadge } from '../lib/VerifiedBadge'
import { reviewDate } from './reviewText'
import { SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import { pricePath } from './pricePath'
import { inlineStages } from './stageText'
import { getJson } from './web'
import { EstimateDetails, PriceFootnote, UnitNote } from './PriceHonesty'
import { PriceChecklist } from '../lib/PriceChecklist'
import { ReportPrice } from './ReportPrice'
import { checklistForTopic } from '../lib/priceChecklistKind'
import { Cheapest } from './Cheapest'

export type PricePage = Schemas['PricePagesPage']
export type PriceTopic = Schemas['PricePagesTopic']
type PriceClinic = Schemas['PricePagesClinic']

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
const clinicsText = (n: number) => `${n} ${plural(n, 'клиника', 'клиники', 'клиник')}`

/**
 * Страницы цен для Google и Яндекса (/prices, /prices/<услуга>[/<город>], PricePages бэкенда): «Удаление зуба в Бишкеке —
 * цены в 3 клиниках». Таблица клиник каталога — цена «от» из их прайса, рейтинг (от 3 оценок), «Записаться»; пояснение
 * услуги без медсоветов, частые вопросы, другие города и услуги. Роботам тот же текст отдаёт nginx (SSI) без JS — его
 * React заменяет. Цены считает сервер, фронт только показывает. Пока по-русски.
 */
export function Prices() {
  const { slug, city } = pricePath()
  return slug ? <TopicPage slug={slug} city={city} /> : <PriceIndex />
}

function PriceIndex() {
  const [topics, setTopics] = useState<PriceTopic[] | null | 'error'>(null)
  useEffect(() => {
    document.title = 'Цены на стоматологию — удаление, чистка, имплантация в клиниках Tish | Tish'
    void getJson<PriceTopic[]>('/web/prices').then(({ data }) => setTopics(data ?? 'error'))
  }, [])
  return (
    <main className="site-page wide prices-page tish-look">
      <SiteHeader />
      <Crumbs />
      <TishHero size="compact" pill="Цены клиник Tish" title={<>Цены на <span className="tl-grad">стоматологию</span></>}
        lead={<>Цены «от» из прайсов клиник в Tish — <strong>обновляются сами</strong>. Выберите услугу, сравните клиники и запишитесь онлайн.</>} />
      {topics === null ? <Loading className="site-message" text="Загрузка…" /> : topics === 'error' ? (
        <p className="site-message">Не удалось загрузить цены — обновите страницу через минуту.</p>
      ) : !topics.length ? <p className="site-message">Цены скоро появятся. <a href="/clinics">Все клиники</a></p> : (
        <ul className="price-topics">
          {topics.map((t) => (
            <li key={t.slug}>
              <a className="site-card price-topic" href={t.url}>
                <strong>{t.title}</strong>
                <span className="hint">от <b className="num">{som(t.minSom)}</b> сом · {clinicsText(t.count)}</span>
                {/* Середина цен по клиникам (медиана) — честнее, чем одно «от» */}
                {t.spread.count > 2 && t.spread.medianSom > t.minSom && <span className="hint small">обычно ≈ {som(t.spread.medianSom)} сом</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
      <footer className="site-footer"><a href="/clinics">Все клиники</a> · <a href="/articles">Полезно знать</a> · <a href="/about">Для клиник</a></footer>
    </main>
  )
}

function Crumbs({ title }: { title?: string }) {
  return (
    <nav className="price-crumbs hint small" aria-label="Вы здесь">
      <a href="/clinics">Клиники</a> › {title ? <><a href="/prices">Цены</a> › <span>{title}</span></> : <span>Цены</span>}
    </nav>
  )
}

function TopicPage({ slug, city }: { slug: string; city: string | null }) {
  const [state, setState] = useState<{ page: PricePage | null; status: number } | null>(null)
  useEffect(() => {
    const query = city ? `?city=${encodeURIComponent(city)}` : ''
    void getJson<PricePage>(`/web/prices/${encodeURIComponent(slug)}${query}`).then(({ data, status }) => setState({ page: data, status }))
  }, [slug, city])
  const page = state?.page
  useEffect(() => {
    // Как <title> от nginx (SeoController): поисковик видит одно и то же до и после JS
    if (page) document.title = `${page.h1} | Tish`
  }, [page])
  if (!state) return <main className="site-page wide prices-page tish-look"><SiteHeader /><Loading className="site-message" text="Загрузка…" /></main>
  if (!page) {
    return (
      <main className="site-page wide prices-page tish-look">
        <SiteHeader />
        <Crumbs />
        <div className="site-message">
          <p>{state.status === 404 ? 'Цен на эту услугу пока нет.' : 'Не удалось загрузить цены — обновите страницу через минуту.'}</p>
          <p><a className="btn" href="/prices">Все цены</a> <a className="btn" href="/clinics">Все клиники</a></p>
        </div>
      </main>
    )
  }
  return (
    <main className="site-page wide prices-page tish-look">
      <SiteHeader />
      <Crumbs title={page.title} />
      <TishHero size="compact" pill="Цены из прайсов клиник" title={page.h1}>
        <p className="price-summary">
          <span className="site-badge ok">{page.minSom === page.maxSom ? `от ${som(page.minSom)} сом` : `от ${som(page.minSom)} до ${som(page.maxSom)} сом`}</span>
          <span className="hint">{clinicsText(page.clinics.length)} · цены на {reviewDate(page.updatedOn)}</span>
        </p>
      </TishHero>
      {page.cities.length > 1 && (
        <nav className="city-chips" aria-label="Город">
          <a href={`/prices/${page.slug}`} aria-current={page.city ? undefined : 'page'}>Все города</a>
          {page.cities.map((c) => (
            <a key={c.slug} href={`/prices/${page.slug}/${c.slug}`} aria-current={page.city === c.name ? 'page' : undefined}>{c.name} · {c.count}</a>
          ))}
        </nav>
      )}
      {/* «Где дешевле» (2026-12-02): самая доступная клиника и разброс цен — считает сервер по той же таблице */}
      <Cheapest spread={page.spread} what={genitiveOf(page)} where={page.where} date={page.updatedOn} lang="ru" />
      {page.fullPrice && <FullPriceBox full={page.fullPrice} />}
      <ol className="price-list" aria-label="Клиники и цены">
        {page.clinics.map((c) => <PriceRow key={c.pageUrl} clinic={c} showCity={!page.city && page.cities.length > 1} />)}
      </ol>
      <PriceFootnote />
      <ReportPrice />
      {checklistForTopic(page.slug) && <PriceChecklist kind={checklistForTopic(page.slug)!} open />}
      <div className="site-cols price-more">
        <section className="site-card price-about">
          <h2>Об услуге</h2>
          {page.intro.map((p) => <p key={p}>{p}</p>)}
        </section>
        <section className="site-card price-faq">
          <h2>Частые вопросы</h2>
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
          <h2 id="price-articles-title">Полезно знать</h2>
          <ul className="price-related-list">
            {page.articles.map((a) => <li key={a.slug}><a href={a.url}>{a.title}</a></li>)}
          </ul>
        </section>
      )}
      {page.related.length > 0 && (
        <section className="price-related" aria-labelledby="price-related-title">
          <h2 id="price-related-title">Другие цены</h2>
          <ul className="price-related-list">
            {page.related.map((r) => <li key={r.slug}><a href={r.url}>{r.title}</a></li>)}
          </ul>
        </section>
      )}
      <footer className="site-footer"><a href="/clinics">Все клиники</a> · <a href="/prices">Все цены</a> · <a href="/articles">Полезно знать</a> · <a href="/about">Для клиник</a></footer>
    </main>
  )
}

/**
 * «Сколько стоит всё лечение» над таблицей (имплантация, коронка, каналы, брекеты, зуб мудрости): цена в таблице — за одну
 * услугу, а лечение складывается из этапов. «≈ от … до …» — самая низкая и самая высокая сумма по этапам среди клиник
 * (сервер); совпали или клиника одна — одна цифра «≈ от …»; сумм нет — только этапы.
 */
export function FullPriceBox({ full }: { full: NonNullable<PricePage['fullPrice']> }) {
  return (
    <section className="site-card full-price" aria-labelledby="full-price-title">
      <h2 id="full-price-title">Сколько стоит всё лечение</h2>
      <p>Цена в таблице — за одну услугу. {full.title} складывается из этапов: <strong>{inlineStages(full.stages, ' + ')}</strong>
        {full.optional.length > 0 && <>, при необходимости — {inlineStages(full.optional, ', ')}</>}.</p>
      {full.minSom != null
        ? <p className="full-price-sum"><b className="num">≈ {fullRange(full.minSom, full.maxSom)}</b> за всё — в {full.count} {plural(full.count, 'клинике', 'клиниках', 'клиниках')} с ценами на все этапы</p>
        : <p className="hint">Цены на все этапы клиники пока не указали — уточните их при записи.</p>}
      <p className="hint small">{full.note} * {full.disclaimer}</p>
    </section>
  )
}

/** «от 63 800 сом» или «от 63 800 до 84 000 сом»: верх — только если он выше низа. */
function fullRange(min: number, max?: number | null): string {
  return max != null && max > min ? `от ${som(min)} до ${som(max)} сом` : `от ${som(min)} сом`
}

export function PriceRow({ clinic: c, showCity }: { clinic: PriceClinic; showCity: boolean }) {
  // Запись на своём сайте клиники (V439) — туда, в новой вкладке
  const book = c.bookingUrl ?? c.telegramUrl ?? c.ownBookingUrl ?? `${c.pageUrl}#book`
  const external = book.startsWith('https://t.me') || book === c.ownBookingUrl
  const where = [showCity ? c.city : null, c.address].filter(Boolean).join(', ')
  return (
    <li className="site-card price-row">
      <div className="price-row-main">
        <h2><a href={c.pageUrl}>{c.name}</a></h2>
        <RatingBadge rating={c.rating} />
        {c.verified && <p className="site-badges"><VerifiedBadge lang="ru" className="site-badge verified" /></p>}
        {where && <p className="hint small">📍 {where}</p>}
        <ul className="price-row-services">
          {c.services.map((s) => <li key={s.name}><span>{s.name}</span><span className="num">от {som(s.priceSom)} сом<UnitNote unit={s.unit} /></span></li>)}
        </ul>
        {c.estimate && <EstimateDetails estimate={c.estimate} />}
      </div>
      <div className="price-row-side">
        <p className="price-from">от <b className="num">{som(c.priceSom)}</b> сом</p>
        <a className="btn primary" href={book} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>Записаться</a>
        <a className="btn ghost small" href={c.pageUrl}>Врачи и все цены</a>
      </div>
    </li>
  )
}

/** «удаление зуба» для «Самая доступная цена на …»: из заголовка «Удаление зуба в Бишкеке — цены…» не вырезаем, а берём название услуги. */
function genitiveOf(page: PricePage): string {
  return GENITIVE[page.slug] ?? page.title.charAt(0).toLowerCase() + page.title.slice(1)
}

/** Винительный падеж там, где он отличается от названия страницы (как genitive у тем /web/prices). */
const GENITIVE: Record<string, string> = {
  'chistka-zubov': 'профессиональную чистку зубов', 'lechenie-kariesa': 'лечение кариеса и пломбу', 'implantaciya': 'имплантацию зубов',
  'koronka-na-zub': 'коронку на зуб', 'konsultaciya-stomatologa': 'консультацию стоматолога', 'detskiy-stomatolog': 'приём детского стоматолога',
  'lechenie-kanalov': 'лечение каналов зуба', 'all-on-4': 'All-on-4 и All-on-6',
}
