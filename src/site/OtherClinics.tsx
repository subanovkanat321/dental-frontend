import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { matchesQuery, withCity } from '../lib/clinicSearch'
import { LineIcon } from '../layout/LineIcon'
import { formatPhone, waLink } from '../lib/phone'
import { matches } from '../lib/useMedia'
import { waRequest } from '../lib/waHello'
import { useTishContacts } from './tishContacts'
import { getJson } from './web'

type Lang = 'ru' | 'ky' | 'en'
type OtherClinic = Schemas['OtherClinicsOtherClinic']

/** Сколько карточек сразу: список города — сотни клиник, на телефоне он не должен быть бесконечным. */
const PAGE = 24

const TEXTS = {
  ru: {
    title: 'Другие стоматологии', hint: 'Онлайн-записи у них пока нет. Напишите в WhatsApp — сообщение уже готово — или позвоните.',
    ask: 'Написать в WhatsApp', call: 'Позвонить', route: 'Маршрут', more: (n: number) => `Показать ещё ${n}`,
    form: (name: string) => `Записаться: ${name}`, what: 'Что нужно?', when: 'Когда удобно?', name: 'Как вас зовут', send: 'Открыть WhatsApp', cancel: 'Отмена',
    note: 'Откроется WhatsApp с готовым сообщением — нажмите «Отправить». Вы записаны, когда клиника ответит и подтвердит время.',
    whats: ['Болит зуб', 'Осмотр', 'Чистка', 'Лечение', 'Коронка или имплант', 'Брекеты', 'Приём ребёнка'],
    days: ['сегодня', 'завтра', 'на этой неделе'], parts: ['утром', 'днём', 'вечером'],
    yours: 'Это ваша клиника?', join: 'Подключить онлайн-запись бесплатно', wrong: 'Исправить или убрать карточку',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
  },
  ky: {
    title: 'Башка стоматологиялар', hint: 'Аларда азырынча онлайн жазылуу жок. WhatsApp’ка жазыңыз — билдирүү даяр — же чалыңыз.',
    ask: 'WhatsApp’ка жазуу', call: 'Чалуу', route: 'Жол', more: (n: number) => `Дагы ${n} көрсөтүү`,
    form: (name: string) => `Жазылуу: ${name}`, what: 'Эмне керек?', when: 'Качан ыңгайлуу?', name: 'Атыңыз', send: 'WhatsApp’ты ачуу', cancel: 'Жокко чыгаруу',
    note: 'Даяр билдирүү менен WhatsApp ачылат — «Жөнөтүү» баскычын басыңыз. Клиника жооп берип, убакытты ырастаганда жазылдыңыз.',
    whats: ['Тиш ооруп жатат', 'Кароо', 'Тазалоо', 'Дарылоо', 'Коронка же имплант', 'Брекет', 'Баланы кабыл алуу'],
    days: ['бүгүн', 'эртең', 'ушул жумада'], parts: ['эртең менен', 'түштө', 'кечинде'],
    yours: 'Бул сиздин клиникаңызбы?', join: 'Онлайн жазылууну акысыз кошуу', wrong: 'Карточканы оңдоо же алып салуу',
    wrongText: 'Саламатсызбы! tish.kg каталогундагы клиниканын карточкасын оңдоо же алып салуу керек. Клиниканын аты: ',
  },
  en: {
    title: 'Other dental clinics', hint: 'They don’t have online booking yet. Message them on WhatsApp — the text is ready — or call.',
    ask: 'Message on WhatsApp', call: 'Call', route: 'Directions', more: (n: number) => `Show ${n} more`,
    form: (name: string) => `Book: ${name}`, what: 'What do you need?', when: 'When suits you?', name: 'Your name', send: 'Open WhatsApp', cancel: 'Cancel',
    note: 'WhatsApp opens with a ready message (in Russian) — tap Send. You’re booked once the clinic replies and confirms the time.',
    whats: ['Toothache', 'Check-up', 'Cleaning', 'Treatment', 'Crown or implant', 'Braces', 'Child’s visit'],
    days: ['today', 'tomorrow', 'this week'], parts: ['morning', 'afternoon', 'evening'],
    yours: 'Is this your clinic?', join: 'Add online booking for free', wrong: 'Correct or remove a listing',
    wrongText: 'Здравствуйте! Нужно исправить или убрать карточку клиники в каталоге tish.kg. Название клиники: ',
  },
}

