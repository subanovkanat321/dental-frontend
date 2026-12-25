import { Fragment, lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'

import { FREE_LINE, HELP_FORM, HELP_OFFER, legalLine, localPhone, OFFER, signupLink, TISH_INSTAGRAM, TISH_INSTAGRAM_NAME, TISH_PHONE, TISH_TELEGRAM, TISH_WHATSAPP, tgHandle, tishWhatsapp, LAB_CABINET } from '../lib/brand'
import { DEMO_PATH } from '../lib/demo'
import { getJson, useDemoState, type Links } from './web'
import { ChatScene, HubScene, Marquee, ScrollWords, Stat } from './aboutScenes'
import ClinicSiteShowcase from './ClinicSiteShowcase'
import { PatientShowcase } from './PatientShowcase'
import { useTilt } from './motion'
import './about.css'

// three.js и модели — отдельным чанком: страница открывается так же быстро, 3D догружается у блока атласа
const Atlas3dShowcase = lazy(() => import('./Atlas3dShowcase'))

/*
 * Сайт-визитка для клиник (/about): одна длинная страница. Первый экран — текст бывшего рекламного ролика v6
 * и кадры приложения (сам ролик убран 2026-11-27); ниже — подробно по частям. С ней идём в клиники и даём ссылку в Instagram и в первом сообщении клинике. Каждая
 * часть — «слайд» на весь экран компьютера; на телефоне — своей высоты. Картинки — снимки текущего интерфейса (UI v2,
 * 2026-11-30) на вымышленной клинике «Стоматология «Тест»» (public/about). Контакты владелец дал для публикации. Главная кнопка — «Регистрация
 * клиники» (OFFER): клиника регистрируется сама на /start (с 2026-11-16, без заявки). С 2026-11-25 Tish бесплатный для всех.
 */

const IMG = `${import.meta.env.BASE_URL}about/`
/**
 * Регистрация клиники — сама, за пару минут (src/signup); метка from=about — в «Аналитике» (до 2026-12-11 — без метки).
 * Заявка «Помогите подключить» — вторая кнопка, форма на /join#form.
 */
const START = signupLink('about')
/**
 * Связь с Tish — из «Сведений о платформе» (GET /web/links), как на главной: поменяли номер в «Платформе» — он и здесь
 * (до 2026-12-14 номера были вшиты в страницу). Пусто или сервер не ответил — адреса по умолчанию (lib/brand.ts).
 */
function useContacts() {
  const [links, setLinks] = useState<Links>({})
  useEffect(() => {
    void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {}))
  }, [])
  const wa = (links.supportWhatsapp || TISH_WHATSAPP).replace(/\D/g, '')
  const phone = (links.supportPhones?.[0] || links.supportPhone || TISH_PHONE).replace(/\D/g, '')
  const telegram = links.supportUrl && tgHandle(links.supportUrl) ? links.supportUrl : TISH_TELEGRAM
  return {
    instagram: TISH_INSTAGRAM,
    telegram,
    telegramName: tgHandle(telegram) ?? '@veratti_16',
    whatsapp: tishWhatsapp('Здравствуйте! Хочу узнать про Tish для клиники', wa),
    whatsappNumber: localPhone(wa),
    phone: `tel:+${phone}`,
    phoneNumber: localPhone(phone),
  }
}

type Shot = { src: string; alt: string; w?: number; h?: number }
type Visual =
  | { kind: 'duo'; desktop: Shot; phone: Shot }
  | { kind: 'phones'; phones: Shot[] }
  | { kind: 'stack'; main: Shot; second: Shot }
  /** Живая переписка с ботом рядом с экраном записи (2026-12-16) */
  | { kind: 'chat'; phone: Shot }
  /** Живой 3D-атлас (Atlas3dShowcase); скриншоты — если нет WebGL или 3D не загрузилось. */
  | { kind: 'live3d'; main: Shot; second: Shot }
  /** «Что видит пациент» (PatientShowcase): макеты зубов, плана с ценами, отчёта PDF и бонусов (2026-12-18) */
  | { kind: 'patient' }
  /** Макет сайта клиники живой вёрсткой (ClinicSiteShowcase, 2026-12-20) */
  | { kind: 'clinicsite' }

