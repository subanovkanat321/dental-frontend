import { useState } from 'react'

import { kmText } from '../lib/catalogFilter'
import { LineIcon } from '../layout/LineIcon'
import { waLink } from '../lib/phone'
import { waHello } from '../lib/waHello'
import { ClinicAsk } from './ClinicAsk'
import type { OtherClinic, OtherRow } from './otherClinicsData'
import { CallButton, PlaceAddress } from './placeBits'
import { useTishContacts } from './tishContacts'

type Lang = 'ru' | 'ky' | 'en'

/** Сколько карточек сразу: список города — сотни клиник, на телефоне он не должен быть бесконечным. */
const PAGE = 24

const TEXTS = {
  ru: {
    title: 'Другие стоматологии', hint: 'Выберите день и время — клиника подтвердит запись одним нажатием, а ответ и напоминание придут вам в Telegram.',
    book: 'Записаться', ask: 'Написать', call: 'Позвонить', route: 'Маршрут', away: (km: string) => `${km} от вас`, more: (n: number) => `Показать ещё ${n}`,
    yours: 'Это ваша клиника?', wrong: 'Исправить или убрать карточку',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
    open: 'С открытой карты', openHint: 'У клиник «с открытой карты» известны только название и адрес — данные',
  },
  ky: {
    title: 'Башка стоматологиялар', hint: 'Күндү жана убакытты тандаңыз — клиника бир басуу менен ырастайт, жооп жана эскертүү Telegram’га келет.',
    book: 'Жазылуу', ask: 'Жазуу', call: 'Чалуу', route: 'Жол', away: (km: string) => `сизден ${km}`, more: (n: number) => `Дагы ${n} көрсөтүү`,
    yours: 'Бул сиздин клиникаңызбы?', wrong: 'Карточканы оңдоо же алып салуу',
    wrongText: 'Саламатсызбы! tish.kg каталогундагы клиниканын карточкасын оңдоо же алып салуу керек. Клиниканын аты: ',
    open: 'Ачык картадан', openHint: '«Ачык картадан» деген клиникалардын аты менен дареги гана белгилүү — маалымат',
  },
  en: {
    title: 'Other dental clinics', hint: 'Pick a day and time — the clinic confirms in one tap, and you get the answer and a reminder in Telegram.',
    book: 'Book', ask: 'Message', call: 'Call', route: 'Directions', away: (km: string) => `${km} from you`, more: (n: number) => `Show ${n} more`,
    yours: 'Is this your clinic?', wrong: 'Correct or remove a listing',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
    open: 'From the open map', openHint: 'For clinics “from the open map” only the name and address are known — data',
  },
}

/** Подпись, без которой данные OpenStreetMap показывать нельзя (лицензия ODbL); на карте она стоит своя. */
const OSM = <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>

/**
 * Карточка клиники, которой ещё нет в Tish: название, адрес, «Записаться», «Написать», «Позвонить». Без оценок и цен: их мы не
 * знаем. «Записаться» — {@link ClinicAsk}: день и час выбирает пациент, клиника подтверждает по ссылке. Одна и та же в списке и на карте.
 */
export function OtherCard({ lang, clinic: c, km, asking, onAsk, onLit }: {
  lang: Lang; clinic: OtherClinic; km?: number | null; asking: boolean; onAsk: (on: boolean) => void; onLit?: (on: boolean) => void
}) {
  const t = TEXTS[lang]
  return (
    <article className="site-card other-clinic" onPointerEnter={() => onLit?.(true)} onPointerLeave={() => onLit?.(false)}>
      <h3 className="catalog-name">{c.name}</h3>
      <PlaceAddress address={c.address} city={c.city} route={t.route} away={km == null ? null : t.away(kmText(km))} />
      {/* Без телефона, WhatsApp и Instagram (место с открытой карты) кнопок нет — и пустого ряда под них тоже */}
      {asking ? <ClinicAsk lang={lang} clinic={c} onClose={() => onAsk(false)} /> : (c.whatsapp || c.phone || c.instagram) && (
        <div className="other-actions">
          {c.whatsapp && <button type="button" className="btn primary other-book" aria-label={`${t.book}: ${c.name}`} onClick={() => onAsk(true)}>{t.book}</button>}
          {c.whatsapp && (
            <a className="btn" data-own-icons data-tone="wa" href={waLink(c.whatsapp, waHello(lang))} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${c.name}`}>
              <LineIcon name="whatsapp" size={18} />{t.ask}
            </a>
          )}
          {c.phone && <CallButton label={t.call} name={c.name} phone={c.phone} />}
          {c.instagram && <a className="btn" data-own-icons href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noopener noreferrer" aria-label={`Instagram: ${c.name}`}>Instagram</a>}
        </div>
      )}
      {/* Клиника нашла свою карточку — регистрация сразу с её названием в поиске, данные подставятся сами.
          Место с открытой карты: телефона и записи нет — только где оно; пометка тихая, подпись источника — под списком и на карте */}
      {c.open ? (
        <div className="other-foot">
          <a className="other-yours" href={`/start?from=catalog&find=${encodeURIComponent(c.name)}`}>{t.yours}</a>
          <span className="hint other-open">{t.open}</span>
        </div>
      ) : !asking && <a className="other-yours" href={`/start?from=catalog&find=${encodeURIComponent(c.name)}`}>{t.yours}</a>}
    </article>
  )
}

/**
 * «Другие стоматологии» в каталоге /clinics (владелец, 2026-12-30: «сначала клиники, которые зарегистрированы, потом
 * остальные»): клиники, которых ещё нет в Tish. Только согласившиеся: ответ клиники отмечает владелец («Платформа → Рассылка клиникам»); нет ни одной — раздела нет.
 * first — сколько карточек сразу; onLit — карточка под курсором (ключ её метки на карте рядом).
 */
export function OtherClinics({ lang, rows, first = PAGE, onLit }: { lang: Lang; rows: OtherRow[]; first?: number; onLit?: (key: string | null) => void }) {
  const t = TEXTS[lang]
  const [limit, setLimit] = useState(first)
  const [open, setOpen] = useState<number | null>(null)
  const tish = useTishContacts(t.wrongText)
  if (!rows.length) return null
  const left = Math.min(PAGE, rows.length - limit)
  return (
    <section className="catalog-others" aria-labelledby="others-title">
      <h2 id="others-title" className="catalog-title">{t.title} <span className="catalog-count num">· {rows.length}</span></h2>
      {/* Записаться можно только туда, где есть WhatsApp: у мест с открытой карты его нет */}
      {rows.some(({ c }) => c.whatsapp) && <p className="hint">{t.hint}</p>}
      <div className={open == null ? 'site-grid' : 'site-grid is-asking'}>
        {rows.slice(0, limit).map(({ c, km }) => <OtherCard key={c.id} lang={lang} clinic={c} km={km} asking={open === c.id} onAsk={(on) => setOpen(on ? c.id : null)}
          onLit={onLit && ((on) => onLit(on ? `o${c.id}` : null))} />)}
      </div>
      {left > 0 && <button type="button" className="btn others-more" onClick={() => setLimit(limit + PAGE)}>{t.more(left)}</button>}
      {rows.some(({ c }) => c.open) && <p className="hint others-osm">{t.openHint} {OSM}.</p>}
      <p className="hint others-owner"><a href={tish.whatsapp} target="_blank" rel="noopener noreferrer">{t.wrong}</a></p>
    </section>
  )
}
