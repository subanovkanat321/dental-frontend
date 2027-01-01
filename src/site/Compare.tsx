import { HELP_FORM, HELP_OFFER, OFFER } from '../lib/brand'
import { LOGO_TOOTH } from '../lib/logo'
import { CompareTable, NotYetList } from './CompareTable'
import { LossCalculator } from './LossCalculator'
import { SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import './crm.css'
import './compare.css'

/**
 * /compare — «Сравнение программ для стоматологии» (2026-12-17, очередь п.4 и строка бэклога «Сайт для клиник: доводы,
 * сравнение, калькулятор»; Booka E): та же таблица и «Чего в Tish пока нет», что на /crm#compare (данные — crmCompare.ts,
 * одна правда на две страницы), и калькулятор потерь. Без названий программ и без цен Tish. ЧЕРНОВИК ТЕКСТОВ ДЛЯ ВЛАДЕЛЬЦА.
 * Робот без JS видит ту же разметку — статичный HTML в site/compare.html (comparePage.test.tsx сверяет его с компонентом).
 */
export function Compare() {
  return (
    <main className="site-page wide crm-page compare-page tish-look">
      <SiteHeader />
      <TishHero className="compare-hero" pill="Честное сравнение" center
        title={<>Сравнение программ <span className="tl-grad">для стоматологии</span></>}
        lead={<>Tish, тетрадь с Excel и типичная программа записи — по пунктам: что клиника получает в каждом случае. Без названий
          и без рекламы: у конкретной программы может быть иначе.</>}>
        <p className="site-ctas"><a className="btn primary" href="#compare">Смотреть сравнение</a>
          <a className="btn" href="#calculator">Посчитать потери</a></p>
      </TishHero>

      <section id="compare" className="crm-compare" aria-labelledby="compare-title">
        <p className="tl-pill">По пунктам</p>
        <h2 id="compare-title">Tish, тетрадь или <span className="tl-grad">программа записи?</span></h2>
        <p className="crm-compare-lead">Колонка Tish — то, что программа делает сейчас. Две другие — как обычно бывает: поэтому «часто» и
          «не везде».</p>
        <CompareTable />
      </section>

      <section id="not-yet" className="crm-notyet" aria-labelledby="compare-notyet-title">
        <h2 id="compare-notyet-title">Чего в Tish пока нет</h2>
        <p className="crm-compare-lead">Лучше узнать сейчас, чем после переноса базы. Не хватает важного — скажите: делаем по просьбам клиник.</p>
        <NotYetList />
      </section>

      <LossCalculator />

      <section className="tl-band">
        <img src={LOGO_TOOTH} alt="" width={65} height={92} loading="lazy" />
        <div>
          <h2>Попробуйте на своей клинике</h2>
          <p>Зарегистрируйтесь сами за 5 минут или оставьте номер — перенесём ваших пациентов из Excel и запустим за день.</p>
        </div>
        <p className="site-ctas"><a className="btn primary" href="/start">{OFFER}</a><a className="btn" href={HELP_FORM}>{HELP_OFFER}</a></p>
      </section>
      <p className="hint">Подробнее о программе: <a href="/crm">CRM для стоматологии</a>, <a href="/about">всё о Tish</a> и{' '}
        <a href="/tour">тур по Tish за 2 минуты</a>.</p>
    </main>
  )
}