/**
 * «Другие стоматологии» в каталоге /clinics (владелец, 2026-12-30: «сначала клиники, которые зарегистрированы, потом
 * остальные»): клиники, которых ещё нет в Tish, — название, адрес, телефон, Instagram. Без оценок и цен: их мы не знаем. Поиск и
 * город — общие со списком выше. Показ включает владелец («Платформа → Написать клиникам»); выключен — раздела нет.
 */
export function OtherClinics({ lang, query, city, onCount }: { lang: Lang; query: string; city: string; onCount?: (n: number) => void }) {
  const t = TEXTS[lang]
  const [all, setAll] = useState<OtherClinic[]>([])
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<OtherClinic | null>(null)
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
      <div className="site-grid">
        {found.slice(0, limit).map((c) => {
          const key = `${c.name}|${c.address}|${c.phone}`
          return (
            <article key={key} className="site-card other-clinic">
              <h3 className="catalog-name">{c.name}</h3>
              <p>📍 {withCity(c.address, c.city)} · <a href={`https://2gis.kg/search/${encodeURIComponent(withCity(c.address, c.city))}`} target="_blank" rel="noopener noreferrer">{t.route}</a></p>
              {open === c ? <Ask lang={lang} clinic={c} onClose={() => setOpen(null)} /> : (
                <div className="other-actions">
                  {c.whatsapp && <button type="button" className="btn" data-own-icons data-tone="wa" onClick={() => setOpen(c)}><LineIcon name="whatsapp" size={18} />{t.ask}</button>}
                  {c.phone && <Call label={t.call} name={c.name} phone={c.phone} />}
                  {c.instagram && <a className="btn" data-own-icons href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noopener noreferrer" aria-label={`Instagram: ${c.name}`}>Instagram</a>}
                </div>
              )}
            </article>
          )
        })}
      </div>
      {left > 0 && <button type="button" className="btn others-more" onClick={() => setLimit(limit + PAGE)}>{t.more(left)}</button>}
      <p className="hint others-owner">{t.yours} <a href="/start">{t.join}</a> · <a href={tish.whatsapp} target="_blank" rel="noopener noreferrer">{t.wrong}</a></p>
    </section>
  )
}

/**
 * «Позвонить» — номера на карточке нет (владелец, 2026-12-30: «номер не будем показывать, просто позвонить или написать»). На
 * телефоне нажатие открывает набор; с компьютера не позвонить — после нажатия кнопка покажет номер.
 */
function Call({ label, name, phone }: { label: string; name: string; phone: string }) {
  const [shown, setShown] = useState(false)
  return (
    <a className="btn" data-own-icons data-tone="info" href={`tel:+${phone}`} aria-label={`${shown ? formatPhone(phone) : label}: ${name}`}
      onClick={() => setShown(matches('(hover: hover) and (pointer: fine)'))}>
      <LineIcon name="phone" size={18} />{shown ? <span className="num nowrap">{formatPhone(phone)}</span> : label}
    </a>
  )
}

/** Что нужно и когда удобно — нажатиями; имя — по желанию. На сервер ничего не уходит: только текст в ссылке WhatsApp. */
function Ask({ lang, clinic: c, onClose }: { lang: Lang; clinic: OtherClinic; onClose: () => void }) {
  const t = TEXTS[lang]
  const [what, setWhat] = useState<number | null>(null)
  const [day, setDay] = useState<number | null>(null)
  const [part, setPart] = useState<number | null>(null)
  const [name, setName] = useState('')
  // Сообщение читает клиника: с английской страницы — по-русски
  const w = TEXTS[lang === 'en' ? 'ru' : lang]
  const when = [day != null && w.days[day], part != null && w.parts[part]].filter(Boolean).join(', ')
  const text = waRequest(lang, { name, what: what == null ? null : w.whats[what]!.toLowerCase(), when })
  const chips = (label: string, list: string[], value: number | null, set: (n: number | null) => void) => (
    <div className="city-chips" role="group" aria-label={label}>
      {list.map((x, i) => <button key={x} type="button" aria-pressed={value === i} onClick={() => set(value === i ? null : i)}>{x}</button>)}
    </div>
  )
  return (
    <div className="other-ask" role="group" aria-label={t.form(c.name)}>
      <strong>{t.what}</strong>
      {chips(t.what, t.whats, what, setWhat)}
      <strong>{t.when}</strong>
      {chips(t.when, t.days, day, setDay)}
      {chips(t.when, t.parts, part, setPart)}
      <label className="field"><span>{t.name}</span><input value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
      <a className="btn primary" data-own-icons href={waLink(c.whatsapp!, text)} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={18} />{t.send}</a>
      <p className="hint small">{t.note}</p>
      <button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button>
    </div>
  )
}
