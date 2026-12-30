import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { matchesQuery } from '../lib/clinicSearch'
import { LineIcon } from '../layout/LineIcon'
import { waLink } from '../lib/phone'
import { waHello } from '../lib/waHello'
import { ClinicAsk } from './ClinicAsk'
import { CallButton, PlaceAddress } from './placeBits'
import { useTishContacts } from './tishContacts'
import { getJson } from './web'

type Lang = 'ru' | 'ky' | 'en'
type OtherClinic = Schemas['OtherClinicsOtherClinic']

/** Сколько карточек сразу: список города — сотни клиник, на телефоне он не должен быть бесконечным. */
const PAGE = 24

const TEXTS = {
  ru: {
    title: 'Другие стоматологии', hint: 'Выберите день и время — клиника подтвердит запись одним нажатием, а ответ и напоминание придут вам в Telegram.',
    book: 'Записаться', ask: 'Написать', call: 'Позвонить', route: 'Маршрут', more: (n: number) => `Показать ещё ${n}`,
    yours: 'Это ваша клиника?', wrong: 'Исправить или убрать карточку',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
  },
  ky: {
    title: 'Башка стоматологиялар', hint: 'Күндү жана убакытты тандаңыз — клиника бир басуу менен ырастайт, жооп жана эскертүү Telegram’га келет.',
    book: 'Жазылуу', ask: 'Жазуу', call: 'Чалуу', route: 'Жол', more: (n: number) => `Дагы ${n} көрсөтүү`,
    yours: 'Бул сиздин клиникаңызбы?', wrong: 'Карточканы оңдоо же алып салуу',
    wrongText: 'Саламатсызбы! tish.kg каталогундагы клиниканын карточкасын оңдоо же алып салуу керек. Клиниканын аты: ',
  },
  en: {
    title: 'Other dental clinics', hint: 'Pick a day and time — the clinic confirms in one tap, and you get the answer and a reminder in Telegram.',
    book: 'Book', ask: 'Message', call: 'Call', route: 'Directions', more: (n: number) => `Show ${n} more`,
    yours: 'Is this your clinic?', wrong: 'Correct or remove a listing',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
  },
}

/**
 * «Другие стоматологии» в каталоге /clinics (владелец, 2026-12-30: «сначала клиники, которые зарегистрированы, потом
 * остальные»): клиники, которых ещё нет в Tish, — название, адрес, телефон, Instagram. Без оценок и цен: их мы не знаем. Поиск и
 * город — общие со списком выше. «Записаться» — {@link ClinicAsk}: день и час выбирает пациент, клиника подтверждает по ссылке. Показ включает владелец («Платформа → Написать клиникам»); выключен — раздела нет.
 */
export function OtherClinics({ lang, query, city, onCount }: { lang: Lang; query: string; city: string; onCount?: (n: number) => void }) {
  const t = TEXTS[lang]
  const [all, setAll] = useState<OtherClinic[]>([])
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<number | null>(null)
  const tish = useTishContacts(t.wrongText)
  useEffect(() => {
    void getJson<OtherClinic[]>('/web/clinics/others').then(({ data }) => setAll(data ?? []))
  }, [])
  const found = all.filter((c) => (!city || c.city === city) && matchesQuery([c.name, c.address, c.city], query))
  const count = found.length
  useEffect(() => onCount?.(count), [onCount, count])
  if (!count) return null
  const left = Math.min(PAGE, count - limit)
  return (
    <section className="catalog-others" aria-labelledby="others-title">
      <h2 id="others-title" className="catalog-title">{t.title} <span className="catalog-count num">· {count}</span></h2>
      <p className="hint">{t.hint}</p>
      <div className={open == null ? 'site-grid' : 'site-grid is-asking'}>
        {found.slice(0, limit).map((c) => (
          <article key={c.id} className="site-card other-clinic">
            <h3 className="catalog-name">{c.name}</h3>
            <PlaceAddress address={c.address} city={c.city} route={t.route} />
            {open === c.id ? <ClinicAsk lang={lang} clinic={c} onClose={() => setOpen(null)} /> : (
              <div className="other-actions">
                {c.whatsapp && <button type="button" className="btn primary other-book" aria-label={`${t.book}: ${c.name}`} onClick={() => setOpen(c.id)}>{t.book}</button>}
                {c.whatsapp && (
                  <a className="btn" data-own-icons data-tone="wa" href={waLink(c.whatsapp, waHello(lang))} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${c.name}`}>
                    <LineIcon name="whatsapp" size={18} />{t.ask}
                  </a>
                )}
                {c.phone && <CallButton label={t.call} name={c.name} phone={c.phone} />}
                {c.instagram && <a className="btn" data-own-icons href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noopener noreferrer" aria-label={`Instagram: ${c.name}`}>Instagram</a>}
              </div>
            )}
            {/* Клиника нашла свою карточку — регистрация сразу с её названием в поиске, данные подставятся сами */}
            {open !== c.id && <a className="other-yours" href={`/start?from=catalog&find=${encodeURIComponent(c.name)}`}>{t.yours}</a>}
          </article>
        ))}
      </div>
      {left > 0 && <button type="button" className="btn others-more" onClick={() => setLimit(limit + PAGE)}>{t.more(left)}</button>}
      <p className="hint others-owner"><a href={tish.whatsapp} target="_blank" rel="noopener noreferrer">{t.wrong}</a></p>
    </section>
  )
}
