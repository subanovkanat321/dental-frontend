import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { withCity } from '../lib/clinicSearch'
import { nearestPerClinic } from '../lib/freeToday'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { getJson, shortName } from './web'
import { ToothacheTips } from '../lib/ToothacheTips'
import './freeToday.css'

/** Окно «Свободно сегодня» (GET /web/free-today): время, клиника, врач, осмотр и ссылка на запись с выбранным временем. */
export type FreeWindow = Schemas['FreeTodayWindow']

const TEXTS = {
  ru: {
    title: 'Болит зуб? Свободно сегодня', sub: 'Ближайшее время на осмотр в клиниках Tish — запишитесь за минуту, без звонков.',
    today: 'Сегодня', tomorrow: 'Завтра', book: 'Записаться', min: 'мин', from: (n: string) => `от ${n} сом`, list: 'Свободное время',
  },
  ky: {
    title: 'Тиш ооруйбу? Бүгүн бош убакыт', sub: 'Tish клиникаларында кароого жакынкы убакыт — чалбай эле бир мүнөттө жазылыңыз.',
    today: 'Бүгүн', tomorrow: 'Эртең', book: 'Жазылуу', min: 'мүн', from: (n: string) => `${n} сомдон баштап`, list: 'Бош убакыт',
  },
  en: {
    title: 'Toothache? Free today', sub: 'The nearest check-up times at Tish clinics — book in a minute, no calls.',
    today: 'Today', tomorrow: 'Tomorrow', book: 'Book', min: 'min', from: (n: string) => `from ${n} som`, list: 'Free times',
  },
}

/**
 * «Болит зуб? Свободно сегодня» над каталогом /clinics: ближайшее время на осмотр сегодня и завтра во всех клиниках
 * с открытой записью (сервер: до 12 окон, не больше двух на клинику; показываем одно ближайшее на клинику и до шести — nearestPerClinic). Кнопка — запись на сайте клиники сразу на это
 * время (/c/<код>?service=&doctor=&at=#book): остаются имя и телефон. Пусто, не загрузилось или грузится — блока нет:
 * он не должен мешать каталогу.
 */
export function FreeToday({ lang, city }: { lang: 'ru' | 'ky' | 'en'; city: string }) {
  const t = TEXTS[lang]
  const [windows, setWindows] = useState<FreeWindow[]>([])
  useEffect(() => {
    let cancelled = false
    void getJson<FreeWindow[]>(city ? `/web/free-today?city=${encodeURIComponent(city)}` : '/web/free-today')
      .then(({ data }) => { if (!cancelled) setWindows(nearestPerClinic(data ?? [])) })
    return () => { cancelled = true }
  }, [city])
  if (!windows.length) return null
  const today = todayIn()
  const dayWord = (at: string) => {
    const date = dateOf(at)
    return date === today ? t.today : date === addDays(today, 1) ? t.tomorrow : date.split('-').reverse().slice(0, 2).join('.')
  }
  return (
    <section className="free-today" aria-labelledby="free-today-title">
      <div className="free-today-head">
        <h2 id="free-today-title"><LineIcon name="tooth" size={22} />{t.title}</h2>
        <p>{t.sub}</p>
      </div>
      <ul className="free-today-list" aria-label={t.list}>
        {windows.map((w) => (
          <li key={w.bookingUrl} className="free-slot">
            <p className="free-slot-when"><span>{dayWord(w.startAt)}</span> <strong className="num">{timeOf(w.startAt)}</strong></p>
            <p className="free-slot-clinic"><a href={`/c/${encodeURIComponent(w.clinicCode)}`}>{w.clinicName}</a></p>
            <p className="free-slot-meta has-icon"><LineIcon name="user" size={16} />{shortName(w.doctorName)}</p>
            <p className="free-slot-meta">{w.serviceName} · <span className="num">{w.durationMinutes} {t.min}</span>
              {w.priceSom != null && <> · <span className="num">{t.from(new Intl.NumberFormat('ru-RU').format(w.priceSom))}</span></>}</p>
            {(w.address || w.city) && <p className="free-slot-meta has-icon"><LineIcon name="pin" size={16} />{withCity(w.address, w.city)}</p>}
            <a className="btn primary" href={w.bookingUrl}
              aria-label={`${t.book}: ${dayWord(w.startAt)} ${timeOf(w.startAt)}, ${w.clinicName}`}>{t.book}</a>
          </li>
        ))}
      </ul>
      <ToothacheTips lang={lang} />
    </section>
  )
}
