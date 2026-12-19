import './clinicSiteShowcase.css'

/**
 * Макет сайта клиники для страницы /about (2026-12-20): живая вёрстка вместо снимка экрана — текст чёткий и на телефоне,
 * цвета те же, что у настоящего сайта клиники (tish.kg/<клиника>): шапка с названием, оценкой и «Проверена Tish», «Записаться
 * онлайн», цифры, услуги с ценами, врачи, отзыв. Всё вымышленное; в углу — «Пример». На узком экране — один телефон крупно,
 * на широком — окно браузера и телефон рядом.
 */
const STATS: [string, string][] = [['14', 'лет работы'], ['3', 'врача'], ['4,8', '23 оценки'], ['1 240', 'приёмов через Tish']]
const SERVICES: [string, string][] = [['Осмотр и консультация', 'бесплатно'], ['Профессиональная чистка', '2 500 сом'], ['Лечение кариеса', 'от 2 800 сом'], ['Имплант под ключ', 'от 38 000 сом']]
const DOCTORS: [string, string, string][] = [['АС', 'Айгерим Садыкова', 'терапевт, 9 лет'], ['НК', 'Нурбек Кадыров', 'хирург-имплантолог'], ['ЭМ', 'Элина Маматова', 'детский врач']]

function Hero({ compact = false }: { compact?: boolean }) {
  return (
    <header className={`csm-hero${compact ? ' compact' : ''}`}>
      <span className="csm-logo" aria-hidden="true"><svg viewBox="0 0 40 44" width="34" height="38"><defs><linearGradient id="csm-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0A8278" /><stop offset="1" stopColor="#5145E8" /></linearGradient></defs>
          <path d="M20 8c-4-4-12-3-13 4-1 6 2 9 3 15 1 6 2 10 5 10s3-6 5-8c2 2 2 8 5 8s4-4 5-10c1-6 4-9 3-15-1-7-9-8-13-4z" fill="url(#csm-g)" /></svg></span>
      <div className="csm-hero-main">
        <h3>Улыбка Плюс</h3>
        <p className="csm-slogan">Лечим зубы без страха — и взрослым, и детям</p>
        <p className="csm-meta"><b>★ 4,8</b> · 23 оценки <span className="csm-verified">✓ Проверена Tish</span></p>
        <p className="csm-meta csm-addr">Бишкек, ул. Киевская 95</p>
        <div className="csm-cta">
          <span className="csm-btn primary">Записаться онлайн</span>
          <span className="csm-btn">Telegram</span>
          <span className="csm-btn">WhatsApp</span>
        </div>
      </div>
    </header>
  )
}

function Slot() {
  return (
    <div className="csm-slot">
      <span className="csm-dot" aria-hidden="true" />
      <div>
        <b>Свободно сегодня</b>
        <p>15:30 · 17:00 · 18:30</p>
        <p className="csm-slot-note">Запись сразу попадёт в расписание врача</p>
      </div>
    </div>
  )
}

function Stats() {
  return <ul className="csm-stats">{STATS.map(([n, l]) => <li key={l}><b>{n}</b><span>{l}</span></li>)}</ul>
}

function Services() {
  return (
    <section className="csm-card">
      <h4>Услуги и цены</h4>
      <ul className="csm-services">{SERVICES.map(([n, p]) => <li key={n}><span>{n}</span><b>{p}</b></li>)}</ul>
    </section>
  )
}

function Doctors() {
  return (
    <section className="csm-card">
      <h4>Врачи</h4>
      <ul className="csm-doctors">{DOCTORS.map(([i, n, r]) => (
        <li key={n}><span className="csm-ava" aria-hidden="true">{i}</span><div><b>{n}</b><p>{r}</p></div></li>
      ))}</ul>
    </section>
  )
}

function Review() {
  return (
    <section className="csm-card csm-review">
      <p className="csm-stars" aria-hidden="true">★★★★★</p>
      <p>«Ребёнок не боялся совсем. Показали на экране, что будут лечить, и всё объяснили».</p>
      <p className="csm-who">Мария, мама пациента · проверенный приём</p>
    </section>
  )
}

export default function ClinicSiteShowcase() {
  return (
    <div className="csm" role="img" aria-label="Пример сайта клиники в Tish: название, оценка, «Проверена Tish», «Записаться онлайн», свободное время сегодня, цифры, услуги с ценами, врачи и отзыв">
      <span className="csm-example">Пример</span>
      <div className="csm-window" aria-hidden="true">
        <div className="csm-bar"><i /><i /><i /><span>tish.kg/ulybka-plus</span></div>
        <div className="csm-page">
          <div className="csm-top"><Hero /><Slot /></div>
          <Stats />
          <div className="csm-cols"><Services /><Doctors /></div>
          <Review />
        </div>
      </div>
      <div className="csm-phone" aria-hidden="true">
        <div className="csm-screen">
          <Hero compact />
          <Slot />
          <Stats />
          <Services />
          <Doctors />
        </div>
      </div>
    </div>
  )
}
