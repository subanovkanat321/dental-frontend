import { forwardRef, lazy, Suspense, useState } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { Band } from './ClinicSections'
import { InAppHint } from './InAppHint'
import { TelegramPerks } from './TelegramPerks'
import { clinicCode } from './web'
import { waLink } from '../lib/phone'

// «Подберите мне время» — отдельным чанком, как форма записи: нужна только тем, кто нажал
const WebTimeRequest = lazy(() => import('./TimeRequest').then((m) => ({ default: m.WebTimeRequest })))

const TEXTS = {
  ru: {
    title: 'Записаться онлайн', book: 'Записаться онлайн в Telegram', bookWeb: 'Записаться на сайте — без Telegram',
    webHint: 'Выберите услугу, врача и свободное время — клиника подтвердит запись звонком.',
    off: 'Онлайн-записи в клинике сейчас нет: оставьте заявку — клиника подберёт удобное время и подтвердит. Или напишите.',
    pick: 'Подберите мне время', waBook: 'Записаться через WhatsApp', waText: 'Здравствуйте! Пишу с tish.kg. Хочу записаться на приём 🦷',
    soon: 'Клиника ещё настраивается — онлайн-запись откроется скоро. Пока можно позвонить или написать.',
    how: ['Нажмите «Записаться онлайн»', 'Выберите врача, услугу и удобное время', 'Клиника подтвердит запись, бот напомнит накануне'],
    promo: 'Промокод {code} подставится при записи в боте. Скидку применяет клиника на приёме.',
    inApp: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или', openTg: 'открыть приложение Telegram',
    callHint: 'Позвоните в клинику — телефоны в разделе «Как добраться» выше.',
    site: 'Записаться на сайте клиники', siteHint: 'Онлайн-запись клиники — на её сайте: откроется в новой вкладке.',
  },
  ky: {
    title: 'Онлайн жазылуу', book: 'Telegram аркылуу онлайн жазылуу', bookWeb: 'Сайтта жазылуу — Telegram’сыз',
    webHint: 'Кызматты, дарыгерди жана бош убакытты тандаңыз — клиника чалып ырастайт.',
    off: 'Клиникада азыр онлайн жазылуу жок: өтүнмө калтырыңыз — клиника ыңгайлуу убакыт тандап, ырастайт. Же жазыңыз.',
    pick: 'Мага убакыт тандап бериңиз', waBook: 'WhatsApp аркылуу жазылуу', waText: 'Саламатсызбы! tish.kg сайтынан жазып жатам. Кабыл алууга жазылгым келет 🦷',
    soon: 'Клиника азыр даярдалып жатат — онлайн жазылуу жакында ачылат. Азырынча чалсаңыз же жазсаңыз болот.',
    how: ['«Онлайн жазылуу» баскычын басыңыз', 'Дарыгерди, кызматты жана ыңгайлуу убакытты тандаңыз', 'Клиника ырастайт, бот бир күн мурун эскертет'],
    promo: '{code} промокоду боттогу жазылууда өзү коюлат. Арзандатууну клиника кабыл алууда колдонот.',
    inApp: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» басыңыз же', openTg: 'Telegram колдонмосун ачыңыз',
    callHint: 'Клиникага чалыңыз — телефондор жогоруда «Кантип жетүү» бөлүмүндө.',
    site: 'Клиниканын сайтында жазылуу', siteHint: 'Клиниканын онлайн жазылуусу — өз сайтында: жаңы өтмөктө ачылат.',
  },
  en: {
    title: 'Book online', book: 'Book online in Telegram', bookWeb: 'Book on the site — no Telegram needed',
    webHint: 'Choose a service, a dentist and a free time — the clinic will call to confirm.',
    off: 'The clinic doesn’t take online bookings right now: leave a request — the clinic will find a time and confirm. Or send a message.',
    // Сообщение в WhatsApp читает администратор клиники — по-русски
    pick: 'Find me a time', waBook: 'Book via WhatsApp', waText: 'Здравствуйте! Пишу с tish.kg. Хочу записаться на приём 🦷',
    soon: 'The clinic is still setting up — online booking opens soon. For now you can call or send a message.',
    how: ['Tap “Book online”', 'Choose a dentist, a service and a convenient time', 'The clinic confirms, and the bot reminds you the day before'],
    promo: 'Promo code {code} is applied when you book in the bot. The clinic gives the discount at the visit.',
    inApp: 'Opened from Instagram? If Telegram doesn’t open, tap ⋮ at the top → “Open in browser” or', openTg: 'open the Telegram app',
    callHint: 'Call the clinic — phone numbers are in “How to get there” above.',
    site: 'Book on the clinic’s site', siteHint: 'The clinic takes online bookings on its own site — it opens in a new tab.',
  },
}

