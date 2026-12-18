import { plural } from '../lib/plural'

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/** Подписи страниц цен; тексты услуг, вопросы и «в Бишкеке» присылает сервер на языке страницы (?lang=ky). */
export const PRICE_TEXTS = {
  ru: {
    docTitle: 'Цены на стоматологию — удаление, чистка, имплантация в клиниках Tish | Tish',
    pill: 'Цены клиник Tish', heroTitle: <>Цены на <span className="tl-grad">стоматологию</span></>,
    lead: <>Цены «от» из прайсов клиник в Tish — <strong>обновляются сами</strong>. Выберите услугу, сравните клиники и запишитесь онлайн.</>,
    loading: 'Загрузка…', loadError: 'Не удалось загрузить цены — обновите страницу через минуту.', soon: 'Цены скоро появятся.',
    clinics: 'Клиники', allClinics: 'Все клиники', prices: 'Цены', allPrices: 'Все цены', articles: 'Полезно знать', forClinics: 'Для клиник',
    here: 'Вы здесь', back: 'Назад',
    from: (n: number) => `от ${som(n)} сом`,
    range: (min: number, max: number) => (max > min ? `от ${som(min)} до ${som(max)} сом` : `от ${som(min)} сом`),
    clinicsCount: (n: number) => `${n} ${plural(n, 'клиника', 'клиники', 'клиник')}`,
    usually: (n: number) => `обычно ≈ ${som(n)} сом`,
    noTopic: 'Цен на эту услугу пока нет.', topicPill: 'Цены из прайсов клиник', pricesOn: (date: string) => `цены на ${date}`,
    city: 'Город', allCities: 'Все города', list: 'Клиники и цены', about: 'Об услуге', faq: 'Частые вопросы', related: 'Другие цены',
    fullTitle: 'Сколько стоит всё лечение',
    fullLead: (title: string) => <>Цена в таблице — за одну услугу. {title} складывается из этапов: </>,
    ifNeeded: 'при необходимости',
    fullSum: (range: string, n: number) => <><b className="num">≈ {range}</b> за всё — в {n} {plural(n, 'клинике', 'клиниках', 'клиниках')} с ценами на все этапы</>,
    fullNone: 'Цены на все этапы клиники пока не указали — уточните их при записи.',
    book: 'Записаться', more: 'Врачи и все цены',
  },
  ky: {
    docTitle: 'Стоматология баалары — тиш жулдуруу, тазалоо, имплантация Tishтеги клиникаларда | Tish',
    pill: 'Tishтеги клиникалардын баалары', heroTitle: <>Стоматология <span className="tl-grad">баалары</span></>,
    lead: <>Tishтеги клиникалардын прайстарындагы эң төмөнкү баалар — <strong>өзү жаңыланып турат</strong>. Кызматты тандап, клиникаларды салыштырып, онлайн жазылыңыз.</>,
    loading: 'Жүктөлүүдө…', loadError: 'Бааларды жүктөй алган жокпуз — бир мүнөттөн кийин бетти жаңыртыңыз.', soon: 'Баалар жакында чыгат.',
    clinics: 'Клиникалар', allClinics: 'Бардык клиникалар', prices: 'Баалар', allPrices: 'Бардык баалар', articles: 'Пайдалуу маалымат',
    forClinics: 'Клиникаларга', here: 'Сиз бул жердесиз', back: 'Артка',
    from: (n: number) => `${som(n)} сомдон`,
    range: (min: number, max: number) => (max > min ? `${som(min)} сомдон ${som(max)} сомго чейин` : `${som(min)} сомдон`),
    clinicsCount: (n: number) => `${n} клиника`,
    usually: (n: number) => `адатта ≈ ${som(n)} сом`,
    noTopic: 'Бул кызматтын баалары азырынча жок.', topicPill: 'Клиникалардын прайстарынан', pricesOn: (date: string) => `баалар ${date} карата`,
    city: 'Шаар', allCities: 'Бардык шаарлар', list: 'Клиникалар жана баалар', about: 'Кызмат жөнүндө', faq: 'Көп берилген суроолор',
    related: 'Башка баалар',
    fullTitle: 'Бүт дарылоо канча турат',
    fullLead: (title: string) => <>Таблицадагы баа — бир кызмат үчүн. «{title}» этаптардан турат: </>,
    ifNeeded: 'керек болсо',
    fullSum: (range: string, n: number) => <><b className="num">≈ {range}</b> — баары, бардык этаптардын баасы бар {n} клиникада</>,
    fullNone: 'Клиникалар бардык этаптардын баасын азырынча көрсөтө элек — жазылып жатканда тактаңыз.',
    book: 'Жазылуу', more: 'Дарыгерлер жана бардык баалар',
  },
}
