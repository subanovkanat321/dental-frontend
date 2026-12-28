import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { ToothGlyph } from '../medical/ToothGlyph'
import type { ToothEndo, ToothState } from '../medical/toothStates'
import './patientShowcase.css'

const Atlas3dShowcase = lazy(() => import('./Atlas3dShowcase'))

type Lang = 'ru' | 'ky'

/**
 * Тексты — то, что пациент правда видит в Tish (сверено с кодом 2026-12-18):
 * - семья и приём (patient/app: Family, SoonCard): близкие с приёмами и осмотрами, перенос, талон, календарь, маршрут;
 * - «Мои зубы» (patient/care/TeethScreen): что сделано и что в плане, зуб в 3D;
 * - план лечения по этапам с ценами, «К оплате», «Ждёт вашего решения», «Посмотреть и согласиться» (там же plan*);
 * - «Отчёт о зубах» — PDF от врача (medical/ToothReport.tsx): формула зубов цветом с легендой, по каждому зубу — что сейчас
 *   и что делали, снимки, по галочке — план с ценами, подпись врача; язык пациента; уходит в бот, ссылкой или QR.
 *   Картинки 3D в PDF нет — поэтому и в макете её нет;
 * - бонусы клиники и «Пора на профилактический осмотр» (bonusAt, bonusSpend, checkDue) — бонусы, если клиника их включила.
 * Все данные в макетах вымышленные, в углу — «Пример».
 */
