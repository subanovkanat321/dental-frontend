import { audienceOf, kidsFrom } from '../lib/clinicSite'
import { Band, SectionHead } from './ClinicSections'
import type { ClinicPage } from './web'

type Lang = 'ru' | 'ky' | 'en'

const TEXTS = {
  ru: {
    eyebrow: 'Для родителей', title: 'Первый визит — знакомство',
    lead: 'Первый приём можно сделать спокойным знакомством: ребёнок привыкает к кабинету и врачу, а лечение — если оно нужно — в другой раз.',
    steps: [
      { icon: '👋', title: 'Знакомимся', text: 'Ребёнок осматривается в кабинете, садится в кресло, рассматривает зеркальце — в своём темпе.' },
      { icon: '🔍', title: 'Смотрим зубки', text: 'Врач осматривает зубы и рассказывает вам, что увидел, — понятно и без спешки с решениями.' },
      { icon: '🪥', title: 'Учимся ухаживать', text: 'Подскажем, как чистить зубы в этом возрасте, и ответим на ваши вопросы.' },
      { icon: '🤝', title: 'Решаем вместе', text: 'Если нужно лечение, врач расскажет о вариантах и стоимости — решение за вами.' },
    ],
    price: (som: string) => `Адаптационный визит — от ${som} сом`,
    book: 'Записаться на знакомство',
    kidsFrom: (from: number) => (from === 0 ? 'Принимаем детей с первых месяцев' : `Принимаем детей с ${from} ${from === 1 ? 'года' : 'лет'}`),
  },
  ky: {
    eyebrow: 'Ата-энелер үчүн', title: 'Биринчи келүү — таанышуу',
    lead: 'Биринчи кабыл алууну тынч таанышуу кылсаңыз болот: бала кабинетке жана дарыгерге көнөт, ал эми дарылоо — керек болсо — кийинки жолу.',
    steps: [
      { icon: '👋', title: 'Таанышабыз', text: 'Бала кабинетти карап, креслого отуруп, күзгүчөнү карайт — өз ыргагында.' },
      { icon: '🔍', title: 'Тиштерди карайбыз', text: 'Дарыгер тиштерди карап, эмне көргөнүн сизге түшүнүктүү айтып берет, чечим кабыл алууга шаштырбайт.' },
      { icon: '🪥', title: 'Кам көрүүнү үйрөнөбүз', text: 'Бул жашта тишти кантип тазалоону айтып, суроолоруңузга жооп беребиз.' },
      { icon: '🤝', title: 'Чогуу чечебиз', text: 'Дарылоо керек болсо, дарыгер варианттарды жана баасын айтат — чечим сизде.' },
    ],
    price: (som: string) => `Адаптациялык келүү — ${som} сомдон`,
    book: 'Таанышууга жазылуу',
    kidsFrom: (from: number) => (from === 0 ? 'Балдарды алгачкы айлардан кабыл алабыз' : `Балдарды ${from} жаштан кабыл алабыз`),
  },
  en: {
    eyebrow: 'For parents', title: 'The first visit is getting to know each other',
    lead: 'The first visit can be a calm introduction: your child gets used to the room and the dentist, and treatment — if needed — comes another time.',
    steps: [
      { icon: '👋', title: 'Getting to know', text: 'Your child looks around the room, sits in the chair and checks out the little mirror — at their own pace.' },
      { icon: '🔍', title: 'Looking at the teeth', text: 'The dentist checks the teeth and tells you what they see — clearly, with no rush to decide.' },
      { icon: '🪥', title: 'Learning to care', text: 'We show how to brush teeth at this age and answer your questions.' },
      { icon: '🤝', title: 'Deciding together', text: 'If treatment is needed, the dentist explains the options and the cost — the decision is yours.' },
    ],
    price: (som: string) => `Introductory visit — from ${som} som`,
    book: 'Book an introductory visit',
    kidsFrom: (from: number) => (from === 0 ? 'We see children from birth' : `We see children from age ${from}`),
  },
}

/** «12 000» — как цены на странице. */
const som = (n: number) => n.toLocaleString('ru-RU').replace(/\s/g, ' ')

/** Цена «от» адаптационного (ознакомительного) визита из прайса клиники; нет такой услуги — null. */
function adaptationPrice(d: ClinicPage): number | null {
  const prices = d.services.filter((s) => s.priceSom != null && /адаптац|знакомств/i.test(s.name)).map((s) => s.priceSom!)
  return prices.length ? Math.min(...prices) : null
}

/**
 * «Первый визит — знакомство» (V310, только детская клиника): как проходит адаптационный приём — четыре шага карточками, цена
 * адаптационного визита из прайса (если есть) и запись. Только общие и правдивые слова: никаких «без боли» и «гарантий».
 */
export function ClinicFirstVisit({ d, lang, id, onBook }: { d: ClinicPage; lang: Lang; id: string; onBook?: (() => void) | null }) {
  if (audienceOf(d.profile) !== 'KIDS') return null
  const t = TEXTS[lang]
  const price = adaptationPrice(d)
  return (
    <Band id={id} labelledBy="cs-first-title" className="cs-first-band">
      <SectionHead id="cs-first-title" eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
      <ol className="cs-first-steps">
        {t.steps.map((s, i) => (
          <li key={s.title} className="cs-glass">
            <span className="cs-first-num" aria-hidden="true">{i + 1}</span>
            <span className="cs-first-icon" aria-hidden="true">{s.icon}</span>
            <strong>{s.title}</strong>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>
      {(price != null || onBook) && (
        <div className="cs-first-foot">
          {price != null && <p className="cs-first-price">{t.price(som(price))}</p>}
          {onBook && <button type="button" className="btn primary cs-pill" onClick={onBook}>{t.book}</button>}
        </div>
      )}
    </Band>
  )
}

/** «👶 Принимаем детей с 3 лет» в первом экране смешанной клиники, когда у врачей отмечен возраст; иначе ничего. */
export function KidsFromNote({ d, lang }: { d: ClinicPage; lang: Lang }) {
  // Детской клинике возраст уже показывает плитка «N+ лет — принимаем детей»
  const from = audienceOf(d.profile) === 'KIDS' ? null : kidsFrom(d)
  if (from == null) return null
  return <p className="cs-kids-from"><span aria-hidden="true">👶</span> {TEXTS[lang].kidsFrom(from)}</p>
}
