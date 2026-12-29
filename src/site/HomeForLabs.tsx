import { LAB_PAGE, LAB_SIGNUP } from '../lib/brand'
import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { Img } from './aboutFrames'
import { deskShot, phoneShot } from './aboutShots'

type Lang = 'ru' | 'ky'
type Texts = { eyebrow: string; title: [string, string]; lead: string; facts: [LineIconName, string][]; signup: string; more: string; shots: [string, string] }

const TEXTS: Record<Lang, Texts> = {
  ru: {
    eyebrow: 'Для зуботехнических лабораторий',
    title: ['Кабинет лаборатории: ', 'заказы, техники и деньги в одном месте'],
    lead: 'Наряды клиник приходят сами, работа переходит от техника к технику, а клиника видит, что готово, — без звонков.',
    facts: [
      ['orders', 'Заказы всех клиник — и тех, кто без Tish'],
      ['layers', 'Этапы: закончил один — начинает следующий'],
      ['team', 'Техник видит свои задания и заработок'],
      ['money', 'Кто из клиник должен и сколько платить техникам'],
      ['globe', 'Своя страница: прайс и фото работ'],
    ],
    signup: 'Регистрация лаборатории', more: 'Что умеет кабинет →',
    shots: ['Кабинет лаборатории на компьютере: что сдать сегодня, срочные заказы и новые наряды клиник', 'Задания техника в телефоне'],
  },
  ky: {
    eyebrow: 'Тиш техникалык лабораторияларга',
    title: ['Лаборатория кабинети: ', 'заказдар, техниктер жана акча бир жерде'],
    lead: 'Клиникалардын наряддары өзү келет, жумуш техниктен техникке өтөт, ал эми клиника эмне даяр экенин чалбай эле көрөт.',
    facts: [
      ['orders', 'Бардык клиникалардын заказдары — Tishсиз иштегендердики да'],
      ['layers', 'Этаптар: бири бүтсө — кийинкиси баштайт'],
      ['team', 'Техник өз иштерин жана тапкан акчасын көрөт'],
      ['money', 'Кайсы клиника карыз жана техниктерге канча төлөө керек'],
      ['globe', 'Өз баракчаңыз: баалар жана иштердин сүрөттөрү'],
    ],
    signup: 'Лабораторияны каттоо', more: 'Кабинет эмне кыла алат →',
    shots: ['Компьютердеги лаборатория кабинети: бүгүн эмне тапшыруу керек, шашылыш заказдар жана клиникалардын жаңы наряддары', 'Телефондогу техниктин иштери'],
  },
}

/**
 * Глава главной «Для зуботехнических лабораторий» (2026-12-28, владелец: «для основного сайта добавь про лаборатории, что
 * есть у нас такое») — после главы для клиник: коротко пять возможностей и снимок кабинета, подробно — на /labs.
 */
export function HomeForLabs({ lang }: { lang: Lang }) {
  const t = TEXTS[lang]
  return (
    <div className="hc">
      <section id="for-labs" className="home-wrap hc-intro reveal" aria-labelledby="hl-title">
        <div className="hc-intro-copy">
          <p className="hc-eyebrow">{t.eyebrow}</p>
          <h2 id="hl-title" className="hc-title">{t.title[0]}<span className="hc-hl">{t.title[1]}</span></h2>
          <p className="hc-lead">{t.lead}</p>
          <ul className="hl-facts">
            {t.facts.map(([icon, text]) => <li key={icon}><span aria-hidden="true"><LineIcon name={icon} /></span>{text}</li>)}
          </ul>
          <div className="hc-ctas">
            <a className="home-btn home-btn-primary hc-big" href={LAB_SIGNUP}>{t.signup}</a>
            <a className="hc-about" href={LAB_PAGE}>{t.more}</a>
          </div>
        </div>
        <div className="hc-intro-vis">
          <div className="hc-duo">
            <div className="hc-desktop"><Img shot={deskShot('lab-home', t.shots[0])} /></div>
            <div className="hc-phone"><Img shot={phoneShot('phone-lab-tasks', t.shots[1])} /></div>
          </div>
        </div>
      </section>
    </div>
  )
}