/**
 * @param chip плашка, что «всплывает» над картинкой — главное слайда одной строкой
 * @param tone фон слайда: dark — тёмная полоса со скосом (3D-атлас), soft — мягко тонированная
 */
type Part = {
  id: string; nav: string; eyebrow: string; title: ReactNode; text: ReactNode; points?: string[]; visual: Visual
  chip?: string; tone?: 'dark' | 'soft'
}

const desk = (name: string, alt: string, h = 1000): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 1600, h })
const phone = (name: string, alt: string): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 600, h: 1298 })

const PARTS: Part[] = [
  {
    id: 'booking', nav: 'Запись', eyebrow: 'Запись и напоминания',
    title: <>Пациент записывается сам</>,
    text: <>Ночью и в выходные, на русском или кыргызском — видит только свободное время.</>,
    points: ['Накануне Tish сам напоминает о приёме', 'Нет Telegram — напоминание уходит в WhatsApp одной кнопкой'],
    visual: { kind: 'chat', phone: phone('phone-time', 'Самозапись пациента: свободное время утром, днём и вечером, занятое зачёркнуто') },
  },
  {
    // Владелец 2026-12-18: «добавь отчёты тоже» — что пациент получает от клиники в Tish (сверено с кодом: ToothReport, кабинет)
    id: 'patient', nav: 'Пациенту', eyebrow: 'Что видит пациент',
    title: <>Пациент видит своё лечение</>,
    text: <>Вся челюсть: что вылечено и что в плане, план с ценами, документы листом (отчёт, квитанции, договор) и бонусы — в Telegram и в кабинете пациента. И медкарта, где отмечен каждый зуб.</>,
    points: ['Отчёт о зубах — PDF с логотипом клиники и подписью врача, на русском или кыргызском', 'План по этапам с ценами — пациент соглашается прямо с телефона'],
    tone: 'soft',
    visual: { kind: 'patient' },
  },
  {
    id: 'site', nav: 'Свой сайт', eyebrow: 'Сайт клиники',
    title: <>У клиники — свой сайт с онлайн-записью</>,
    text: <>Готовый сайт tish.kg/ваша-клиника: врачи, цены, отзывы и запись онлайн — сразу из ваших данных.</>,
    points: ['Запись с сайта сразу попадает в расписание врача'],
    chip: '🔎 Нашли в каталоге tish.kg', tone: 'soft',
    visual: { kind: 'clinicsite' },
  },
  {
    id: 'reception', nav: 'Регистратура', eyebrow: 'Регистратура и врачи',
    title: <>Вся клиника — на одном экране</>,
    text: <>Регистратура видит день каждого врача: кто подтвердил, кто молчит, кто ждёт оплаты.</>,
    points: ['Два врача на одном кресле — Tish не даст записать на занятое кресло'],
    chip: '✅ Напомнили: 5 из 5',
    visual: { kind: 'duo',
      desktop: desk('reception', 'Расписание на компьютере: день двух врачей колонками, заявка из бота, кнопки напоминания TG и WA'),
      phone: phone('phone-schedule', 'Завтрашний день в телефоне: «Напомнили: 5 из 5», «Подтвердил» и «Ждём ответа»') },
  },
  {
    id: 'quick', nav: 'Быстрая запись', eyebrow: 'Запись по телефону',
    title: <>Записать — <span className="about-hl">за пять секунд</span></>,
    text: <>Нажали на свободное время, ввели имя или номер — «Записать».</>,
    chip: '⏱ 5 секунд', tone: 'soft',
    visual: { kind: 'duo',
      desktop: desk('new', 'Новая запись на компьютере: пациент найден по имени, услуга, врач и время, кнопка «Записать»'),
      phone: phone('phone-new', 'Новая запись в телефоне: одно поле для имени или номера и маленькое поле времени') },
  },
  {
    id: 'visit', nav: 'Приём', eyebrow: 'На приёме',
    title: <>Всё важное — <span className="about-hl">ещё до осмотра</span></>,
    text: <>Аллергия и долг — сверху красным, ниже — история, зубы и план лечения.</>,
    points: ['План лечения по этапам: «Что сделали сегодня?» — одним нажатием'],
    chip: '⚠️ Аллергия: лидокаин',
    visual: { kind: 'duo',
      desktop: desk('card', 'Карточка приёма на компьютере: «Аллергия: лидокаин», «Долг 2 000 сом», прошлый визит, заметка, зубы и план лечения'),
      phone: phone('phone-card', 'Карточка приёма в телефоне и кнопка «Приём состоялся»') },
  },
  {
    id: 'atlas', nav: '3D-атлас', eyebrow: 'Показать пациенту',
    title: <>Вся челюсть и каждый зуб. В 3D</>,
    text: <>Врач поворачивает зуб на экране и показывает: вот кариес, вот нерв, вот как встанет имплант. Пациент видит своими глазами — и ему проще сказать «да», а не «я подумаю».</>,
    points: ['Брекеты, импланты на всю челюсть, нерв в челюсти, зуб мудрости, каналы и зуб в разрезе — по шагам, с подписями', 'По-русски и по-кыргызски — на компьютере, в телефоне и на ТВ в кабинете'],
    // Светлый слайд (владелец 2026-12-16: «фон светлее, белый лучше»); перед ним — плашка «Сделано в Кыргызстане»
    tone: 'soft',
    visual: { kind: 'live3d',
      main: desk('atlas', '3D-атлас: зуб в разрезе, кариес в эмали и что внутри зуба', 900),
      second: desk('learn', '«Для пациента»: 3D-атлас, плакаты и презентации по услугам') },
  },
  {
    id: 'recall', nav: 'Позвать снова', eyebrow: 'Позвать снова',
    title: <>Незаконченный план — <span className="about-hl">деньги, которые уже ваши</span></>,
    text: <>Tish сам находит, кого позвать: лечение не закончено, не пришли, пора на осмотр.</>,
    points: ['Можно звать автоматически — Tish сам отправит приглашение в срок'],
    chip: '📨 Приглашение отправлено', tone: 'soft',
    visual: { kind: 'stack',
      main: desk('comeback', '«Позвать снова»: бросили лечение, не пришли, пора на осмотр — с суммой плана и кнопкой «Пригласить»'),
      second: desk('waitlist', 'Лист ожидания: пациенты, удобное им время и кнопка «Записать»') },
  },
  {
    id: 'money', nav: 'Деньги', eyebrow: 'Деньги',
    title: <>Не «примерно». <span className="about-hl">В цифрах</span></>,
    text: <>Оплата в карточке приёма, касса за день и месяц, долги — одним списком.</>,
    points: ['Общие расходы клиники делятся между врачами: видно, сколько каждый приносит чистыми'],
    chip: '📊 Зарплата посчитана сама',
    visual: { kind: 'stack',
      main: desk('money', 'Касса за месяц: поступления по способам оплаты и последние оплаты'),
      second: desk('stock', 'Склад: материалы, сколько осталось и минимум') },
  },
  {
    id: 'order', nav: 'Порядок', eyebrow: 'Порядок в клинике',
    title: <>У каждого — свои права</>,
    text: <>Регистратура не видит медкарты, ассистент — денег. Важные действия — в журнале.</>,
    chip: '🔒 Регистратура не видит медкарту', tone: 'soft',
    visual: { kind: 'stack',
      main: desk('journal', 'Журнал действий: кто перенёс или отменил запись, принял оплату, поменял цену'),
      second: desk('staff', 'Персонал: врачи, руководитель, регистратура и ассистент — у каждого свои права') },
  },
]

