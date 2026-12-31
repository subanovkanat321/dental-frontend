import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { LAB_CABINET, LAB_PAGE, LAB_SIGNUP } from '../lib/brand'
import { DEMO_PATH } from '../lib/demo'
import { homeSignupLink } from '../lib/referral'
import { Img } from './aboutFrames'
import { deskShot } from './aboutShots'
import { useDemoEnabled, type SiteLang } from './web'
import './homeDoors.css'

type Door = { eyebrow: string; title: string; lead: string; facts: [LineIconName, string][]; signup: string; login: string; more: string; shot: string }
type Texts = { title: string; clinic: Door & { tour: string; demo: string }; lab: Door }

const TEXTS: Record<SiteLang, Texts> = {
  ru: {
    title: 'Работаете в стоматологии?',
    clinic: {
      eyebrow: 'Для клиник и врачей', title: 'Программа для стоматологии',
      lead: 'Пациенты записываются сами, а расписание, медкарты и касса — в одном приложении. Сейчас бесплатно.',
      facts: [
        ['calendar', 'Расписание и напоминания пациентам в Telegram'],
        ['tooth', 'Медкарта: карта зубов в 3D, план лечения, снимки'],
        ['money', 'Касса, зарплата врачей и склад'],
        ['globe', 'Свой сайт и место на карте tish.kg'],
      ],
      signup: 'Регистрация клиники', login: 'Вход', more: 'Всё о Tish', tour: 'Тур за 2 минуты', demo: 'Посмотреть демо',
      shot: 'Расписание клиники на компьютере: день врача, следующий пациент и «Требует внимания»',
    },
    lab: {
      eyebrow: 'Для зубных техников', title: 'Кабинет лаборатории',
      lead: 'Наряды клиник приходят сами, а клиника видит, что готово, — без звонков.',
      facts: [
        ['orders', 'Заказы всех клиник: этапы, сроки, примерки'],
        ['team', 'Техник видит свои задания и заработок'],
        ['money', 'Кто из клиник должен, расходы и склад'],
        ['globe', 'Своя страница: прайс и фото работ'],
      ],
      signup: 'Регистрация лаборатории', login: 'Вход', more: 'Что умеет кабинет',
      shot: 'Кабинет лаборатории на компьютере: что сдать сегодня, срочные заказы и новые наряды клиник',
    },
  },
  ky: {
    title: 'Стоматологияда иштейсизби?',
    clinic: {
      eyebrow: 'Клиникаларга жана дарыгерлерге', title: 'Стоматология үчүн программа',
      lead: 'Бейтаптар өздөрү жазылат, ал эми жадыбал, медкарталар жана касса — бир жерде. Азыр акысыз.',
      facts: [
        ['calendar', 'Жадыбал жана бейтаптарга Telegram аркылуу эскертүүлөр'],
        ['tooth', 'Медкарта: 3D тиш картасы, дарылоо планы, сүрөттөр'],
        ['money', 'Касса, дарыгерлердин айлыгы жана кампа'],
        ['globe', 'Өз сайты жана tish.kg картасындагы орду'],
      ],
      signup: 'Клиниканы каттоо', login: 'Кирүү', more: 'Tish жөнүндө баары', tour: '2 мүнөттүк тур', demo: 'Демону көрүү',
      shot: 'Компьютердеги клиниканын жадыбалы: дарыгердин күнү жана кийинки бейтап',
    },
    lab: {
      eyebrow: 'Тиш техниктерине', title: 'Лаборатория кабинети',
      lead: 'Клиникалардын наряддары өзү келет, клиника эмне даяр экенин чалбай эле көрөт.',
      facts: [
        ['orders', 'Бардык клиникалардын заказдары: этаптар, мөөнөттөр, ченөөлөр'],
        ['team', 'Техник өз иштерин жана тапкан акчасын көрөт'],
        ['money', 'Кайсы клиника карыз, чыгымдар жана кампа'],
        ['globe', 'Өз баракчаңыз: баалар жана иштердин сүрөттөрү'],
      ],
      signup: 'Лабораторияны каттоо', login: 'Кирүү', more: 'Кабинет эмне кыла алат',
      shot: 'Компьютердеги лаборатория кабинети: бүгүн эмне тапшыруу керек, шашылыш заказдар жана жаңы наряддар',
    },
  },
  en: {
    title: 'Work in dentistry?',
    clinic: {
      eyebrow: 'For clinics and dentists', title: 'Software for dental clinics',
      lead: 'Patients book themselves; schedule, records and payments live in one app. Free for now.',
      facts: [
        ['calendar', 'Schedule and patient reminders in Telegram'],
        ['tooth', 'Records: 3D tooth chart, treatment plan, X-rays'],
        ['money', 'Payments, staff pay and stock'],
        ['globe', 'Your own site and a place on the tish.kg map'],
      ],
      signup: 'Register a clinic', login: 'Log in', more: 'All about Tish', tour: '2-minute tour', demo: 'See the demo',
      shot: 'Clinic schedule on a computer: the dentist’s day and the next patient',
    },
    lab: {
      eyebrow: 'For dental technicians', title: 'Lab workspace',
      lead: 'Orders from clinics arrive by themselves, and the clinic sees what’s ready — no calls.',
      facts: [
        ['orders', 'Orders from all clinics: stages, deadlines, try-ins'],
        ['team', 'Technicians see their tasks and earnings'],
        ['money', 'Who owes you, expenses and stock'],
        ['globe', 'Your own page: price list and photos of work'],
      ],
      signup: 'Register a lab', login: 'Log in', more: 'What it does',
      shot: 'Lab workspace on a computer: what to hand over today, urgent and new orders',
    },
  },
}

