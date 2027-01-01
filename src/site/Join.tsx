import { rememberAppOpened } from '../lib/appOpened'
import { Select } from '../layout/Select'
import { CITIES } from '../lib/clinicSearch'
import { useEffect, useState, type FormEvent } from 'react'

import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput } from '../clinic/phone'
import { SiteHeader } from './SiteHeader'
import { TishHero } from './TishHero'
import { FREE_LINE, HELP_OFFER, LAB_PAGE, MOVE_NOT, MOVE_TERM, MOVE_WHAT, OFFER, signupLink } from '../lib/brand'
import { LOGO_BIG } from '../lib/logo'
import { refFromUrl } from '../lib/referral'
import { getJson, inAppBrowser, type Links, type ReferralInvite } from './web'
import { waLink } from '../lib/phone'
import { MOVE_TEMPLATE_PATH } from '../lib/texts'

/** Галочка в заявке «Помогите подключить» — этим же текстом уходит в message заявки (его видно в «Платформа → Клиники»). */
const MOVE_PATIENTS = 'Перенести пациентов из Excel или другой программы'

/** Пришли по кнопке «Перенести пациентов» (/join?move=1#form, блок «Переезд» на /about) — галочка переноса уже стоит. */
const moveAsked = () => new URLSearchParams(window.location.search).has('move')

/** Что входит в бесплатный Tish — всё; WhatsApp честно: за сообщения платит клиника Meta, не Tish. */
const FREE_INCLUDED = [
  'Все функции: запись, бот, напоминания, медкарта, касса, склад, аналитика',
  'Без ограничений по врачам, сотрудникам и пациентам',
  'Без пробного срока, предоплаты и договора на год',
  'Ваши данные — ваши: выгрузка пациентов и записей в любой момент',
]

/** Плашки вокруг зуба на первом экране — только то, что есть в Tish (без цифр в сомах: на /join цен нет). */
const JOIN_CHIPS = ['📲 Запись в Telegram 24/7', '🔔 Напоминание накануне', '🌐 Свой сайт клиники', '🗣 Русский и кыргызский']

const FEATURES: [string, string, string][] = [
  ['🌐', 'Свой сайт клиники', 'Готовый сайт tish.kg/ваша-клиника: врачи, цены, фото, отзывы и онлайн-запись — сразу заполнен, без программиста.'],
  ['🔎', 'Пациенты находят вас', 'Клиника — в каталоге tish.kg и в Google: пациенты ищут по услуге, цене и свободному времени.'],
  ['📲', 'Запись в Telegram', 'Пациент выбирает врача, услугу и время сам — врач подтверждает одним нажатием.'],
  ['⏰', 'Напоминания', 'Бот напоминает накануне и за два часа: меньше неявок.'],
  ['🦷', 'Карта зубов и план лечения', 'У каждого пациента — зубы, заметки к визитам и план с ценами.'],
  ['💰', 'Касса и отчёты', 'Выручка по врачам и способам оплаты, отчёт в Excel.'],
  ['📦', 'Склад', 'Остатки материалов и сигнал «заканчивается».'],
  ['🧑‍⚕️', 'Вся команда', 'Врачи, регистратура и руководитель — у каждого свои права.'],
]

/**
 * Страница для клиник (/join): что умеет приложение и «Регистрация клиники» — сама на /start (с 2026-11-16; метка from=join).
 * Вторая кнопка — «Помогите подключить» (2026-12-11): к короткой заявке #form — клиника, имя, телефон, город и галочка
 * «перенести пациентов из Excel или другой программы» (уходит текстом в message; по ссылке /join?move=1#form уже стоит, под ней —
 * что и за сколько перенесём). Владельцу платформы приходит уведомление.
 * С 2026-11-25 Tish бесплатный для всех: вместо «Сколько стоит» — блок «Бесплатно» (что входит — всё), цен и сроков нет. Форма заявки — вторичный путь «Помогите подключить»: её разбирает
 * владелец платформы в «Платформа → Клиники». Поле-ловушка website — от ботов: человек его не видит.
 * <p>
 * По ссылке-приглашению другой клиники (/join?ref=<код>, «Клиника приводит клинику») — сверху «Вас пригласила клиника
 * «…»», и «Регистрация клиники» ведёт на /start?ref=<код>: регистрация запишется приглашённой.
 * Код неизвестен — страница как обычно.
 */