/** Бегущая строка под первым экраном — что есть в Tish, коротко (всё правда, без «скоро»). */
const MARQUEE: string[][] = [
  ['📅 Самозапись 24/7', '🔔 Напоминания накануне', '🤖 ИИ-помощник в Telegram', '🗣 Русский и кыргызский', '🦷 Карта зубов',
    '📋 План лечения по этапам', '🎤 Заметка голосом', '🧊 3D-атлас для пациента'],
  ['💳 Касса и долги', '📦 Склад материалов', '👩‍⚕️ Зарплата врачей', '🌐 Сайт клиники', '⏳ Лист ожидания', '↩ Позвать снова',
    '🔒 Права сотрудников', '📜 Журнал действий'],
]

/** «Как начать за 5 минут» — те же шаги, что на /start. */
const HOW: [string, string][] = [
  ['Нажмите «Регистрация клиники»', ' — название клиники, город, ваше имя и телефон.'],
  ['Подтвердите, что это вы', ' — одной кнопкой в Telegram. Клиника создана, вы уже внутри — руководитель и врач: услуги с ценами «от» и часы работы готовы.'],
  ['Отправьте ссылку пациентам и пригласите коллег', ' — запись по ссылке работает сразу. Подсказки «Что настроить» — прямо в приложении.'],
]