/**
 * Две двери на главной — клиникам и лабораториям (владелец, 2026-12-31: «в основной странице всё для пациентов… потом кнопки для
 * клиник, для лабов, но тоже сделать их заметными»). Полный рассказ — на /about и /labs, здесь — что это и вход.
 */
export function HomeDoors({ lang }: { lang: SiteLang }) {
  const t = TEXTS[lang]
  const demo = useDemoEnabled()
  return (
    <section className="home-wrap doors reveal" aria-labelledby="doors-title">
      <h2 id="doors-title">{t.title}</h2>
      <div className="doors-row">
        <DoorCard d={t.clinic} name="clinics" shot="day" about="/about" signup={homeSignupLink('home')} login="/login"
          extra={[['/tour', t.clinic.tour], ...(demo ? [[DEMO_PATH, t.clinic.demo] as [string, string]] : [])]} />
        <DoorCard d={t.lab} name="labs" shot="lab-home" about={LAB_PAGE} signup={LAB_SIGNUP} login={LAB_CABINET} />
      </div>
    </section>
  )
}

function DoorCard({ d, name, shot, about, signup, login, extra = [] }: {
  d: Door; name: 'clinics' | 'labs'; shot: string; about: string; signup: string; login: string; extra?: [href: string, text: string][]
}) {
  return (
    <div id={`for-${name}`} className={`door is-${name}`} role="group" aria-labelledby={`door-${name}`}>
      <div className="door-copy">
        <p className="door-eyebrow">{d.eyebrow}</p>
        <h3 id={`door-${name}`}>{d.title}</h3>
        <p className="door-lead">{d.lead}</p>
        <ul className="door-facts">
          {d.facts.map(([icon, text]) => <li key={icon}><span aria-hidden="true"><LineIcon name={icon} /></span>{text}</li>)}
        </ul>
        <div className="door-actions">
          <a className="home-btn home-btn-primary" href={signup}>{d.signup}</a>
          <a className="home-btn" href={login} aria-label={`${d.login}: ${d.title}`}>{d.login}</a>
        </div>
        <p className="door-links">
          <a href={about}>{d.more} →</a>
          {extra.map(([href, text]) => <a key={href} href={href}>{text} →</a>)}
        </p>
      </div>
      <a className="door-shot" href={about} tabIndex={-1} aria-hidden="true"><Img shot={deskShot(shot, d.shot)} /></a>
    </div>
  )
}