const TEXTS = {
  ru: {
    eyebrow: 'Что видит пациент',
    title: 'Своё лечение — наглядно',
    lead: 'Семья, приёмы, зубы, план с ценами и отчёт от врача — в Telegram и в кабинете пациента Tish. Бесплатно.',
    example: 'Пример',
    family: ['family', 'Вся семья — в одном кабинете', 'Дети, родители и вы: кто и когда записан, кому пора на осмотр. Записать близкого — одним нажатием.'],
    familyRows: [['А', 'Вы', 'Среда, 10:30 · профчистка'], ['Э', 'Эмир, 6 лет', 'Суббота, 12:00 · осмотр'], ['Б', 'Мама', 'Пора на осмотр']] as const,
    familyAdd: 'Добавить близкого',
    visit: ['visits', 'Приём — под рукой', 'Перенести или отменить, талон с QR, адрес на карте и напоминания — без звонков в клинику.'],
    visitWhen: 'В среду, 13 января, в 10:30', visitWhat: 'Профчистка · терапевт', visitDate: ['янв', '13', 'ср'], visitOk: 'Подтверждена',
    visitActions: ['Перенести', 'Талон', 'В календарь', 'Маршрут'],
    teeth: ['tooth', 'Мои зубы в 3D', 'Что сделано и что в плане. Нажмите на зуб — в 3D видно, как его лечили.'],
    open3d: 'Посмотреть в 3D',
    loading3d: 'Загружаем 3D…',
    legend: ['Кариес', 'Лечится', 'Пломба, каналы', 'Коронка', 'Имплант'],
    plan: ['list', 'План лечения с ценами', 'По этапам, с суммой к оплате — посмотреть и согласиться можно прямо с телефона.'],
    planName: 'Мой план лечения',
    planNew: 'Ждёт вашего решения',
    planRows: [['Этап 1', 'Лечение кариеса · зуб 36', 3500], ['Этап 2', 'Каналы · зуб 25', 7000], ['Этап 3', 'Имплант · зуб 46', 38000]] as const,
    planTotal: 'К оплате',
    planAgree: 'Посмотреть и согласиться',
    report: ['doc', 'Отчёт о зубах (PDF)', 'Врач присылает в бот или ссылкой: зубы цветом, что с каждым и что делали, снимки, по желанию — план с ценами. На русском или кыргызском.'],
    reportTitle: 'Отчёт о зубах',
    reportClinic: 'Стоматология «Пример»',
    reportLines: ['36 — кариес, лечим', '25 — каналы запломбированы', '46 — имплант'],
    reportSign: 'Подпись врача',
    care: ['gift', 'Бонусы и осмотры', 'Бонусы клиники за визиты (если клиника их даёт) и напоминание, когда пора на осмотр.'],
    bonus: 'бонусов в «Пример»',
    bonusSpend: 'Можно оплатить до 10% приёма',
    checkup: 'Пора на профилактический осмотр',
    jaw: ['layers', 'Вся челюсть: что вылечено и что в плане', 'Обе челюсти целиком: здоровые зубы, уже вылеченные и те, что ещё в плане лечения (бирюзовые).'],
    jawStat: ['здоровы', 'вылечено', 'в плане'],
    jawLegend: ['Здоров', 'Вылечено', 'Коронка', 'Имплант', 'В плане'],
    jawUp: 'Верхняя', jawDown: 'Нижняя',
    docs: ['receipt', 'Документы листом', 'Всё, что клиника отправляет пациенту, лежит в кабинете и в Telegram: открыть, скачать, переслать.'],
    docsTitle: 'Мои документы',
    docsRows: [['list', 'План лечения', '3 этапа · 48 500 сом'], ['doc', 'Отчёт о зубах', '18 декабря'], ['receipt', 'Квитанция об оплате', '3 500 сом'], ['signDoc', 'Договор на лечение', 'подписан'], ['check', 'Акт выполненных работ', '18 декабря'], ['note', 'Рекомендации после лечения', 'одним PDF']] as const,
    docsOpen: 'Открыть',
    chart: ['pulse', 'Медкарта, где отмечен каждый зуб', 'Не просто записи: на зубе — каналы и их длины, пломбы, коронки, снимки и вся история. Врач находит нужное за секунды.'],
    chartTitle: 'Зуб 36 · история',
    chartRows: [['Каналы', '3 канала · 20 / 21 / 19 мм'], ['Пломба', 'фотополимер, 18 декабря'], ['Снимки', '2 снимка: до и после'], ['Дальше', 'коронка — в плане']] as const,
    som: 'сом',
  },
  ky: {
    eyebrow: 'Бейтап эмнени көрөт',
    title: 'Өз дарылоосу — көрүнүктүү',
    lead: 'Үй-бүлө, кабыл алуулар, тиштер, баалары менен план жана дарыгердин отчёту — Telegram’да жана Tish бейтап кабинетинде. Акысыз.',
    example: 'Үлгү',
    family: ['family', 'Бүт үй-бүлө — бир кабинетте', 'Балдар, ата-эне жана сиз: ким качан жазылган, кимге кароого убакыт келди. Жакыныңызды жазуу — бир басуу менен.'],
    familyRows: [['А', 'Сиз', 'Шаршемби, 10:30 · тиш тазалоо'], ['Э', 'Эмир, 6 жаш', 'Ишемби, 12:00 · кароо'], ['Б', 'Апам', 'Кароого убакыт келди']] as const,
    familyAdd: 'Жакынымды кошуу',
    visit: ['visits', 'Кабыл алуу — кол алдыңызда', 'Жылдыруу же жокко чыгаруу, QR коду бар талон, картадагы дарек жана эскертмелер — клиникага чалбай эле.'],
    visitWhen: 'Шаршемби, 13-январь, 10:30', visitWhat: 'Тиш тазалоо · терапевт', visitDate: ['янв', '13', 'шш'], visitOk: 'Ырасталды',
    visitActions: ['Жылдыруу', 'Талон', 'Календарга', 'Маршрут'],
    teeth: ['tooth', 'Менин тиштерим 3D-де', 'Эмне жасалды жана эмне пландалган. Тишти басыңыз — 3D-де кантип дарыланганы көрүнөт.'],
    open3d: '3D-де көрүү',
    loading3d: '3D жүктөлүүдө…',
    legend: ['Кариес', 'Дарыланууда', 'Пломба, каналдар', 'Коронка', 'Имплант'],
    plan: ['list', 'Баалары менен дарылоо планы', 'Этаптар боюнча, төлөм суммасы менен — телефондон эле көрүп, макул болсо болот.'],
    planName: 'Менин дарылоо планым',
    planNew: 'Сиздин чечимиңизди күтүүдө',
    planRows: [['1-этап', 'Кариести дарылоо · 36-тиш', 3500], ['2-этап', 'Каналдар · 25-тиш', 7000], ['3-этап', 'Имплант · 46-тиш', 38000]] as const,
    planTotal: 'Төлөө',
    planAgree: 'Көрүп, макул болуу',
    report: ['doc', 'Тиштер боюнча отчёт (PDF)', 'Дарыгер ботко же шилтеме менен жөнөтөт: тиштер түс менен, ар биринде эмне бар жана эмне жасалды, сүрөттөр, кааласа — баалары менен план. Орусча же кыргызча.'],
    reportTitle: 'Тиштер боюнча отчёт',
    reportClinic: '«Үлгү» стоматологиясы',
    reportLines: ['36 — кариес, дарылап жатабыз', '25 — каналдар пломбаланды', '46 — имплант'],
    reportSign: 'Дарыгердин колу',
    care: ['gift', 'Бонустар жана кароолор', 'Кабыл алуу үчүн клиниканын бонустары (клиника берсе) жана кароого убакыт келгенде эскертүү.'],
    bonus: '«Үлгү» бонустары',
    bonusSpend: 'Кабыл алуунун 10% чейин төлөсө болот',
    checkup: 'Профилактикалык кароого убакыт келди',
    jaw: ['layers', 'Бүт жаак: эмне дарыланды жана эмне планда', 'Эки жаак тең: дени сак, дарыланган жана дарылоо планындагы (көгүш-жашыл) тиштер.'],
    jawStat: ['дени сак', 'дарыланды', 'планда'],
    jawLegend: ['Дени сак', 'Дарыланды', 'Коронка', 'Имплант', 'Планда'],
    jawUp: 'Үстүнкү', jawDown: 'Астыңкы',
    docs: ['receipt', 'Документтер барак менен', 'Клиника бейтапка жиберген бардыгы кабинетте жана Telegram’да: ачуу, жүктөп алуу, жөнөтүү.'],
    docsTitle: 'Менин документтерим',
    docsRows: [['list', 'Дарылоо планы', '3 этап · 48 500 сом'], ['doc', 'Тиштер боюнча отчёт', '18-декабрь'], ['receipt', 'Төлөм квитанциясы', '3 500 сом'], ['signDoc', 'Дарылоо келишими', 'кол коюлган'], ['check', 'Аткарылган иштердин актысы', '18-декабрь'], ['note', 'Дарылоодон кийинки сунуштар', 'бир PDF']] as const,
    docsOpen: 'Ачуу',
    chart: ['pulse', 'Ар бир тиши белгиленген медкарта', 'Жөн гана жазуулар эмес: тиште — каналдар жана алардын узундугу, пломбалар, коронкалар, сүрөттөр жана бүт тарых. Дарыгер керектүүнү секундада табат.'],
    chartTitle: '36-тиш · тарых',
    chartRows: [['Каналдар', '3 канал · 20 / 21 / 19 мм'], ['Пломба', 'фотополимер, 18-декабрь'], ['Сүрөттөр', '2 сүрөт: мурун жана кийин'], ['Андан ары', 'коронка — планда']] as const,
    som: 'сом',
  },
} as const

