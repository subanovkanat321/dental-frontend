import { useState, type CSSProperties } from 'react'

import { LOGO_TOOTH } from '../lib/logo'
import { HomeStats } from './HomeStats'
import { TelegramPerks } from './TelegramPerks'
import type { SiteLang } from './web'

const TEXTS = {
  ru: {
    title: 'Как записаться',
    steps: [
      ['Найдите клинику', 'По названию, врачу или адресу — рядом с домом или работой.'],
      ['Выберите врача и время', 'Показываем только свободные окна — без звонков и ожидания на линии.'],
      ['Подтвердите запись', 'Оставьте имя и телефон — клиника сразу увидит запись. В Telegram бот ещё и напомнит о приёме.'],
    ],
    doctor: 'Врач-стоматолог', days: ['Пн', 'Вт', 'Ср', 'Чт'], free: 'Свободно сегодня', example: 'Пример', label: 'Пример записи: выберите день и время', book: 'Записаться',
    floats: ['🔔 Напомним накануне вечером', '✅ Клиника подтвердила запись', '📄 Отчёт о зубах — PDF от врача'],
    ticker: ['🔔 Напомним о приёме', '🔁 Перенос в один тап', '⏰ Время раньше — сразу вам', '🦷 Зубы в 3D', '📋 План лечения с ценами',
      '📄 Отчёт о зубах от врача', '🎁 Бонусы клиник', '⭐ Оценки после приёма'],
  },
  ky: {
    title: 'Кантип жазылуу керек',
    steps: [
      ['Клиниканы табыңыз', 'Аталышы, дарыгери же дареги боюнча — үйүңүзгө же жумушуңузга жакын.'],
      ['Дарыгерди жана убакытты тандаңыз', 'Бош убакыттар гана көрсөтүлөт — чалуусуз жана күтүүсүз.'],
      ['Жазылууну ырастаңыз', 'Атыңызды жана телефонуңузду калтырыңыз — клиника жазылууну дароо көрөт. Telegram’да бот кабыл алууну эскертет.'],
    ],
    doctor: 'Тиш дарыгери', days: ['Дш', 'Шш', 'Шр', 'Бш'], free: 'Бүгүн бош', example: 'Үлгү', label: 'Жазылуу үлгүсү: күндү жана убакытты тандаңыз', book: 'Жазылуу',
    floats: ['🔔 Бир күн мурун кечинде эскертебиз', '✅ Клиника жазылууну ырастады', '📄 Тиштер боюнча отчёт — дарыгерден PDF'],
    ticker: ['🔔 Кабыл алууну эскертебиз', '🔁 Бир басуу менен жылдыруу', '⏰ Эртерээк убакыт — сизге', '🦷 Тиштер 3D-де', '📋 Баалары менен дарылоо планы',
      '📄 Дарыгерден тиштер боюнча отчёт', '🎁 Клиникалардын бонустары', '⭐ Кабыл алуудан кийинки баалар'],
  },
  en: {
    title: 'How to book',
    steps: [
      ['Find a clinic', 'By name, dentist or address — near your home or work.'],
      ['Choose a dentist and time', 'We only show free slots — no calls and no waiting on the line.'],
      ['Confirm the booking', 'Leave your name and phone — the clinic sees the booking right away. In Telegram the bot also reminds you of the visit.'],
    ],
    doctor: 'Dentist', days: ['Mon', 'Tue', 'Wed', 'Thu'], free: 'Free today', example: 'Example', label: 'Booking example: choose a day and time', book: 'Book',
    floats: ['🔔 Reminder the evening before', '✅ The clinic confirmed your visit', '📄 Teeth report — a PDF from the dentist'],
    ticker: ['🔔 Appointment reminders', '🔁 Reschedule in one tap', '⏰ Earlier time — offered to you', '🦷 Your teeth in 3D', '📋 Treatment plan with prices',
      '📄 Teeth report from the dentist', '🎁 Clinic bonuses', '⭐ Ratings after visits'],
  },
}

