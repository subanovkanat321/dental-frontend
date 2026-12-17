import { lazy, Suspense, useEffect } from 'react'

import { HELP_FORM, HELP_OFFER, OFFER } from '../lib/brand'
import { COMPARE, COMPARE_COLUMNS, NOT_YET, type Mark } from './crmCompare'
import { CRM_FAQ } from './crmFaq'
import { SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import './crm.css'

// three.js и модели — отдельным чанком, только у блока атласа (как на /about)
const Atlas3dShowcase = lazy(() => import('./Atlas3dShowcase'))

const IMG = `${import.meta.env.BASE_URL}about/`

/** Что получает клиника — заголовок про результат, текст про то, как это делает Tish. Только то, что есть в программе. */
const FEATURES: [string, string, string][] = [
  ['📲', 'Запись, пока вы спите', 'Пациенты записываются сами 24/7 — в Telegram и на сайте клиники, на русском и кыргызском. Видят только свободное время.'],
  ['⏰', 'Меньше пустых кресел', 'Бот напоминает накануне и за пару часов; ответ «Приду» или «Перенести» — сразу в расписании.'],
  ['🤖', 'ИИ-помощник отвечает за вас', 'Цены, адрес, свободное время — бот отвечает пациентам в Telegram и предлагает записаться кнопкой.'],
  ['🌐', 'Свой сайт клиники', 'Врачи, цены, фото, отзывы и онлайн-запись по адресу tish.kg/ваша-клиника — заполнен сразу, без программиста.'],
  ['🗓', 'Расписание без хаоса', 'Все врачи и кресла на одном экране, перенос записи, лист ожидания. Двойную запись программа не даст.'],
  ['🦷', 'Медкарта и карта зубов', 'Анкета и аллергии, снимки, заметки к визитам, план лечения с ценами — отправить пациенту в WhatsApp.'],
  ['📨', 'Позвать снова', 'Tish сам находит, кого пригласить: лечение не закончено, не пришёл, пора на осмотр.'],
  ['💰', 'Деньги в цифрах', 'Оплаты и долги, касса за день, расходы, зарплата врачей и ассистентов — отчёты в Excel.'],
  ['📦', 'Склад', 'Остатки материалов, списание по услугам и сигнал «заканчивается» — до того, как закончилось.'],
]

/** Плашки над кадрами первого экрана — что Tish делает сам (пациенты вымышленные, как на /about). */
const HERO_CHIPS = ['✅ Айгуль Т. подтвердила запись', '🔔 Напомнили завтрашним: 12', '🤖 Бот ответил за 3 секунды']

const MARK_TEXT: Record<Mark, string> = { yes: 'Да', part: 'Отчасти', no: 'Нет' }

const STATS: [string, string][] = [['24/7', 'запись и ответы бота'], ['5 мин', 'и клиника готова'], ['2 языка', 'русский и кыргызский'], ['3D', 'зубы и лечение — пациенту наглядно']]

/**
 * Лендинг /crm — для запросов «CRM для стоматологии», «программа для стоматологии Бишкек», «стоматологическая программа
 * бесплатно»: что получает клиника, кадры программы, живой 3D-атлас, ссылки на /about, /tour, /join и частые вопросы (CRM_FAQ).
 * С 2026-12-16 — в стиле /about (класс tish-look в site.css). Робот без JS видит ту же разметку — статичный HTML в
 * site/crm.html (crmPage.test.tsx сверяет его с этим компонентом; 3D там — запасные скриншоты).
 * <p>
 * Прежний адрес CRM (/crm вёл на вход) — сверху «Вход для клиник»; закладка вида /crm#/раздел уводит сразу на вход с разделом.
 */
export function Crm() {
  useEffect(() => {
    if (window.location.hash.startsWith('#/')) window.location.replace(`/login${window.location.hash}`)
  }, [])
  const atlasShots = (
    <div className="crm-shot"><img src={`${IMG}atlas.webp`} alt="3D-атлас Tish: зуб в разрезе, кариес в эмали и что внутри зуба"
      width={1600} height={900} loading="lazy" decoding="async" /></div>
  )
  return (
    <main className="site-page wide crm-page tish-look">
      <SiteHeader />
      <TishHero className="crm-hero" pill="Программа для стоматологий Кыргызстана"
        title={<>CRM для стоматологии в Кыргызстане — <span className="tl-grad">бесплатно</span></>}
        lead={<><strong>Пациенты записываются сами круглосуточно</strong>, бот напоминает о приёме и отвечает на вопросы, а вы видите
          кассу, долги и загрузку врачей. Для частного врача и для большой клиники — в браузере и на телефоне, без установки.</>}
        visual={(
          <div className="crm-hero-vis" aria-hidden="true">
            <img className="crm-desk" src={`${IMG}day.webp`} alt="" width={1600} height={1000} decoding="async" fetchPriority="high" />
            <img className="crm-phone" src={`${IMG}phone-day.webp`} alt="" width={600} height={1298} decoding="async" />
          </div>
        )}
        chips={HERO_CHIPS}>
        <p className="site-ctas"><a className="btn primary" href="/start">{OFFER}</a>
          <a className="btn" href="/about">Как это работает</a>
          <a className="btn" href="/login">Вход для клиник</a></p>
      </TishHero>

      <ul className="crm-stats">
        {STATS.map(([n, l]) => <li key={l}><strong className="tl-grad">{n}</strong><span>{l}</span></li>)}
      </ul>

      <h2>Что получает клиника</h2>
      <ul className="site-features crm-features">
        {FEATURES.map(([icon, title, text]) => <li key={title}><span className="ico" aria-hidden="true">{icon}</span><span><strong>{title}</strong><span>{text}</span></span></li>)}
      </ul>

      <section className="crm-atlas" aria-labelledby="crm-atlas-title">
        <div className="crm-atlas-copy">
          <p className="tl-pill">Показать пациенту</p>
          <h2 id="crm-atlas-title">Зуб в разрезе. В 3D</h2>
          <p>Врач поворачивает модель на экране: вот кариес, вот нерв, вот как встанет имплант. Пациент видит своими глазами — и ему
            проще сказать «да», а не «я подумаю».</p>
        </div>
        <Suspense fallback={atlasShots}><Atlas3dShowcase fallback={atlasShots} /></Suspense>
      </section>

      {/* Сравнение (2026-12-17): честно, без названий и цен; на телефоне строка таблицы — карточкой (crm.css) */}
      <section id="compare" className="crm-compare" aria-labelledby="crm-compare-title">
        <p className="tl-pill">Сравнение</p>
        <h2 id="crm-compare-title">Tish, тетрадь или <span className="tl-grad">программа записи?</span></h2>
        <p className="crm-compare-lead">По пунктам — что клиника получает в каждом случае. Без названий: у конкретной программы может быть иначе.</p>
        <table className="crm-compare-table">
          <thead><tr><td /><th scope="col" className="tish">{COMPARE_COLUMNS[0]}</th><th scope="col">{COMPARE_COLUMNS[1]}</th><th scope="col">{COMPARE_COLUMNS[2]}</th></tr></thead>
          <tbody>
            {COMPARE.map(([title, ...cells]) => (
              <tr key={title}>
                <th scope="row">{title}</th>
                {cells.map(([mark, text], i) => (
                  <td key={COMPARE_COLUMNS[i]} className={i === 0 ? 'tish' : undefined} data-col={COMPARE_COLUMNS[i]}>
                    <span className={`mark ${mark}`} role="img" aria-label={MARK_TEXT[mark]}>{mark === 'yes' ? '✓' : mark === 'no' ? '✕' : '~'}</span>
                    <span>{text}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="not-yet" className="crm-notyet" aria-labelledby="crm-notyet-title">
        <h2 id="crm-notyet-title">Чего в Tish пока нет</h2>
        <p className="crm-compare-lead">Лучше узнать сейчас, чем после переноса базы. Не хватает важного — скажите: делаем по просьбам клиник.</p>
        <ul>{NOT_YET.map(([ico, text]) => <li key={text}><span className="ico" aria-hidden="true">{ico}</span><span>{text}</span></li>)}</ul>
      </section>

      <p className="site-ctas"><a className="btn" href="/tour">▶ Тур по Tish — 2 минуты</a>
        <a className="btn" href={HELP_FORM}>{HELP_OFFER}</a></p>

      <h2 id="crm-faq">Частые вопросы</h2>
      <div className="crm-faq">
        {CRM_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </div>

      <section className="tl-band">
        <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={96} height={91} loading="lazy" />
        <div>
          <h2>Клиника готова за 5 минут</h2>
          <p>Зарегистрируйтесь сами или оставьте номер — подключим и перенесём пациентов из Excel бесплатно.</p>
        </div>
        <p className="site-ctas"><a className="btn primary" href="/start">{OFFER}</a><a className="btn" href={HELP_FORM}>{HELP_OFFER}</a></p>
      </section>
      <p className="hint">Пациентам: <a href="/clinics">каталог стоматологий</a> и <a href="/prices">цены</a> — запись онлайн бесплатно.</p>
    </main>
  )
}
