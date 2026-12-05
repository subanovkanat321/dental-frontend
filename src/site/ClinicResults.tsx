import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { getJson } from './web'

type Results = Schemas['PublicResultsControllerResults']
type Lang = 'ru' | 'ky' | 'en'

const fmt = (lang: Lang) => (n: number) => new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'ru-RU').format(n)

const TEXTS = {
  ru: {
    title: 'Результаты клиник в Tish',
    lead: (days: number, clinics?: number) => `За последние ${days} дней${clinics ? ` · ${clinics} клиник` : ''}. Только суммы по всем клиникам — без имён пациентов.`,
    returned: 'пациентов вернули через «Позвать снова»',
    revenue: 'сом принесли вернувшиеся пациенты',
    noShow: 'п.п. меньше неявок с напоминанием, чем без',
    self: 'записей пациенты сделали сами',
    teaser: 'Скоро здесь — результаты клиник в Tish: сколько пациентов вернули, насколько меньше неявок. Показываем, когда данных хватает, чтобы по ним нельзя было узнать ни одну клинику.',
    shown: 'Клиники, которые разрешили показать свои результаты',
    clinicReturned: (n: string) => `вернули ${n} пац.`,
    clinicSelf: (n: number) => `${n}% записей — сами`,
    clinicNoShow: (n: number) => `неявок меньше на ${n} п.п.`,
    how: 'Как считаем: «вернули» — пациент пришёл в течение 30 дней после приглашения; неявки сравниваем у записей с напоминанием и без; числа меньше порога не показываем.',
  },
  ky: {
    title: 'Tish\'теги клиникалардын натыйжалары',
    lead: (days: number, clinics?: number) => `Акыркы ${days} күндө${clinics ? ` · ${clinics} клиника` : ''}. Бардык клиникалар боюнча жалпы сандар гана — бейтаптардын аттарысыз.`,
    returned: 'бейтап «Кайра чакыруу» аркылуу кайтты',
    revenue: 'сом кайткан бейтаптардан түштү',
    noShow: 'п.п. эскертүү менен келбей калуу азыраак',
    self: 'жазылууну бейтаптар өздөрү жасашты',
    teaser: 'Жакында бул жерде — Tish\'теги клиникалардын натыйжалары. Маалымат жетиштүү болгондо гана көрсөтөбүз, бир да клиниканы тааный албагыдай.',
    shown: 'Натыйжаларын көрсөтүүгө уруксат берген клиникалар',
    clinicReturned: (n: string) => `${n} бейтап кайтты`,
    clinicSelf: (n: number) => `${n}% — өздөрү жазылышты`,
    clinicNoShow: (n: number) => `келбей калуу ${n} п.п. азыраак`,
    how: 'Кантип эсептейбиз: «кайтты» — бейтап чакыруудан кийин 30 күндүн ичинде келди; босогодон аз сандарды көрсөтпөйбүз.',
  },
  en: {
    title: 'Clinic results with Tish',
    lead: (days: number, clinics?: number) => `Last ${days} days${clinics ? ` · ${clinics} clinics` : ''}. Totals across clinics only — no patient names.`,
    returned: 'patients brought back with “Invite again”',
    revenue: 'som paid by returning patients',
    noShow: 'pp fewer no-shows with a reminder than without',
    self: 'of bookings made by patients themselves',
    teaser: 'Coming soon: clinic results with Tish — patients brought back, fewer no-shows. We show them once there is enough data that no single clinic can be recognised.',
    shown: 'Clinics that chose to show their results',
    clinicReturned: (n: string) => `${n} patients back`,
    clinicSelf: (n: number) => `${n}% self-booked`,
    clinicNoShow: (n: number) => `${n} pp fewer no-shows`,
    how: 'How we count: “brought back” means the patient came within 30 days of an invite; numbers below the threshold are hidden.',
  },
}

/**
 * «Результаты клиник в Tish» в главе для клиник (2026-12-05): обезличенные суммы /web/results за 90 дней. Сервер
 * сам прячет числа, пока клиник и событий меньше порога (k-анонимность), — тогда здесь тизер. Ниже — только клиники,
 * которые сами включили «Показывать нашу клинику в результатах Tish» (по умолчанию выключено), и без их выручки.
 */
export function ClinicResults({ lang }: { lang: Lang }) {
  const [results, setResults] = useState<Results | null>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    void getJson<Results>('/web/results').then(({ data }) => { setResults(data); setLoaded(true) })
  }, [])
  if (!loaded) return null
  const t = TEXTS[lang]
  const n = fmt(lang)
  const r = results
  const items = [
    r?.returnedPatients ? [n(r.returnedPatients), t.returned] : null,
    r?.returnedRevenueSom ? [`~${n(r.returnedRevenueSom)}`, t.revenue] : null,
    r?.noShowReductionPoints ? [`−${r.noShowReductionPoints}`, t.noShow] : null,
    r?.selfBookedPercent ? [`${r.selfBookedPercent}%`, t.self] : null,
  ].filter((x): x is string[] => x != null)
  const shown = r?.shown ?? []
  return (
    <section className="home-wrap hc-section" aria-labelledby="hc-results">
      <div className="hc-head">
        <h2 id="hc-results">{t.title}</h2>
        {items.length > 0 && r && <p>{t.lead(r.days, r.clinics)}</p>}
      </div>
      {items.length > 0
        ? <ul className="hc-results">{items.map(([value, text]) => <li key={text}><strong>{value}</strong><span>{text}</span></li>)}</ul>
        : <p className="hc-results-teaser">{t.teaser}</p>}
      {shown.length > 0 && (
        <div className="hc-results-shown">
          <h3>{t.shown}</h3>
          <ul>
            {shown.map((c) => (
              <li key={`${c.name}-${c.city ?? ''}`}>
                <strong>{c.name}</strong>{c.city && <span className="hc-results-city">{c.city}</span>}
                <span className="hc-results-facts">
                  {[c.returnedPatients ? t.clinicReturned(n(c.returnedPatients)) : null,
                    c.selfBookedPercent ? t.clinicSelf(c.selfBookedPercent) : null,
                    c.noShowReductionPoints ? t.clinicNoShow(c.noShowReductionPoints) : null].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length > 0 && <p className="hc-results-how">{t.how}</p>}
    </section>
  )
}
