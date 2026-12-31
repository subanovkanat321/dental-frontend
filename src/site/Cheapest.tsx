import type { Schemas } from '../api/client'
import { reviewDate } from './reviewText'
import { fromTish } from './web'
import './picker.css'

export type PriceSpread = Schemas['PricePagesSpread']

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

const TEXTS = {
  ru: {
    title: 'Где дешевле',
    lead: (what: string, where: string) => `Самая доступная цена на ${what}${where ? ` ${where}` : ''} —`,
    from: (n: number) => `от ${som(n)} сом`,
    min: 'Ниже всего', median: 'Обычно', max: 'Выше всего',
    clinics: (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'клиника' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'клиники' : 'клиник'}`,
    note: (date: string) => `Цены клиник из их прайсов, на ${date}. Цена «от» — нижняя граница; окончательная цена — после осмотра.`,
    compare: (n: number) => (n > 1 ? `Сравнить все цены (${n}) →` : 'Таблица цен →'),
    medianHint: 'медиана: у половины клиник дешевле, у половины дороже',
  },
  ky: {
    title: 'Кайда арзан',
    lead: (what: string, where: string) => `${where ? `${where} ` : ''}${what} эң арзан баасы —`,
    from: (n: number) => `${som(n)} сомдон`,
    min: 'Эң арзан', median: 'Адатта', max: 'Эң кымбат',
    clinics: (n: number) => `${n} клиника`,
    note: (date: string) => `Баалар — клиникалардын өз прайстарынан, ${date} карата. Көрсөтүлгөн баа — эң төмөнкүсү; акыркы баа — кароодон кийин.`,
    compare: (n: number) => (n > 1 ? `Баарын салыштыруу (${n}) →` : 'Салыштыруу →'),
    medianHint: 'медиана: клиникалардын жарымында арзан, жарымында кымбат',
  },
  en: {
    title: 'Where it’s cheaper',
    lead: (what: string, where: string) => `The lowest price for ${what}${where ? ` ${where}` : ''} —`,
    from: (n: number) => `from ${new Intl.NumberFormat('en-GB').format(n)} som`,
    min: 'Lowest', median: 'Typical', max: 'Highest',
    clinics: (n: number) => `${n} ${n === 1 ? 'clinic' : 'clinics'}`,
    note: (date: string) => `Prices from the clinics’ own price lists, as of ${date}. A “from” price is the lower bound; the final price comes after a check-up.`,
    compare: (n: number) => (n > 1 ? `Compare all prices (${n}) →` : 'Price table →'),
    medianHint: 'median: half of the clinics are cheaper, half are more expensive',
  },
}

/**
 * «Где дешевле» (2026-12-02): «Самая доступная цена на лечение кариеса в Бишкеке — «Улыбка», от 2 500 сом» и полоса
 * сравнения «ниже всего / обычно (медиана) / выше всего» по клиникам. Числа считает сервер (PricePages.Spread — тот же,
 * что таблица /prices); фронт только показывает. Под ним — откуда цены и «окончательная цена — после осмотра».
 */
export function Cheapest({ spread, what, where, date, lang, compareUrl, headless, brief }: {
  spread: PriceSpread
  /** «лечение кариеса и пломбу» */
  what: string
  /** «в Бишкеке» / «Бишкекте» */
  where: string
  /** день цен, YYYY-MM-DD */
  date: string
  lang: 'ru' | 'ky' | 'en'
  /** страница цен с таблицей; нет — без ссылки */
  compareUrl?: string
  /** без заголовка «Где дешевле» (он уже есть рядом) */
  headless?: boolean
  /** одной строкой: где дешевле и ссылка на таблицу цен */
  brief?: boolean
}) {
  const t = TEXTS[lang]
  const s = spread
  // Где на полосе медиана: от минимума (0%) до максимума (100%)
  const at = s.maxSom > s.minSom ? Math.round(((s.medianSom - s.minSom) / (s.maxSom - s.minSom)) * 100) : 50
  if (brief) {
    return (
      <p className="cheapest-brief">
        {t.lead(what, where)} <a href={fromTish(s.cheapestUrl)}><strong>{s.cheapestName}</strong></a>, <b className="num">{t.from(s.minSom)}</b>
        {compareUrl && <> · <a href={compareUrl}>{t.compare(s.count)}</a></>}
      </p>
    )
  }
  return (
    <section className="cheapest" aria-label={t.title}>
      {!headless && <p className="finder-kicker">{t.title}</p>}
      <p className="cheapest-lead">
        {t.lead(what, where)} <a href={fromTish(s.cheapestUrl)}><strong>{s.cheapestName}</strong></a>, <b className="num">{t.from(s.minSom)}</b>
      </p>
      {s.count > 1 && (
        <div className="cheapest-range">
          <div className="cheapest-bar" aria-hidden="true"><span style={{ left: `${at}%` }} /></div>
          <dl>
            <div><dt>{t.min}</dt><dd className="num">{som(s.minSom)}</dd></div>
            <div title={t.medianHint}><dt>{t.median}</dt><dd className="num">{som(s.medianSom)}</dd></div>
            <div><dt>{t.max}</dt><dd className="num">{som(s.maxSom)}</dd></div>
          </dl>
          <p className="cheapest-count">{t.clinics(s.count)} · {t.medianHint}</p>
        </div>
      )}
      <p className="cheapest-note">{t.note(reviewDate(date, lang))}</p>
      {compareUrl && <a className="cheapest-more" href={compareUrl}>{t.compare(s.count)}</a>}
    </section>
  )
}