export type ClinicBookingProps = {
  lang: 'ru' | 'ky' | 'en'
  /** запись на сайте без Telegram — форма WebBooking (/c/<код>#book); null — самозапись выключена */
  bookingUrl?: string | null
  /** бот клиники с промокодом и меткой канала; null — бот не настроен */
  telegramUrl?: string | null
  /** запись на своём сайте клиники (V439) с меткой Tish — когда формы и бота Tish нет */
  ownBookingUrl?: string | null
  settingUp: boolean
  phones?: string[] | null
  whatsapp?: string | null
  promo?: string | null
  onBook: () => void
}

/**
 * Блок «Записаться онлайн» внизу страницы клиники: форма на сайте (WebBooking — по кнопке, отдельным экраном #book),
 * запись в Telegram с объяснением, зачем бот, и запасной путь, если самозапись у клиники выключена: «Записаться через
 * WhatsApp» и «Подберите мне время». Отдельным файлом: страница клиники только ставит его на место.
 */
export const ClinicBooking = forwardRef<HTMLElement, ClinicBookingProps>(function ClinicBooking(
  { lang, bookingUrl, telegramUrl, ownBookingUrl, settingUp, phones, whatsapp, promo, onBook }, ref) {
  const t = TEXTS[lang]
  const [asking, setAsking] = useState(false)
  const own = !bookingUrl && !telegramUrl ? ownBookingUrl : null
  const online = Boolean(bookingUrl || telegramUrl || own)
  const wa = whatsapp ? waLink(whatsapp, t.waText) : null
  return (
    <Band id="zapis" labelledBy="cs-booking-title" bandRef={ref} className="cs-booking-band">
      <div className="cs-booking cs-glass">
      <div className="cs-booking-intro">
        <h2 id="cs-booking-title">{t.title}</h2>
        {!settingUp && online && !own && <ol className="cs-steps">{t.how.map((step, i) => <li key={step}><span className="cs-step-n" aria-hidden="true">{i + 1}</span>{step}</li>)}</ol>}
      </div>
      <div className="cs-booking-ways">
      {settingUp && <p>🛠 {t.soon}</p>}
      {!settingUp && bookingUrl && (
        <div className="cs-booking-way">
          <button type="button" className="btn primary" onClick={onBook}>🌐 {t.bookWeb}</button>
          <p className="hint small">{t.webHint}</p>
        </div>
      )}
      {!settingUp && telegramUrl && (
        <div className="cs-booking-way">
          <a className={bookingUrl ? 'btn' : 'btn primary'} href={telegramUrl} target="_blank" rel="noopener noreferrer">📲 {t.book}</a>
          <TelegramPerks lang={lang} compact href={null} className="tg-perks-plain" />
          {promo && <p className="hint">🎟 {t.promo.replace('{code}', promo)}</p>}
          <InAppHint url={telegramUrl} text={t.inApp} link={t.openTg} />
        </div>
      )}
      {!settingUp && own && (
        <div className="cs-booking-way">
          <a className="btn primary" href={own} target="_blank" rel="noopener">🌐 {t.site}</a>
          <p className="hint small">{t.siteHint}</p>
        </div>
      )}
      {!settingUp && !online && (
        <div className="cs-booking-way">
          <p>{t.off}</p>
          <div className="site-actions">
            {/* Заявка в лист ожидания клиники (не запись): клиника подберёт время и подтвердит */}
            <button type="button" className="btn primary" aria-expanded={asking} onClick={() => setAsking(!asking)}><LineIcon name="clock" size={18} />{t.pick}</button>
            {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={18} />{t.waBook}</a>}
          </div>
          {asking && <Suspense fallback={null}><WebTimeRequest code={clinicCode()} lang={lang} /></Suspense>}
        </div>
      )}
      {(settingUp || !online) && !wa && phones?.length ? <p className="hint">{t.callHint}</p> : null}
      </div>
      </div>
    </Band>
  )
})