type Texts = (typeof TEXTS)[SiteLang]

/** «Как записаться»: три шага, пример записи (компьютер), что даёт запись через Tish и как подключить бота. */
export function HomeHow({ lang, onBook }: { lang: SiteLang; onBook: () => void }) {
  const t = TEXTS[lang]
  return (
    <section className="home-wrap home-steps reveal" aria-labelledby="home-steps-title">
      <h2 id="home-steps-title">{t.title}</h2>
      <div className="home-how">
        <ol>
          {t.steps.map(([title, text], i) => (
            <li key={title}><span className="home-step-n" aria-hidden="true">{i + 1}</span><strong>{title}</strong><span>{text}</span></li>
          ))}
        </ol>
        <BookingPreview t={t} onBook={onBook} />
      </div>
      <HomeTicker items={t.ticker} />
      <HomeStats lang={lang} />
      {/* Записался на сайте без Telegram — как подключить бота: «Поделиться номером» подтянет запись (PatientPhoneLink) */}
      <TelegramPerks lang={lang} compact className="home-tg-perks" />
    </section>
  )
}

/** Время в примере — вымышленные окна, не данные врача; у каждого дня свои. */
const PREVIEW_TIMES = [
  ['09:00', '10:30', '12:00', '14:30', '16:00', '17:30'],
  ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00'],
  ['10:00', '11:30', '13:00', '15:00', '16:30', '18:00'],
  ['09:00', '09:30', '11:30', '13:30', '15:00', '16:30'],
]

/**
 * Пример записи: день и время можно выбрать, как в настоящей, а «Записаться» ведёт к списку клиник — врач тут вымышленный,
 * поэтому в углу метка «Пример».
 */
function BookingPreview({ t, onBook }: { t: Texts; onBook: () => void }) {
  const [day, setDay] = useState(1)
  const [time, setTime] = useState(3)
  return (
    <div className="home-preview">
      <div className="home-preview-card" role="group" aria-label={t.label}>
        <span className="home-preview-example">{t.example}</span>
        <div className="home-preview-doc">
          <span className="home-avatar small" aria-hidden="true">Д</span>
          <span><strong>{t.doctor}</strong><span>{t.free}</span></span>
        </div>
        <div className="home-preview-days">
          {t.days.map((d, i) => (
            <button key={d} type="button" aria-pressed={day === i} className={day === i ? 'on' : undefined}
              onClick={() => { setDay(i); setTime(-1) }}><small>{d}</small>{i + 8}</button>
          ))}
        </div>
        <div className="home-preview-times">
          {(PREVIEW_TIMES[day] ?? []).map((x, i) => (
            <button key={x} type="button" aria-pressed={time === i} className={time === i ? 'on' : undefined} onClick={() => setTime(i)}>{x}</button>
          ))}
        </div>
        <button type="button" className="home-preview-btn" onClick={onBook}>{t.book}</button>
      </div>
      <img className="home-preview-tooth" src={LOGO_TOOTH} alt="" width={92} height={130} loading="lazy" />
      {/* Плашки того, что пациент получит после записи, — мягко парят вокруг примера */}
      <ul className="home-floats" aria-hidden="true">
        {t.floats.map((f, i) => <li key={f} style={{ '--i': i } as CSSProperties}>{f}</li>)}
      </ul>
    </div>
  )
}

/**
 * Бегущая строка: что даёт запись через Tish (те же пункты, что в TelegramPerks). Список дважды — лента бесшовная; второй — только
 * для глаз. «Уменьшить движение» — стоит и переносится (home.css).
 */
function HomeTicker({ items }: { items: readonly string[] }) {
  return (
    <div className="home-ticker">
      <ul className="home-ticker-track">
        {items.map((x) => <li key={x}>{x}</li>)}
        {items.map((x) => <li key={`2-${x}`} aria-hidden="true">{x}</li>)}
      </ul>
    </div>
  )
}
