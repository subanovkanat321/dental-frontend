import { forwardRef, lazy, Suspense, useState } from 'react'

import { Band } from './ClinicSections'
import { clinicCode, inAppBrowser, tgLink } from './web'

// «Подберите мне время» — отдельным чанком, как форма записи: нужна только тем, кто нажал
const WebTimeRequest = lazy(() => import('./TimeRequest').then((m) => ({ default: m.WebTimeRequest })))

const TEXTS = {
  ru: {
    title: 'Записаться онлайн', book: 'Записаться онлайн в Telegram', bookWeb: 'Записаться на сайте — без Telegram',
    webHint: 'Выберите услугу, врача и свободное время — клиника подтвердит запись звонком.',
    tgHint: 'Запишитесь в Telegram: бот напомнит о приёме и покажет свободное время.',
    off: 'Онлайн-записи в клинике сейчас нет: оставьте заявку — клиника подберёт удобное время и подтвердит. Или напишите.',
    pick: 'Подберите мне время', waBook: 'Записаться через WhatsApp', waText: 'Здравствуйте! Хочу записаться на приём 🦷',
    soon: 'Клиника ещё настраивается — онлайн-запись откроется скоро. Пока можно позвонить или написать.',
    how: ['Нажмите «Записаться онлайн»', 'Выберите врача, услугу и удобное время', 'Клиника подтвердит запись, бот напомнит накануне'],
    promo: 'Промокод {code} подставится при записи в боте. Скидку применяет клиника на приёме.',
    inApp: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или', openTg: 'открыть приложение Telegram',
    callHint: 'Позвоните в клинику — телефоны в разделе «Как добраться» выше.',
  },
  ky: {
    title: 'Онлайн жазылуу', book: 'Telegram аркылуу онлайн жазылуу', bookWeb: 'Сайтта жазылуу — Telegram’сыз',
    webHint: 'Кызматты, дарыгерди жана бош убакытты тандаңыз — клиника чалып ырастайт.',
    tgHint: 'Telegram аркылуу жазылыңыз: бот кабыл алуу тууралуу эскертет жана бош убакытты көрсөтөт.',
    off: 'Клиникада азыр онлайн жазылуу жок: өтүнмө калтырыңыз — клиника ыңгайлуу убакыт тандап, ырастайт. Же жазыңыз.',
    pick: 'Мага убакыт тандап бериңиз', waBook: 'WhatsApp аркылуу жазылуу', waText: 'Саламатсызбы! Кабыл алууга жазылгым келет 🦷',
    soon: 'Клиника азыр даярдалып жатат — онлайн жазылуу жакында ачылат. Азырынча чалсаңыз же жазсаңыз болот.',
    how: ['«Онлайн жазылуу» баскычын басыңыз', 'Дарыгерди, кызматты жана ыңгайлуу убакытты тандаңыз', 'Клиника ырастайт, бот бир күн мурун эскертет'],
    promo: '{code} промокоду боттогу жазылууда өзү коюлат. Арзандатууну клиника кабыл алууда колдонот.',
    inApp: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» басыңыз же', openTg: 'Telegram колдонмосун ачыңыз',
    callHint: 'Клиникага чалыңыз — телефондор жогоруда «Кантип жетүү» бөлүмүндө.',
  },
}

export type ClinicBookingProps = {
  lang: 'ru' | 'ky'
  /** запись на сайте без Telegram — форма WebBooking (/c/<код>#book); null — самозапись выключена */
  bookingUrl?: string | null
  /** бот клиники с промокодом и меткой канала; null — бот не настроен */
  telegramUrl?: string | null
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
  { lang, bookingUrl, telegramUrl, settingUp, phones, whatsapp, promo, onBook }, ref) {
  const t = TEXTS[lang]
  const [asking, setAsking] = useState(false)
  const online = Boolean(bookingUrl || telegramUrl)
  const wa = whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(t.waText)}` : null
  return (
    <Band id="zapis" labelledBy="cs-booking-title" bandRef={ref} className="cs-booking-band">
      <div className="cs-booking cs-glass">
      <div className="cs-booking-intro">
        <h2 id="cs-booking-title">{t.title}</h2>
        {!settingUp && online && <ol className="cs-steps">{t.how.map((step, i) => <li key={step}><span className="cs-step-n" aria-hidden="true">{i + 1}</span>{step}</li>)}</ol>}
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
          <p className="hint small">{t.tgHint}</p>
          {promo && <p className="hint">🎟 {t.promo.replace('{code}', promo)}</p>}
          <InAppHint url={telegramUrl} text={t.inApp} link={t.openTg} />
        </div>
      )}
      {!settingUp && !online && (
        <div className="cs-booking-way">
          <p>{t.off}</p>
          <div className="site-actions">
            {/* Заявка в лист ожидания клиники (не запись): клиника подберёт время и подтвердит */}
            <button type="button" className="btn primary" aria-expanded={asking} onClick={() => setAsking(!asking)}>🕑 {t.pick}</button>
            {wa && <a className="btn" data-tone="wa" href={wa} target="_blank" rel="noopener noreferrer">💬 {t.waBook}</a>}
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

/**
 * Встроенный браузер Instagram (ссылка из шапки профиля) часто не открывает t.me: подсказка
 * «⋮ → Открыть в браузере» и запасная ссылка tg://resolve с тем же start — сразу в Telegram.
 */
export function InAppHint({ url, text, link }: { url?: string | null; text: string; link: string }) {
  const tg = tgLink(url)
  if (!inAppBrowser()) return null
  return <p className="tone-wait site-inapp">{tg ? <>{text} <a href={tg}>{link}</a>.</> : text}</p>
}
