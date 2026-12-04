/**
 * Что уточнить, когда сравниваете цены (бэклог 2026-12-01 «Идеи с сайта olio.kg», п. 3): у одной клиники цена — только
 * имплант, у другой — с коронкой и КТ. Чек-лист вопросов к клинике — на страницах цен имплантации, протезирования и брекетов
 * и во «Втором мнении» у пациента при просмотре предложений. Только вопросы — без медсоветов и без оценок клиник.
 */
import type { ChecklistKind } from './priceChecklistKind'

type Lang = 'ru' | 'ky' | 'en'

const COMMON = {
  ru: ['Это цена «от» или итоговая — и от чего она может вырасти', 'Нужен ли снимок или КТ, и входит ли он в цену',
    'Какая гарантия и что она покрывает', 'Сколько визитов понадобится и можно ли платить по этапам или в рассрочку'],
  ky: ['Бул «...дан баштап» баасыбы же акыркы баасыбы — жана эмнеден кымбаттап кетиши мүмкүн', 'Сүрөт же КТ керекпи жана ал баага киреби',
    'Кандай кепилдик жана ал эмнени камтыйт', 'Канча жолу келүү керек жана этап менен же бөлүп төлөсө болобу'],
  en: ['Is this a “from” price or the final one — and what could make it higher', 'Is an X-ray or CT needed, and is it included',
    'What warranty is there and what it covers', 'How many visits it takes and whether you can pay in stages or in installments'],
}

const ITEMS: Record<Exclude<ChecklistKind, 'GENERAL'>, Record<Lang, string[]>> = {
  IMPLANT: {
    ru: ['Входят ли в цену абатмент (формирователь) и коронка — или это только сам имплант', 'Какой бренд и страна импланта',
      'Нужен ли КТ и входит ли он в цену', 'Сколько стоит наращивание кости или синус-лифтинг, если понадобятся',
      'Будет ли временный зуб, пока имплант приживается', 'Гарантия — на имплант и на коронку отдельно'],
    ky: ['Баага абатмент (формирователь) жана таажы киреби — же бул импланттын гана баасыбы', 'Импланттын бренди жана өлкөсү',
      'КТ керекпи жана ал баага киреби', 'Сөөктү өстүрүү же синус-лифтинг керек болсо — канча турат',
      'Имплант бүтүп жатканда убактылуу тиш болобу', 'Кепилдик — имплантка жана таажыга өзүнчө'],
    en: ['Are the abutment (healing cap) and crown included — or is it only the implant itself', 'Which implant brand and country',
      'Is a CT scan needed and is it included', 'How much bone grafting or a sinus lift costs, if needed',
      'Will there be a temporary tooth while the implant heals', 'Warranty — separately for the implant and the crown'],
  },
  CROWN: {
    ru: ['Из какого материала коронка: металлокерамика, цирконий, E.max', 'Входит ли подготовка зуба — лечение каналов, вкладка',
      'Входит ли временная коронка', 'Кто делает коронку — своя или сторонняя лаборатория, сколько ждать',
      'Гарантия на коронку и что будет, если она сколется'],
    ky: ['Таажы кайсы материалдан: металлокерамика, цирконий, E.max', 'Тишти даярдоо киреби — каналдарды дарылоо, вкладка',
      'Убактылуу таажы киреби', 'Таажыны ким жасайт — өз же башка лаборатория, канча күтүү керек',
      'Таажыга кепилдик жана сынып калса эмне болот'],
    en: ['What the crown is made of: porcelain-fused-to-metal, zirconia, E.max', 'Is tooth preparation included — root canal, post',
      'Is a temporary crown included', 'Who makes the crown — their own or an outside lab, and how long it takes',
      'Crown warranty and what happens if it chips'],
  },
  BRACES: {
    ru: ['Что входит в цену: консультация, снимки, слепки или сканирование', 'Сколько стоит каждый визит коррекции и как часто он нужен',
      'Сколько примерно продлится лечение', 'Входит ли ретейнер после снятия брекетов',
      'Сколько стоит переклеить отклеившийся брекет', 'Какие брекеты: металлические, керамические, сапфировые или элайнеры'],
    ky: ['Баага эмне кирет: консультация, сүрөттөр, калып же сканерлөө', 'Ар бир оңдоо визити канча турат жана канча жолу керек',
      'Дарылоо болжол менен канча убакытка созулат', 'Брекеттер алынгандан кийин ретейнер киреби',
      'Түшүп калган брекетти кайра чаптоо канча турат', 'Кайсы брекеттер: металл, керамика, сапфир же элайнерлер'],
    en: ['What the price includes: consultation, X-rays, impressions or scanning', 'How much each adjustment visit costs and how often it is needed',
      'Roughly how long treatment will take', 'Is a retainer included after the braces come off',
      'How much it costs to re-glue a loose bracket', 'Which braces: metal, ceramic, sapphire or aligners'],
  },
}

const TITLE = { ru: 'Что уточнить, когда сравниваете цены', ky: 'Бааларды салыштырганда эмнени тактоо керек', en: 'What to ask when comparing prices' }
const SUB = {
  ru: 'Цены разных клиник часто включают разное. Спросите — и сравнивайте одинаковое:',
  en: 'Prices at different clinics often include different things. Ask — and compare like with like:',
  ky: 'Ар кайсы клиникалардын баасына ар башка нерселер кирет. Сураңыз — жана бирдейин салыштырыңыз:',
}

export function PriceChecklist({ kind, lang = 'ru', className = 'site-card price-checklist', open }: {
  kind: ChecklistKind; lang?: Lang; className?: string; open?: boolean
}) {
  const items = kind === 'GENERAL' ? COMMON[lang] : [...ITEMS[kind][lang], ...COMMON[lang].slice(0, 1)]
  return (
    <details className={className} open={open}>
      <summary><strong>✅ {TITLE[lang]}</strong></summary>
      <p className="hint">{SUB[lang]}</p>
      <ul className="checklist">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </details>
  )
}