const VISIT_ICONS: readonly LineIconName[] = ['calendar', 'ticket', 'week', 'pin']
const CHART_ICONS: readonly LineIconName[] = ['canal', 'filling', 'image', 'next']

/** Цвета — как у 3D-карты зубов (jaw3d/model.ts JAW_PAINT): пациент узнаёт их в отчёте и в «Моих зубах». */
const LOOK = { planned: '#37d6c8', caries: '#ff3b4e', treating: '#ff9a3c', treated: '#a98bff', crown: '#f2d38a', implant: '#b9c3cd', healthy: '#ffffff' } as const
type Look = keyof typeof LOOK
const LEGEND: readonly Look[] = ['caries', 'treating', 'treated', 'crown', 'implant']

/** Вымышленная нижняя челюсть: 14 зубов дугой (слева направо 47…37), несколько — с лечением. */
const ARCH: readonly Look[] = ['healthy', 'implant', 'healthy', 'healthy', 'crown', 'healthy', 'healthy', 'healthy', 'healthy', 'healthy', 'treated', 'healthy', 'caries', 'treating']
const archTeeth = ARCH.map((look, i) => {
  const t = Math.PI * (0.1 + (0.8 * i) / (ARCH.length - 1))
  const molar = Math.abs(i - (ARCH.length - 1) / 2) / ((ARCH.length - 1) / 2)
  return { look, x: 160 - 132 * Math.cos(t), y: 22 + 104 * Math.sin(t), w: 19 + molar * 9, h: 24 + molar * 10, rot: (t * 180) / Math.PI - 90 }
})

