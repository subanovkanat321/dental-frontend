import { useEffect } from 'react'

import { HELP_FORM, HELP_OFFER, OFFER } from '../lib/brand'
import { CRM_FAQ } from './crmFaq'
import { SiteHeader } from './SiteHeader'
import './crm.css'

const FEATURES: [string, string, string][] = [
  ['📲', 'Онлайн-запись 24/7', 'Пациенты записываются сами — в Telegram и на сайте клиники, на русском и кыргызском; клиника — в каталоге Tish.'],
  ['🌐', 'Свой сайт клиники', 'Готовый сайт с врачами, ценами, фото, отзывами и онлайн-записью по адресу tish.kg/ваша-клиника — заполнен сразу.'],
  ['⏰', 'Напоминания', 'Бот напоминает накануне и за пару часов, ответ «Приду» — сразу в расписании: меньше неявок.'],
  ['🗓', 'Расписание клиники', 'Все врачи и кресла на одном экране, перенос записи, лист ожидания.'],
  ['🦷', 'Медкарта и карта зубов', 'Анкета пациента, снимки, заметки к визитам, план лечения с ценами — отправить пациенту в WhatsApp.'],
  ['💰', 'Касса и зарплата', 'Оплаты, долги, касса за день, расходы, зарплата врачей — отчёты в Excel.'],
  ['📦', 'Склад', 'Остатки материалов, списание по услугам и сигнал «заканчивается».'],
]

/**
 * Лендинг /crm — для запросов «CRM для стоматологии», «программа для стоматологии Бишкек», «стоматологическая программа
 * бесплатно»: коротко и текстом, что умеет Tish, ссылки на /about, /tour, /join и частые вопросы (CRM_FAQ). Робот без JS видит
 * ту же разметку — статичный HTML в site/crm.html (crmPage.test.tsx сверяет его с этим компонентом).
 * <p>
 * Прежний адрес CRM (/crm вёл на вход) — сверху «Вход для клиник»; закладка вида /crm#/раздел уводит сразу на вход с разделом.
 */
export function Crm() {
  useEffect(() => {
    if (window.location.hash.startsWith('#/')) window.location.replace(`/login${window.location.hash}`)
  }, [])
  return (
    <main className="site-page wide crm-page">
      <SiteHeader />
      <div className="site-hero">
        <div>
          <h1>CRM для стоматологии в Кыргызстане — бесплатно</h1>
          <p>Tish — программа для стоматологических клиник и частных врачей Бишкека и всего Кыргызстана: онлайн-запись пациентов,
            напоминания в Telegram и WhatsApp, медкарта и карта зубов, касса, зарплата и склад. Работает в браузере и на телефоне,
            без установки.</p>
          <p className="site-ctas"><a className="btn primary" href="/start">{OFFER}</a>
            <a className="btn" href="/about">Как это работает</a>
            <a className="btn" href="/login">Вход для клиник</a></p>
        </div>
      </div>
      <h2>Что умеет Tish</h2>
      <ul className="site-features">
        {FEATURES.map(([icon, title, text]) => <li key={title}><span className="ico" aria-hidden="true">{icon}</span><span><strong>{title}</strong><span>{text}</span></span></li>)}
      </ul>
      <p className="site-ctas"><a className="btn" href="/tour">▶ Тур по Tish — 2 минуты</a>
        <a className="btn" href={HELP_FORM}>{HELP_OFFER}</a></p>
      <h2 id="crm-faq">Частые вопросы</h2>
      <div className="crm-faq">
        {CRM_FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
      <p className="hint">Пациентам: <a href="/clinics">каталог стоматологий</a> и <a href="/prices">цены</a> — запись онлайн бесплатно.</p>
    </main>
  )
}
