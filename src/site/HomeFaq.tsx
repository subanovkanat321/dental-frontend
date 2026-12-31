import type { HomeTexts } from './homeTexts'
import { langHref } from './priceLang'
import type { PriceTopic } from './Prices'
import type { SiteLang } from './web'

const FAQ: Record<SiteLang, [question: string, answer: string][]> = {
  ru: [
    ['Сколько стоит запись через Tish?', 'Нисколько — запись бесплатная. За лечение вы платите клинике; цены «от» видны на странице клиники и в разделе «Цены».'],
    ['Клиника увидит мою запись?', 'Да, она сразу появляется в расписании клиники. В Telegram бот пришлёт подтверждение и накануне напомнит о приёме.'],
    ['Как перенести или отменить запись?', 'В Telegram — в боте Tish. Без Telegram — в «Мой кабинет» на tish.kg/my или по телефону клиники.'],
  ],
  ky: [
    ['Tish аркылуу жазылуу канча турат?', 'Акысыз. Дарылоо үчүн клиникага төлөйсүз; «...дан» баалары клиниканын барагында көрүнөт.'],
    ['Клиника менин жазылуумду көрөбү?', 'Ооба, ал дароо клиниканын жадыбалында пайда болот. Telegram’да бот ырастоо жөнөтүп, мурунку күнү эскертет.'],
    ['Жазылууну кантип жылдырам же жокко чыгарам?', 'Telegram’да — Tish ботунда. Telegram жок болсо — tish.kg/my «Менин кабинетим» же клиниканын телефону аркылуу.'],
  ],
  en: [
    ['How much does booking through Tish cost?', 'Nothing — booking is free. You pay the clinic for the treatment; “from” prices are on the clinic’s page.'],
    ['Will the clinic see my booking?', 'Yes, it appears in the clinic’s schedule right away. In Telegram the bot sends a confirmation and a reminder the evening before.'],
    ['How do I reschedule or cancel?', 'In Telegram — in the Tish bot. Without Telegram — in “My account” at tish.kg/my or by calling the clinic.'],
  ],
}

/** Низ главной для пациента: частые вопросы и страницы цен (по-русски и по-кыргызски; английских нет). */
export function HomeFaq({ t, lang, topics }: { t: HomeTexts; lang: SiteLang; topics: PriceTopic[] }) {
  // Где больше клиник, те цены и показываем
  const popular = lang === 'en' ? [] : topics.filter((p) => p.count > 0).sort((a, b) => b.count - a.count).slice(0, 10)
  return (
    <div className="home-wrap home-know reveal">
      <section id="faq" aria-labelledby="home-faq-title">
        <h2 id="home-faq-title">{t.faqTitle}</h2>
        <div className="home-faq">{FAQ[lang].map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
      {popular.length > 0 && (
        <nav aria-labelledby="home-prices-title">
          <h2 id="home-prices-title">{t.pricesTitle}</h2>
          <div className="home-prices">{popular.map((p) => <a key={p.slug} href={langHref(p.url, lang === 'ky' ? 'ky' : 'ru')}>{p.title}</a>)}</div>
        </nav>
      )}
    </div>
  )
}