/** Вся челюсть пациента: по 16 зубов (вымышленно) — что вылечено, что в плане. */
const JAW_UP: readonly Look[] = ['healthy', 'healthy', 'treated', 'healthy', 'crown', 'planned', 'planned', 'healthy', 'healthy', 'healthy', 'healthy', 'treated', 'healthy', 'healthy', 'planned', 'healthy']
const JAW_DOWN: readonly Look[] = ['healthy', 'implant', 'healthy', 'treated', 'healthy', 'healthy', 'healthy', 'healthy', 'healthy', 'healthy', 'planned', 'healthy', 'planned', 'planned', 'treated', 'healthy']
const jawArch = (looks: readonly Look[], up: boolean) => looks.map((look, i) => {
  const t = Math.PI * (0.06 + (0.88 * i) / (looks.length - 1))
  const molar = Math.abs(i - (looks.length - 1) / 2) / ((looks.length - 1) / 2)
  const y = up ? 128 - 104 * Math.sin(t) : 22 + 104 * Math.sin(t)
  return { look, x: 160 - 138 * Math.cos(t), y, w: 16 + molar * 8, h: 20 + molar * 8, rot: up ? 90 - (t * 180) / Math.PI : (t * 180) / Math.PI - 90 }
})
const jawCount = (look: (l: Look) => boolean) => [...JAW_UP, ...JAW_DOWN].filter(look).length
const JAW_STAT = [jawCount((l) => l === 'healthy'), jawCount((l) => l === 'treated' || l === 'crown' || l === 'implant'), jawCount((l) => l === 'planned')]

function JawArch({ looks, up, label }: { looks: readonly Look[]; up: boolean; label: string }) {
  return (
    <div className="pshow-jaw-row">
      <span className="pshow-jaw-label">{label}</span>
      <svg className="pshow-arch" viewBox="0 0 320 150" aria-hidden="true">
        {jawArch(looks, up).map((x, i) => (
          <rect key={i} className={`t-${x.look}`} x={-x.w / 2} y={-x.h / 2} width={x.w} height={x.h} rx={6}
            transform={`translate(${x.x.toFixed(1)} ${x.y.toFixed(1)}) rotate(${x.rot.toFixed(1)})`}
            fill={LOOK[x.look]} style={{ '--d': `${i * 40}ms` } as CSSProperties} />
        ))}
      </svg>
    </div>
  )
}

/**
 * Формула для макета PDF — как в настоящем отчёте: два ряда по 16 мест настоящими зубами (ToothGlyph), по номерам FDI.
 * Вымышленные отметки совпадают со строками под формулой: 36 — кариес, лечим; 25 — каналы запломбированы; 46 — имплант.
 */
const FORMULA_ROWS: readonly (readonly number[])[] = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
]
const FORMULA_MARKS: Record<number, { state: ToothState; endo?: ToothEndo }> = {
  36: { state: 'TREATING' },
  25: { state: 'FILLING', endo: 'CANALS_FILLED' },
  46: { state: 'IMPLANT' },
}

/** Карточка: макет сверху (метка «Пример» в углу), подпись снизу. */
function Card({ head, i, example, children }: { head: readonly [LineIconName, string, string]; i: number; example: string; children: ReactNode }) {
  return (
    <li className="pshow-card" style={{ '--i': i } as CSSProperties}>
      <div className="pshow-mock">
        <span className="pshow-example">{example}</span>
        {children}
      </div>
      <p className="pshow-cap"><span className="pshow-cap-ico"><LineIcon name={head[0]} size={18} /></span><strong>{head[1]}</strong><span>{head[2]}</span></p>
    </li>
  )
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n).replace(/\u00a0/g, ' ')

