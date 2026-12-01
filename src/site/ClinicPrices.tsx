import type { ClinicPage } from './web'

const TEXTS = {
  ru: { services: 'Услуги и цены', min: 'мин', from: (n: string) => `от ${n} сом` },
  ky: { services: 'Кызматтар жана баалар', min: 'мүн.', from: (n: string) => `${n} сомдон баштап` },
}

/**
 * Раздел «Услуги и цены» страницы клиники (/c/<код>) — отдельным файлом: что в нём показывать (группы, поиск, цены «от»),
 * решает блок цен; страница клиники (ClinicSite) только ставит его на место и даёт якорь id для навигации.
 */
export function ClinicPrices({ services, lang, id }: { services: ClinicPage['services']; lang: 'ru' | 'ky'; id?: string }) {
  const t = TEXTS[lang]
  if (!services.length) return null
  const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
  return (
    <section className="site-card cs-section" id={id} aria-labelledby="cs-services-title">
      <h2 id="cs-services-title">{t.services}</h2>
      <ul className="site-list site-services">
        {services.map((s) => (
          <li key={s.name}><span><strong>{s.name}</strong><span className="hint"> ⏱ {s.durationMinutes} {t.min}</span></span>
            {s.priceSom != null && <b className="nowrap">{t.from(som(s.priceSom))}</b>}</li>
        ))}
      </ul>
    </section>
  )
}