/** Частые вопросы клиник — коротко и только правда (договор: docs бэкенда agreement/template.md). */
const FAQ: [string, ReactNode][] = [
  ['Сколько стоит?', <>Нисколько — Tish бесплатный для любой клиники и частного врача: всё приложение, без пробного срока,
    оплаты и ограничений по числу врачей. Платно — только сторонние сервисы, если подключите их сами: за сообщения официального
    WhatsApp Meta берёт с клиники около $5–10 в месяц.</>],
  ['Данные в безопасности?', <>Данные клиники видит только клиника, у каждого сотрудника — свои права, важные действия — в журнале.
    Соединение защищено (HTTPS), резервная копия — каждый день, зашифрована и хранится отдельно от сервера.
    ИИ не видит имён и телефонов пациентов: имя Tish подставляет уже в готовый текст, номера скрывает перед отправкой.</>],
  ['Где хранятся данные и можно ли их забрать?', <>На сервере Tish, не на компьютере клиники — ничего не пропадёт, если сломается
    телефон. Выгрузка пациентов и записей — в любой момент, в Excel.</>],
  ['Нужен ли Telegram?', <>Руководителю — да: клиника создаётся и подтверждается одной кнопкой в Telegram. Сотрудникам — не обязательно:
    они входят на сайте с телефона или компьютера по логину (или номеру) и паролю. Пациентам Telegram удобен для самозаписи и
    напоминаний; без него пациент запишется на сайте клиники, а напоминание уйдёт в WhatsApp.</>],
  ['А если ИИ не работает?', <>Tish работает и без него: бот отвечает пациентам на частые вопросы — адрес, часы, цены, как записаться —
    по шаблонам из данных вашей клиники, а сообщения после приёма и приглашения вернуться собираются по готовым шаблонам.</>],
  ['Нужно что-то устанавливать?', <>Нет — работает в браузере. По желанию можно поставить значок на экран телефона, как приложение.</>],
  ['У нас уже есть база в Excel или другой программе', <>Перенесём пациентов и записи — ничего не потеряется. Напишите нам или
    загрузите таблицу сами в приложении.</>],
]

/** Номера-«слайды» для точек справа: герой, идея, части, для кого, контакты. */
const NAV: [string, string][] = [['start', 'Tish'], ['idea', 'Главное'], ...PARTS.map((p): [string, string] => [p.id, p.nav]),
  ['channels', 'Каналы'], ['scale', 'Для кого'], ['how', 'Как начать'], ['faq', 'Вопросы'], ['contacts', 'Контакты']]

function Img({ shot, eager, className }: { shot: Shot; eager?: boolean; className?: string }) {
  return <img className={className} src={shot.src} alt={shot.alt} width={shot.w} height={shot.h}
    loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : {})} />
}