/**
 * «Что видит пациент» (владелец 2026-12-18: «добавь отчёты тоже», «показать, что есть в кабинете: 3D, отчёты и т. д., чтобы
 * было интересно подключиться и пациентам»): девять карточек-макетов с вымышленными данными — семья и приём (2026-12-27),
 * зубы, план с ценами, отчёт о зубах PDF, бонусы и осмотры. Лёгкие: HTML и SVG, без картинок. Настоящее 3D (three.js) грузится только по «Посмотреть в
 * 3D». Карточки проявляются по очереди, когда блок доходит до экрана; «Уменьшить движение» — сразу и без движения.
 */
/**
 * @param bare без своего заголовка — заголовок рядом уже есть (слайд /about)
 * @param heading уровень заголовка блока
 */
export function PatientShowcase({ lang = 'ru', className, heading = 'h2', bare = false }: {
  lang?: Lang; className?: string; heading?: 'h2' | 'h3'; bare?: boolean
}) {
  const t = TEXTS[lang]
  const root = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(false)
  const [live3d, setLive3d] = useState(false)
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(true)
      return
    }
    const io = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return
      setShown(true)
      io.disconnect()
    }, { rootMargin: '0px 0px -10% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const Heading = heading
  const label = `pshow-title-${lang}`
  return (
    <section ref={root} className={['pshow', shown ? 'in' : null, className].filter(Boolean).join(' ')}
      {...(bare ? { 'aria-label': t.eyebrow } : { 'aria-labelledby': label })}>
      {!bare && <>
        <p className="pshow-eyebrow">{t.eyebrow}</p>
        <Heading id={label} className="pshow-title">{t.title}</Heading>
        <p className="pshow-lead">{t.lead}</p>
      </>}
      <ul className="pshow-grid">
        <Card example={t.example} head={t.family} i={0}>
          <div className="pshow-docs pshow-family" aria-hidden="true">
            {t.familyRows.map(([letter, name, when], n) => (
              <p key={name} className={n === 2 ? 'pshow-doc is-due' : 'pshow-doc'} style={{ '--d': `${n * 90}ms` } as CSSProperties}>
                <i className={`pshow-face f${n}`}>{letter}</i><span><b>{name}</b><small>{when}</small></span><LineIcon name={n === 2 ? 'bell' : 'check'} size={18} />
              </p>
            ))}
            <span className="pshow-btn"><LineIcon name="plus" size={18} />{t.familyAdd}</span>
          </div>
        </Card>
        <Card example={t.example} head={t.visit} i={1}>
          <div className="pshow-visit" aria-hidden="true">
            <p className="pshow-visit-top"><span className="pshow-date"><small>{t.visitDate[0]}</small><b>{t.visitDate[1]}</b><small>{t.visitDate[2]}</small></span>
              <span><b>{t.visitWhen}</b><small>{t.visitWhat}</small></span></p>
            <span className="pshow-visit-ok"><LineIcon name="check" size={14} />{t.visitOk}</span>
            <p className="pshow-visit-acts">{t.visitActions.map((x, n) => <span key={x}><LineIcon name={VISIT_ICONS[n]!} size={18} />{x}</span>)}</p>
          </div>
        </Card>
        <Card example={t.example} head={t.teeth} i={2}>
          {live3d ? (
            <div className="pshow-3d">
              <Suspense fallback={<p className="pshow-wait">{t.loading3d}</p>}>
                <Atlas3dShowcase only={['implant', 'endo']} fallback={<p className="pshow-wait">3D</p>} />
              </Suspense>
            </div>
          ) : (
            <>
              <svg className="pshow-arch" viewBox="0 0 320 150" aria-hidden="true">
                {archTeeth.map((x, i) => (
                  <rect key={i} className={`t-${x.look}`} x={-x.w / 2} y={-x.h / 2} width={x.w} height={x.h} rx={7}
                    transform={`translate(${x.x.toFixed(1)} ${x.y.toFixed(1)}) rotate(${x.rot.toFixed(1)})`}
                    fill={LOOK[x.look]} style={{ '--d': `${i * 60}ms` } as CSSProperties} />
                ))}
              </svg>
              <ul className="pshow-legend" aria-hidden="true">
                {LEGEND.map((l, i) => <li key={l}><i style={{ background: LOOK[l] }} />{t.legend[i]}</li>)}
              </ul>
              <button type="button" className="pshow-3d-btn" onClick={() => setLive3d(true)}>{t.open3d}</button>
            </>
          )}
        </Card>
        <Card example={t.example} head={t.plan} i={3}>
          <div className="pshow-plan" aria-hidden="true">
            <p className="pshow-plan-head"><strong>{t.planName}</strong><span className="pshow-tag">{t.planNew}</span></p>
            {t.planRows.map(([stage, what, sum], n) => (
              <p key={stage} className="pshow-row" style={{ '--d': `${n * 120}ms` } as CSSProperties}>
                <em>{n + 1}</em><span><small>{stage}</small>{what}</span><b>{som(sum)} {t.som}</b>
              </p>
            ))}
            <p className="pshow-row is-total"><span>{t.planTotal}</span><b>{som(t.planRows.reduce((a, r) => a + r[2], 0))} {t.som}</b></p>
            <span className="pshow-btn">{t.planAgree}</span>
          </div>
        </Card>
        <Card example={t.example} head={t.report} i={4}>
          <div className="pshow-pdf" aria-hidden="true">
            <span className="pshow-pdf-badge">PDF</span>
            <div className="pshow-pdf-band"><p className="pshow-pdf-clinic"><i />{t.reportClinic}</p>
              <p className="pshow-pdf-title">{t.reportTitle}</p></div>
            <div className="pshow-formula">
              {FORMULA_ROWS.map((row, r) => (
                <div key={r}>{row.map((n, i) => (
                  <span key={n} className="pshow-tooth" style={{ '--d': `${(r * 16 + i) * 25}ms` } as CSSProperties}>
                    <ToothGlyph number={n} state={FORMULA_MARKS[n]?.state ?? 'HEALTHY'} endo={FORMULA_MARKS[n]?.endo} />
                  </span>
                ))}</div>
              ))}
            </div>
            <ul>{t.reportLines.map((x, n) => <li key={x} className={`l-${['treating', 'treated', 'implant'][n]}`}>{x}</li>)}</ul>
            <p className="pshow-pdf-sign">{t.reportSign} <span /></p>
          </div>
        </Card>
        <Card example={t.example} head={t.jaw} i={5}>
          <div className="pshow-jaw" aria-hidden="true">
            <JawArch looks={JAW_UP} up label={t.jawUp} />
            <JawArch looks={JAW_DOWN} up={false} label={t.jawDown} />
            <p className="pshow-jaw-stat">{JAW_STAT.map((n, i) => <span key={i}><b>{n}</b> {t.jawStat[i]}</span>)}</p>
            <ul className="pshow-legend">
              {(['healthy', 'treated', 'crown', 'implant', 'planned'] as const).map((l, i) => <li key={l}><i style={{ background: LOOK[l] }} />{t.jawLegend[i]}</li>)}
            </ul>
          </div>
        </Card>
        <Card example={t.example} head={t.docs} i={6}>
          <div className="pshow-docs" aria-hidden="true">
            <p className="pshow-docs-title">{t.docsTitle}</p>
            {t.docsRows.map(([icon, name, note], n) => (
              <p key={name} className="pshow-doc" style={{ '--d': `${n * 90}ms` } as CSSProperties}>
                <LineIcon name={icon} size={18} /><span><b>{name}</b><small>{note}</small></span><em>PDF</em>
              </p>
            ))}
          </div>
        </Card>
        <Card example={t.example} head={t.chart} i={7}>
          <div className="pshow-docs pshow-chart" aria-hidden="true">
            <p className="pshow-docs-title">{t.chartTitle}</p>
            {t.chartRows.map(([k, v], n) => (
              <p key={k} className="pshow-doc" style={{ '--d': `${n * 90}ms` } as CSSProperties}>
                <LineIcon name={CHART_ICONS[n]!} size={18} /><span><b>{k}</b><small>{v}</small></span>
              </p>
            ))}
          </div>
        </Card>
        <Card example={t.example} head={t.care} i={8}>
          <div className="pshow-care" aria-hidden="true">
            <p className="pshow-bonus"><b>320</b><span>{t.bonus}<small>{t.bonusSpend}</small></span></p>
            <p className="pshow-check"><LineIcon name="bell" size={18} />{t.checkup}</p>
          </div>
        </Card>
      </ul>
    </section>
  )
}
