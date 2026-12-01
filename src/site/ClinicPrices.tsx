import { useEffect, useState } from 'react'

import { EstimateDetails, PriceFootnote, UnitNote, type Estimate } from './PriceHonesty'
import { getJson, type ClinicPage } from './web'

const TEXTS = {
  ru: {
    services: 'Услуги и цены', min: 'мин', full: 'Сколько стоит всё лечение',
    fullSub: 'Цена в прайсе — за одну услугу. Лечение складывается из этапов — сложили цены клиники:',
    from: (n: string) => `от ${n} сом`,
  },
  ky: {
    services: 'Кызматтар жана баалар', min: 'мүн.', full: 'Толук дарылоо канча турат',
    fullSub: 'Прайстагы баа — бир кызмат үчүн. Дарылоо бир нече этаптан турат — клиниканын бааларын кошуп чыктык:',
    from: (n: string) => `${n} сомдон баштап`,
  },
}

/**
 * Раздел «Услуги и цены» страницы клиники (/c/<код>) — отдельным файлом: страница клиники (ClinicSite) только ставит его на
 * место и даёт якорь id для навигации. Внутри — услуги с ценой «от» и «Сколько стоит всё лечение» (бэклог 2026-12-01 «Идеи с
 * сайта olio.kg»): имплант под ключ, коронка, каналы по этапам — GET /web/prices/clinic/{code}, считает сервер.
 */
export function ClinicPrices({ page: d, code, lang, id }: { page: ClinicPage; code: string | null; lang: 'ru' | 'ky'; id?: string }) {
  const t = TEXTS[lang]
  const [estimates, setEstimates] = useState<Estimate[]>([])
  useEffect(() => {
    if (!code) return
    let cancelled = false
    void getJson<Estimate[]>(`/web/prices/clinic/${encodeURIComponent(code)}`).then(({ data }) => { if (!cancelled) setEstimates(data ?? []) })
    return () => { cancelled = true }
  }, [code])
  if (!d.services.length) return null
  const price = (som: number) => t.from(new Intl.NumberFormat('ru-RU').format(som))
  return (
    <section className="site-card cs-section clinic-prices" id={id} aria-labelledby="cs-services-title">
      <h2 id="cs-services-title">{t.services}</h2>
      <ul className="site-list site-services">
        {d.services.map((s) => (
          <li key={s.name}><span><strong>{s.name}</strong><span className="hint"> ⏱ {s.durationMinutes} {t.min}</span></span>
            {s.priceSom != null && <span className="site-price"><b className="nowrap">{price(s.priceSom)}</b><UnitNote unit={s.unit} /></span>}</li>
        ))}
      </ul>
      <PriceFootnote lang={lang} />
      {estimates.length > 0 && (
        <section className="clinic-full-prices" aria-labelledby="clinic-full-title">
          <h3 id="clinic-full-title">{t.full}</h3>
          <p className="hint">{t.fullSub}</p>
          {estimates.map((e) => <EstimateDetails key={e.slug} estimate={e} lang={lang} title />)}
        </section>
      )}
    </section>
  )
}
