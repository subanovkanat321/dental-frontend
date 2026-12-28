import { TISH_BOT } from '../lib/brand'
import { telegram } from '../lib/telegram'
import { LineIcon } from '../layout/LineIcon'
import { InAppHint } from './InAppHint'
import './telegramPerks.css'

type Lang = 'ru' | 'ky' | 'en'

/**
 * Что пациенту даёт бот Tish в Telegram — только то, что бот правда умеет сегодня (сверено с бэкендом 2026-12-04):
 * - напоминания: накануне в 19:00 (PatientReminders, PATIENT_REMINDER_TIME) и за 2 часа с адресом и 2ГИС (SoonReminders);
 * - «Приду» / «Нужно перенести» под напоминанием, «Моя запись»: перенести, отменить (reminder.*, mine.*);
 * - «⏰ Хочу раньше»: освободится время — бот предложит его кнопкой «Записаться» (mine.earlier, waitlist.offer);
 * - приложение: приёмы всей семьи, план лечения, оплаты и снимки во всех клиниках Tish (src/patient/app);
 * - вопрос клинике словами — ответ в этот же чат; план лечения, памятки и снимки от врача (question.*, doc.*);
 * - бонусы за визит и за подписку, подарок на день рождения — только если клиника их включила (cashback.*, birthday.*).
 * Новости клиники — только по подписке (news.offer), вход без пароля и SMS — поэтому строка «Бесплатно · …» честная.
 * «Нажмите „Поделиться номером“ — запись с сайта появится в Telegram» — тоже правда (бэкенд, PatientPhoneLink, 2026-12-04):
 * после /start бот сам предлагает кнопку «📱 Поделиться номером — подтянуть записи с сайта» тому, у кого карточки ещё нет.
 */
const TEXTS = {
  ru: {
    title: 'Подключите Telegram — так удобнее',
    lead: 'Бот Tish возьмёт заботы о записи на себя:',
    perks: [
      ['bell', 'Напомним о приёме', 'накануне вечером и за 2 часа — с адресом и картой'],
      ['repeat', 'Перенос и отмена в один тап', '«Приду», «Перенести» или «Отменить» — кнопкой, без звонков'],
      ['clock', 'Время раньше — сразу вам', 'освободится окно пораньше — бот предложит его первым'],
      ['family', 'Вся семья — в одном приложении', 'приёмы детей и родителей, план лечения, оплаты и снимки — во всех клиниках Tish'],
      ['chat', 'Клиника в одном чате', 'вопрос словами, план лечения, памятки и снимки от врача'],
      ['gift', 'Бонусы и подарки клиники', 'за визиты и подписку, ко дню рождения — если клиника их даёт'],
    ],
    short: 'Напомним о приёме · перенос в один тап · вся семья — в одном приложении',
    how: 'Откройте бота и нажмите «📱\u00a0Поделиться номером» — запись с сайта появится в Telegram, напоминания придут туда.',
    howShort: 'Записывались на сайте? В боте нажмите «📱\u00a0Поделиться номером» — запись появится в Telegram.',
    button: 'Подключить Telegram',
    note: 'Бесплатно · без пароля и SMS · новости клиники — только если захотите',
    inApp: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или',
    openTg: 'открыть приложение Telegram',
  },
  ky: {
    title: 'Telegram’га кошулуңуз — ыңгайлуураак',
    lead: 'Tish боту жазылуу түйшүгүн өзүнө алат:',
    perks: [
      ['bell', 'Кабыл алууну эскертебиз', 'бир күн мурун кечинде жана 2 саат калганда — дареги жана картасы менен'],
      ['repeat', 'Бир басуу менен жылдыруу', '«Келем», «Жылдыруу» же «Жокко чыгаруу» — баскыч менен, чалуусуз'],
      ['clock', 'Эртерээк убакыт — сизге', 'эртерээк убакыт бошосо — бот биринчи сизге сунуштайт'],
      ['family', 'Бүт үй-бүлө — бир колдонмодо', 'балдардын жана ата-эненин кабыл алуулары, дарылоо планы, төлөмдөр жана сүрөттөр — Tish клиникаларынын баарында'],
      ['chat', 'Клиника бир чатта', 'сөз менен суроо, дарылоо планы, дарыгерден эскертмелер жана сүрөттөр'],
      ['gift', 'Клиниканын бонустары жана белектери', 'кабыл алуу жана жазылуу үчүн, туулган күнгө — клиника берсе'],
    ],
    short: 'Эскертебиз · бир басуу менен жылдыруу · бүт үй-бүлө — бир колдонмодо',
    how: 'Ботту ачып, «📱\u00a0Номерди бөлүшүү» баскычын басыңыз — сайттагы жазылуу Telegram’да пайда болот, эскертмелер ошол жакка келет.',
    howShort: 'Сайтта жазылдыңызбы? Ботто «📱\u00a0Номерди бөлүшүү» басыңыз — жазылуу Telegram’да пайда болот.',
    button: 'Telegram’га кошулуу',
    note: 'Акысыз · сырсөз жана SMS жок · клиниканын жаңылыктары — каалаганда гана',
    inApp: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» басыңыз же',
    openTg: 'Telegram колдонмосун ачыңыз',
  },
  en: {
    title: 'Connect Telegram — it’s easier',
    lead: 'The Tish bot takes care of your appointment:',
    perks: [
      ['bell', 'Appointment reminders', 'the evening before and 2 hours ahead — with the address and map'],
      ['repeat', 'Reschedule or cancel in one tap', '“I’ll come”, “Reschedule” or “Cancel” — a button, no calls'],
      ['clock', 'Earlier time — offered to you first', 'if an earlier slot opens up, the bot offers it to you first'],
      ['family', 'The whole family in one app', 'visits of your children and parents, treatment plan, payments and X-rays — at all Tish clinics'],
      ['chat', 'The clinic in one chat', 'ask questions, get your treatment plan, care tips and X-rays from the dentist'],
      ['gift', 'Clinic bonuses and gifts', 'for visits and subscribing, on your birthday — if the clinic offers them'],
    ],
    short: 'Reminders · reschedule in one tap · the whole family in one app',
    how: 'Open the bot and tap “📱\u00a0Share phone number” — your booking from the site will appear in Telegram, and reminders will come there.',
    howShort: 'Booked on the site? In the bot, tap “📱\u00a0Share phone number” — the booking will appear in Telegram.',
    button: 'Connect Telegram',
    note: 'Free · no password or SMS · clinic news only if you want it',
    inApp: 'Opened from Instagram? If Telegram doesn’t open, tap ⋮ at the top → “Open in browser” or',
    openTg: 'open the Telegram app',
  },
} as const