function Desktop({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return <div className="mock-desktop"><Img shot={shot} eager={eager} /></div>
}
function Phone({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return <div className="mock-phone"><Img shot={shot} eager={eager} /></div>
}

function VisualView({ v }: { v: Visual }) {
  switch (v.kind) {
    case 'chat': return <div className="vis vis-chat"><ChatScene /><Phone shot={v.phone} /></div>
    case 'duo': return <div className="vis vis-duo"><Desktop shot={v.desktop} /><Phone shot={v.phone} /></div>
    case 'phones': return <div className="vis vis-phones">{v.phones.map((p) => <Phone key={p.src} shot={p} />)}</div>
    case 'stack': return <div className="vis vis-stack"><Desktop shot={v.main} /><Desktop shot={v.second} /></div>
    case 'patient': return <PatientShowcase bare />
    case 'clinicsite': return <ClinicSiteShowcase />
    case 'live3d': {
      const shots = <div className="vis vis-stack"><Desktop shot={v.main} /><Desktop shot={v.second} /></div>
      return <Suspense fallback={shots}><Atlas3dShowcase fallback={shots} /></Suspense>
    }
  }
}

/**
 * Первый экран — кадры приложения: расписание на компьютере и день врача в телефоне (ролик убран 2026-11-27). С 2026-12-16
 * экран «лежит» и выпрямляется прокруткой, вокруг всплывают плашки того, что Tish делает сам (вымышленные пациенты).
 */
function HeroShots() {
  const tilt = useTilt<HTMLDivElement>()
  return (
    <div ref={tilt} className="hero-stage">
      <div className="hero-glow" aria-hidden="true" />
      <div className="vis vis-duo hero-vis">
        <Desktop shot={desk('day', 'Расписание клиники на компьютере: день всех врачей, следующий пациент и «Требует внимания»')} eager />
        <Phone shot={phone('phone-day', 'Свой день врача в телефоне')} eager />
      </div>
      <ul className="hero-chips" aria-hidden="true">
        <li style={{ '--i': 0 } as CSSProperties}>✅ Айгуль Т. подтвердила запись</li>
        <li style={{ '--i': 1 } as CSSProperties}>🤖 Бот ответил за 3 секунды</li>
        <li style={{ '--i': 2 } as CSSProperties}>🔔 Напомнили завтрашним: 12</li>
        <li style={{ '--i': 3 } as CSSProperties}>💳 Оплата 4 500 сом</li>
      </ul>
    </div>
  )
}

/** Появление при прокрутке и текущий «слайд» для точек; без IntersectionObserver (тесты, старый браузер) всё видно сразу. */
function useScrollState() {
  const [active, setActive] = useState('start')
  const [pastHero, setPastHero] = useState(false)
  const [atContacts, setAtContacts] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const root = document.documentElement
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduce) root.classList.add('about-anim')
    const reveal = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); reveal.unobserve(e.target) }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 })
    document.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el))
    // Текущий слайд — тот, что пересекает середину окна
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        setActive(e.target.id)
        setPastHero(e.target.id !== 'start')
        setAtContacts(e.target.id === 'contacts')
      }
    }, { rootMargin: '-50% 0px -50% 0px' })
    document.querySelectorAll('.about-slide[id]').forEach((el) => spy.observe(el))
    return () => { reveal.disconnect(); spy.disconnect(); root.classList.remove('about-anim') }
  }, [])
  return { active, pastHero, atContacts }
}

/**
 * Сайт-визитка Tish для клиник: всё главное из ролика — сверху вниз, «Как начать за 5 минут», вопросы,
 * «Регистрация клиники» (/start), «Помогите подключить» (заявка /join#form) и контакты.
 */
/** «Знакомо?»: иконка, боль, пояснение */
const PAINS: readonly [string, string, string][] = [
  ['🌙', 'Написал ночью — утром уже у других', 'Пациент с болью пишет вечером, ему никто не ответил — и он записался в соседнюю клинику.'],
  ['📓', 'Записи — в тетради и в голове', 'Кто придёт завтра, кто перенёс, кто не подтвердил — знает один администратор.'],
  ['🤔', '«Я подумаю» — и пропал', 'План лечения выдали, пациент ушёл думать. Кому перезвонить — никто не помнит.'],
]

/** «Один день с Tish»: время — пример, действия — то, что Tish делает на самом деле */
const DAY: readonly [string, string][] = [
  ['22:40', 'Пациент пишет боту: «болит зуб». Бот сразу называет ближайшее свободное время — пациенту остаётся ответить «подходит».'],
  ['08:30', 'Врачу в Telegram — утренняя сводка: кто сегодня придёт и что не сделано.'],
  ['12:00', 'Врач показывает пациенту зуб в 3D — «как будем лечить» по шагам — и отправляет план по ссылке.'],
  ['16:00', 'Тем, кто записан на завтра, уходит напоминание — неявок меньше.'],
  ['19:00', 'Вечерняя сводка: что сделано за день. А в «Потенциале лечения» — кого из «подумаю» позвать первым.'],
]