export function Join() {
  const [solo, setSolo] = useState(false)
  // Поля — без React-состояния (значения читаются при отправке): на Android во встроенном браузере
  // Instagram клавиатура закрывалась после первой буквы. Меньше перерисовок во время набора — и без
  // автозаполнения (autoComplete=off): его подсказка в браузере Instagram и сбивает клавиатуру.
  const [phone, setPhone] = useState('')
  const [links, setLinks] = useState<Links>({})
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [invite, setInvite] = useState<{ code: string; data: ReferralInvite } | null>(null)
  useEffect(() => {
    const code = refFromUrl()
    if (code) void getJson<ReferralInvite>(`/web/referral?code=${code}`).then(({ data }) => setInvite(data ? { code, data } : null))
  }, [])
  const startHref = invite ? `/start?ref=${invite.code}` : signupLink('join')
  const [move, setMove] = useState(moveAsked)
  useEffect(() => {
    document.title = 'Tish — запись пациентов для стоматологии'
    if (inAppBrowser()) void getJson<Links>('/web/links').then(({ data }) => setLinks(data ?? {}))
    // Пришли по ссылке /join#form (со страницы /go) — к форме, когда страница дорисовалась
    if (window.location.hash) setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView(), 0)
  }, [])
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const field = (k: string) => String(data.get(k) ?? '')
    setErrors({})
    setSending(true)
    try {
      const response = await fetch('/web/clinic-applications', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clinicName: field('clinicName'), contactName: field('contactName'), phone: phoneFromInput(phone), telegram: null,
          city: field('city'), doctors: null, message: move ? MOVE_PATIENTS : '', website: field('website'), consent, solo,
        }),
      })
      if (response.ok) {
        setSent(true)
        return
      }
      const problem = await response.json().catch(() => null) as { detail?: string; errors?: { field: string; message: string }[] } | null
      const fields = Object.fromEntries((problem?.errors ?? []).map((x) => [x.field, x.message]))
      setErrors(Object.keys(fields).length ? fields : { form: problem?.detail || 'Не получилось отправить — попробуйте ещё раз.' })
    } catch {
      setErrors({ form: 'Нет связи — проверьте интернет и попробуйте ещё раз.' })
    } finally {
      setSending(false)
    }
  }
  if (sent) {
    return (
      <main className="site-page">
        <SiteHeader signup={false} />
        <div className="site-message"><h1>Заявка отправлена</h1><p>Мы свяжемся с вами в ближайшее время, чтобы подключить клинику.</p>
          {/* Просили перенос — что приготовить, пока ждут звонка: таблица как есть или наш шаблон (открытая ссылка, без входа) */}
          {move && <>
            <p>Пока ждёте — приготовьте таблицу пациентов из Excel или выгрузку из прежней программы: пришлёте её нам, и перенесём
              за день. Удобнее сразу заполнить наш шаблон — в нём листы для всего, что переносим.</p>
            <p><a className="btn" href={MOVE_TEMPLATE_PATH} download="tish-perenos.xlsx">Скачать шаблон Excel</a></p>
          </>}
        </div>
      </main>
    )
  }
  const err = (k: string) => errors[k] && <p className="error">{errors[k]}</p>
  return (
    // Ноутбук (от 1000px): сверху шапка и зуб, ниже две колонки — слева о Tish и «Бесплатно», справа заявка в карточке
    <main className="site-page wide join-page tish-look">
      <SiteHeader signup={false} />
      {invite && (
        <div className="site-promo site-invite" role="note" aria-label="Приглашение">
          <h2>🎁 Вас пригласила клиника «{invite.data.clinicName}»</h2>
          <p>Tish бесплатный: всё приложение, без оплаты и пробного срока. Клиника готова за 5 минут.</p>
          <a className="btn primary" href={startHref}>{OFFER}</a>
        </div>
      )}
      {/* Первый экран в стиле /about (2026-12-17): зуб на фоне, крупный заголовок; логотип справа — на главную приложения */}
      <TishHero className="join-hero" pill="Для стоматологий и частных врачей"
        title={<>Запись пациентов для стоматологии — <span className="tl-grad">бесплатно</span></>}
        lead={<><strong>Пациенты записываются сами круглосуточно</strong> — в Telegram и на сайте клиники. Бот напоминает о приёме, а вы видите
          расписание, кассу и долги с телефона или компьютера. Клиника готова за 5 минут.</>}
        visual={(
          <a className="site-hero-home join-logo" href="/" onClick={rememberAppOpened} aria-label="Открыть Tish — расписание" title="Открыть расписание">
            <img src={LOGO_BIG} alt="" width={180} height={180} /></a>
        )}
        chips={JOIN_CHIPS}>
        <p className="site-ctas"><a className="btn primary" href={startHref}>{OFFER}</a>
          <a className="btn" href="#form">{HELP_OFFER}</a></p>
      </TishHero>
      <div className="site-cols join-cols">
        <div className="site-col">
          <h2>Что умеет</h2>
          <ul className="site-features">
            {FEATURES.map(([icon, title, text]) => <li key={title}><span className="ico" aria-hidden="true">{icon}</span><span><strong>{title}</strong><span>{text}</span></span></li>)}
          </ul>
          <a className="btn site-tour-btn" href="/tour"><span className="tour-ico" aria-hidden="true">▶</span><span className="tour-txt">Тур по Tish — 2 минуты<small>как выглядит программа: 9 шагов со скриншотами</small></span></a>
          {/* Tish бесплатный для всех (владелец, 2026-11-25): вместо цен — что входит. Якорь #tariffs — для старых ссылок */}
          <section id="tariffs" className="site-promo site-free" aria-label="Бесплатно">
            <h2>🎁 Бесплатно</h2>
            <p>{FREE_LINE}</p>
            <ul>{FREE_INCLUDED.map((x) => <li key={x}>{x}</li>)}</ul>
            <a className="btn primary" href={startHref}>{OFFER}</a>
          </section>
        </div>
        <aside className="site-col join-side" aria-label="Заявка на подключение">
          <h2 id="form">{HELP_OFFER}</h2>
          {/* Сами — главный путь: крупной карточкой с кнопкой, а не ссылкой в тексте (владелец 2026-11-27: «незаметно») */}
          <div className="join-self">
            <p><strong>Быстрее — самим, за минуту.</strong> Найдите свою клинику, адрес и контакты подставятся сами.</p>
            <a className="btn primary join-self-btn" href={startHref}>{OFFER} →</a>
          </div>
          <p className="hint">Не хотите сами? Оставьте номер — позвоним, подключим, перенесём ваших пациентов и запустим за день. Бесплатно.</p>
          {inAppBrowser() && (
            <p className="tone-wait">Открыли из Instagram? Если клавиатура закрывается — нажмите ⋮ вверху → «Открыть в браузере»
              {links.supportWhatsapp && <> или <a href={waLink(links.supportWhatsapp, 'Здравствуйте! Хотим подключить клинику к Tish.')}>напишите нам в WhatsApp</a></>}.</p>
          )}
          <form className="form site-card" aria-label="Заявка клиники" onSubmit={(e) => void submit(e)}>
            <div className="segments" role="group" aria-label="Кто вы">
              <button type="button" aria-pressed={!solo} onClick={() => setSolo(false)}>Клиника</button>
              <button type="button" aria-pressed={solo} onClick={() => setSolo(true)}>Частный врач</button>
            </div>
            <label className="field"><span>{solo ? 'Кабинет (как вас найдут пациенты)' : 'Клиника'}</span>
              <input name="clinicName" maxLength={100} autoComplete="off" placeholder={solo ? 'Стоматолог Айгерим Садыкова' : 'Стоматология «Улыбка»'} /></label>
            {err('clinicName')}
            <label className="field"><span>Как к вам обращаться</span>
              <input name="contactName" maxLength={100} autoComplete="off" placeholder="Айгерим" /></label>
            {err('contactName')}
            <label className="field"><span>Телефон или WhatsApp</span><PhoneInput label="Телефон или WhatsApp" value={phone} onChange={setPhone} /></label>
            {err('phone')}
            {/* Город — из справочника (тот же, что в «О клинике» и фильтре каталога): без «г. Бишкек» и «бишкек» */}
            <label className="field"><span>Город</span>
              <Select name="city" defaultValue="">
                <option value="">Выберите город</option>
                {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="Другой">Другой город</option>
              </Select></label>
            {err('city')}
            {/* Короткая форма (2026-12-11): остальное спросим по телефону. Перенос — галочкой, а не комментарием */}
            <label className="check"><input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /> {MOVE_PATIENTS}</label>
            {/* Что именно перенесём и за сколько — там, где клиника на это соглашается (2027-01-02) */}
            {move && <p className="hint">Перенесём за день: {MOVE_WHAT}. {MOVE_TERM} {MOVE_NOT}</p>}
            <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Согласен(на), чтобы мои имя и телефон использовали, чтобы связаться со мной по заявке</label>
            {err('consent')}
            {errors.form && <p className="error" role="alert">{errors.form}</p>}
            <button type="submit" className="btn primary" disabled={sending}>Оставить заявку</button>
          </form>
        </aside>
      </div>
      <footer className="site-footer"><a href="/about">Для клиник: всё о Tish</a> · <a href="/tour">Тур по Tish</a> · <a href="/compare">Сравнение программ</a> · <a href="/login">Вход для клиники</a> · <a href={LAB_PAGE}>Для лабораторий</a> · <a href="/privacy">Конфиденциальность</a> · © {new Date().getFullYear()} Tish</footer>
    </main>
  )
}