/**
 * «Подключите Telegram — так удобнее» для пациента, который записался или смотрит записи без Telegram: что даст бот
 * (строки со значками), как подключить («нажмите „Поделиться номером“») и кнопка в бота. Полный вид — экран «Заявка
 * отправлена» и /my; `compact` — одна строка (и кнопка), где тесно: страница клиники рядом с записью, каталог /clinics,
 * главная tish.kg.
 *
 * Кнопка ведёт по ссылке клиники `t.me/<бот>?start=c_<код>` (если она есть) или в общий бот: после /start бот предложит
 * «📱 Поделиться номером — подтянуть записи с сайта»; номер подтверждает Telegram, и сервер привяжет карточку с сайта
 * (`PatientService.linkByPhoneEverywhere` — правилом `linkByPhone` в каждой клинике) — запись появится в «Моей записи»,
 * напоминания пойдут в Telegram. Никаких данных пациента в ссылке нет: привязывает только номер из Telegram.
 * Строка «как подключить» — только с кнопкой в бота.
 *
 * В Telegram Mini App блока нет: человек уже в Telegram.
 *
 * @param href ссылка в бота (клиники); не задана — общий бот Tish; null — без кнопки (действие рядом своё, как вход на /my)
 */
export function TelegramPerks({ lang, href, compact = false, className }: {
  lang: Lang; href?: string | null; compact?: boolean; className?: string
}) {
  if (telegram()) return null
  const t = TEXTS[lang]
  const link = href === undefined ? TISH_BOT : href
  const button = link && (
    <a className="btn primary tg-perks-btn" href={link} target="_blank" rel="noopener noreferrer">{t.button}</a>
  )
  const classes = ['tg-perks', compact ? 'tg-perks-compact' : null, className].filter(Boolean).join(' ')
  if (compact) {
    return (
      <aside className={classes} aria-label={t.title}>
        <p className="tg-perks-short">{t.short}{link && <span className="tg-perks-how">{t.howShort}</span>}</p>
        {button}
      </aside>
    )
  }
  return (
    <aside className={classes} aria-labelledby={`tg-perks-title-${lang}`}>
      <h3 id={`tg-perks-title-${lang}`} className="tg-perks-title">{t.title}</h3>
      <p className="tg-perks-lead">{t.lead}</p>
      <ul className="tg-perks-list">
        {t.perks.map(([icon, head, text]) => (
          <li key={head}>
            <span className="tg-perks-ico"><LineIcon name={icon} size={22} /></span>
            <span><strong>{head}</strong><span className="tg-perks-text">{text}</span></span>
          </li>
        ))}
      </ul>
      {link && <p className="tg-perks-how">{t.how}</p>}
      {button}
      <p className="tg-perks-note">{t.note}</p>
      {link && <InAppHint url={link} text={t.inApp} link={t.openTg} />}
    </aside>
  )
}