/** Кнопка «Посмотреть демо», пока не знаем, включено ли демо: место занято, не видна, не нажимается и не читается диктором. */
const WAITING = { 'aria-hidden': true, tabIndex: -1, style: { visibility: 'hidden' }, 'data-waiting': '' } as const

export function About() {
  const { active, pastHero, atContacts } = useScrollState()
  const year = new Date().getFullYear()
  const demo = useDemoState()
  const ABOUT_CONTACTS = useContacts()
  return (
    <div className="about">
      <div className="about-progress" aria-hidden="true" />
      <header className="about-top">
        <a className="about-brand" href="/" aria-label="Tish — на главную tish.kg">
          <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={20} height={30} /> Tish</a>
        <nav className="about-top-links" aria-label="Разделы">
          <a href="/">Записаться к стоматологу</a>
          <a href="/tour">Тур по Tish</a>
          <a href="#contacts">Контакты</a>
          <a href="/login">Вход для клиники</a>
          <a className="about-btn primary small" href={START}>{OFFER}</a>
        </nav>
      </header>

      <main>
        <section id="start" className="about-slide about-hero" aria-labelledby="about-title">
          <div className="hero-bg" aria-hidden="true"><i /><i /><i /></div>
          <div className="hero-tooth" aria-hidden="true" />
          <div className="about-inner hero-grid">
            <div className="hero-copy" data-reveal>
              <p className="about-eyebrow pill"><span className="live-dot" aria-hidden="true" /> Программа для стоматологий Кыргызстана</p>
              <h1 id="about-title">Сколько пациентов вы теряете, потому что <span className="about-hl">не успели ответить?</span></h1>
              <p className="about-lead"><strong>Tish — программа для стоматологии, которая работает за вас круглосуточно.</strong> Для
                частного врача и для большой клиники.</p>
              <div className="about-ctas">
                <a className="about-btn primary" href={START}>{OFFER}</a>
                {/* Пока /web/demo не ответил — кнопка-заглушка того же размера, невидимая: страница не прыгает */}
                {demo !== false && <a className="about-btn" href={DEMO_PATH} {...(demo ? {} : WAITING)}><span aria-hidden="true">👀</span> Посмотреть демо</a>}
                <a className="about-btn" href={ABOUT_CONTACTS.whatsapp} target="_blank" rel="noopener noreferrer">
                  <span aria-hidden="true">💬</span> Написать нам в WhatsApp</a>
              </div>
              <p className="about-note">Tish бесплатный — без оплаты и пробного срока, клиника готова за 5 минут, с телефона или компьютера</p>
              <a className="about-btn about-tour-btn" href="/tour"><span className="tour-ico" aria-hidden="true">▶</span><span className="tour-txt">Тур по Tish — 2 минуты<small>9 шагов со скриншотами</small></span></a>
            </div>
            <HeroShots />
          </div>
          <a className="about-scroll" href="#idea" aria-label="Листайте вниз"><span aria-hidden="true">↓</span></a>
        </section>

        <Marquee rows={MARQUEE} />

        <section id="idea" className="about-slide about-statement" aria-labelledby="about-idea">
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-idea"><ScrollWords text="Хорошая клиника держится не только на лечении" accent={['не', 'только', 'на', 'лечении']} /></h2>
            <ul className="about-promises">
              <li><span aria-hidden="true">🧑‍⚕️</span><span>Ни один пациент <strong>не потерялся</strong></span></li>
              <li><span aria-hidden="true">📅</span><span>Ни одна запись <strong>не забыта</strong></span></li>
              <li><span aria-hidden="true">💰</span><span>Каждый сом <strong>на своём месте</strong></span></li>
            </ul>
            <ul className="about-stats" aria-label="Tish в цифрах">
              <Stat value={24} suffix="/7" label="запись и ответы бота" />
              <Stat value={5} suffix=" мин" label="и клиника готова" />
              <Stat value={2} suffix=" языка" label="русский и кыргызский" />
              <Stat value={0} suffix=" сом" label="без оплаты и пробного срока" />
            </ul>
          </div>
        </section>

        {/* «Знакомо?» (2026-12-17, идея с сайта-конкурента): три боли клиники — до рассказа о частях Tish */}
        <section id="pains" className="about-slide about-statement" aria-labelledby="about-pains">
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-pains">Знакомо?</h2>
            <ul className="about-pains">
              {PAINS.map(([ico, title, text]) => (
                <li key={title}><span className="ico" aria-hidden="true">{ico}</span><strong>{title}</strong><span>{text}</span></li>
              ))}
            </ul>
            <p className="about-lead"><strong>Tish собирает это в одно место</strong> — и напоминает за вас.</p>
          </div>
        </section>

        {PARTS.map((p, i) => (<Fragment key={p.id}>
          {p.id === 'atlas' && (
            <div className="about-banner" data-reveal>
              <p>Сделано в Кыргызстане — <strong>вместе с практикующими стоматологами</strong></p>
              <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={120} height={114} loading="lazy" />
            </div>
          )}
          <section id={p.id} className={`about-slide about-part${i % 2 ? ' flip' : ''}${p.tone ? ` tone-${p.tone}` : ''}`}
            aria-labelledby={`about-${p.id}`}>
            <span className="part-ghost num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <div className="about-inner part-grid">
              <div className="part-copy" data-reveal>
                <p className="about-eyebrow"><span className="num">{String(i + 1).padStart(2, '0')}</span> {p.eyebrow}</p>
                <h2 id={`about-${p.id}`}>{p.title}</h2>
                <p className="about-lead">{p.text}</p>
                {p.points && <ul className="about-points">{p.points.map((x) => <li key={x}>{x}</li>)}</ul>}
              </div>
              <div className="part-vis" data-reveal>
                <VisualView v={p.visual} />
                {p.chip && <span className="part-chip" aria-hidden="true">{p.chip}</span>}
              </div>
            </div>
          </section>
        </Fragment>))}

        <section id="channels" className="about-slide about-statement about-hub" aria-labelledby="about-channels">
          <div className="about-inner narrow" data-reveal>
            <p className="about-eyebrow pill">Все пути пациента</p>
            <h2 id="about-channels">Откуда бы ни пришёл пациент — <span className="about-hl">запись в одном расписании</span></h2>
            <p className="about-lead">Бот, сайт, каталог, Instagram, звонок — всё попадает в один день врача.</p>
            <HubScene />
          </div>
        </section>

        {/* «Один день с Tish» (2026-12-17): что программа делает сама за день — только то, что есть в коде */}
        <section id="day" className="about-slide about-statement" aria-labelledby="about-day">
          <div className="about-inner narrow" data-reveal>
            <p className="about-eyebrow pill">Пример дня</p>
            <h2 id="about-day">Один день с Tish</h2>
            <ol className="about-day">
              {DAY.map(([time, text]) => <li key={time}><time className="num">{time}</time><span>{text}</span></li>)}
            </ol>
          </div>
        </section>

        <section id="scale" className="about-slide about-statement" aria-labelledby="about-scale">
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-scale">И частному врачу, и большой клинике</h2>
            <div className="about-cards">
              <div className="about-card"><span className="ico" aria-hidden="true">🧑‍⚕️</span><strong>Частный врач</strong><span>одно кресло — запись, медкарта и касса в телефоне</span></div>
              <div className="about-card"><span className="ico" aria-hidden="true">🏥</span><strong>Большая клиника</strong><span>десятки сотрудников — у каждого свои права</span></div>
            </div>
            <p className="about-lead">Работаете в другой программе или в Excel — <strong>перенесём пациентов и записи</strong>. Не хватает чего-то — <strong>скажите, сделаем</strong>.</p>
          </div>
        </section>


        <section id="how" className="about-slide about-statement" aria-labelledby="about-how">
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-how">Как начать за 5 минут</h2>
            <ol className="about-steps">
              {HOW.map(([title, text], i) => (
                <li key={title}><span className="num" aria-hidden="true">{i + 1}</span><span><strong>{title}</strong>{text}</span></li>
              ))}
            </ol>
            {/* Две кнопки (2026-12-11): сами — регистрация; с нами — «Помогите подключить» вместо мелкой ссылки «Оставьте заявку» */}
            <div className="about-ctas center">
              <a className="about-btn primary" href={START}>{OFFER}</a>
              <a className="about-btn" href={HELP_FORM}>{HELP_OFFER}</a>
            </div>
            <p className="about-note">Не хотите сами? Оставьте номер — позвоним, подключим и перенесём пациентов из Excel или другой программы.</p>
          </div>
        </section>

        <section id="faq" className="about-slide about-statement" aria-labelledby="about-faq">
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-faq">Частые вопросы</h2>
            <div className="about-faq">
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </div>
          </div>
        </section>

        <section id="contacts" className="about-slide about-final" aria-labelledby="about-final">
          <div className="final-bg" aria-hidden="true"><i /><i /></div>
          <div className="about-inner narrow" data-reveal>
            <h2 id="about-final">Меньше рутины — <span className="about-hl">больше пациентов и спокойствия</span></h2>
            <p className="about-lead">{FREE_LINE} Клиника создаётся за пару минут,
              а с переносом данных и настройкой поможем — просто напишите.</p>
            <div className="about-ctas center">
              <a className="about-btn primary big with-tishka" href={START}>
                <img src={`${import.meta.env.BASE_URL}tishka-icon.svg`} alt="" width={26} height={39} />{OFFER}</a>
              {demo !== false && <a className="about-btn big" href={DEMO_PATH} {...(demo ? {} : WAITING)}><span aria-hidden="true">👀</span> Посмотреть демо</a>}
              <a className="about-btn big" href={ABOUT_CONTACTS.whatsapp} target="_blank" rel="noopener noreferrer">
                <span aria-hidden="true">💬</span> Написать нам в WhatsApp</a>
            </div>
            <h3 className="about-contacts-title">Контакты</h3>
            <ul className="about-contacts">
              <li><a href={ABOUT_CONTACTS.instagram} target="_blank" rel="noopener noreferrer">
                <span className="ico" aria-hidden="true">📸</span><span><small>Instagram</small>{' '}<strong>{TISH_INSTAGRAM_NAME}</strong></span></a></li>
              <li><a href={ABOUT_CONTACTS.whatsapp} target="_blank" rel="noopener noreferrer">
                <span className="ico" aria-hidden="true">💬</span><span><small>WhatsApp</small>{' '}<strong className="num">{ABOUT_CONTACTS.whatsappNumber}</strong></span></a></li>
              <li><a href={ABOUT_CONTACTS.telegram} target="_blank" rel="noopener noreferrer">
                <span className="ico" aria-hidden="true">✈️</span><span><small>Telegram</small>{' '}<strong>{ABOUT_CONTACTS.telegramName}</strong></span></a></li>
              <li><a href={ABOUT_CONTACTS.phone}>
                <span className="ico" aria-hidden="true">📞</span><span><small>Телефон</small>{' '}<strong className="num">{ABOUT_CONTACTS.phoneNumber}</strong></span></a></li>
            </ul>
            <p className="about-site"><a href="/">tish.kg</a></p>
          </div>
        </section>
      </main>

      <footer className="about-footer">
        <a href="/">tish.kg</a> · <a href="/tour">Тур по Tish</a> · <a href="/compare">Сравнение программ</a> · <a href="/">Записаться к стоматологу</a> · <a href="/login">Вход для клиники</a> · <a href={LAB_CABINET}>Кабинет лаборатории</a> · <a href="/privacy">Конфиденциальность</a> · <a href="/terms">Условия</a> · © {year} Tish
        <br /><span className="legal-entity">{legalLine()}</span>
      </footer>

      {/* Точки справа (компьютер): где я и переход к любому слайду */}
      <nav className="about-dots" aria-label="Слайды">
        {NAV.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-label={label} aria-current={active === id ? 'true' : undefined}><span>{label}</span></a>
        ))}
      </nav>

      {/* Телефон: кнопки всегда под пальцем — после первого экрана и до контактов */}
      <div className={`about-sticky${pastHero && !atContacts ? ' shown' : ''}`} aria-hidden={!pastHero || atContacts}>
        <a className="about-btn" href={ABOUT_CONTACTS.whatsapp} target="_blank" rel="noopener noreferrer" tabIndex={pastHero && !atContacts ? 0 : -1}>WhatsApp</a>
        <a className="about-btn primary" href={START} tabIndex={pastHero && !atContacts ? 0 : -1}>{OFFER}</a>
      </div>
    </div>
  )
}
