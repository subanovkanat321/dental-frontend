import { OFFER_I18N } from '../lib/brand'
import { plural } from '../lib/plural'

/** Тексты главной tish.kg. Всё для пациентов; клиникам и лабораториям — полоса сверху и две карточки (HomeDoors). */
export const HOME_TEXTS = {
  ru: {
    docTitle: 'Tish (Тиш) — онлайн-запись к стоматологу в Бишкеке',
    strip: 'Вы стоматология?', stripLink: 'Всё о Tish для клиник', labStrip: 'Зубной техник или лаборатория?', labStripLink: 'Tish для лабораторий',
    forClinics: 'Для клиник', forLabs: 'Для лабораторий', labs: 'Лабораториям', labAbout: 'Что умеет кабинет', labLogin: 'Вход в кабинет', labSignup: 'Регистрация',
    login: 'Вход для клиник', openApp: 'Открыть Tish', openAppShort: 'Открыть', nav: 'Главное меню', connect: OFFER_I18N.ru.full, connectShort: OFFER_I18N.ru.short,
    title: 'Запишитесь к стоматологу без звонков',
    tagline: 'Клиники на карте, цены и запись за минуту.',
    search: 'Клиника, врач, услуга или что болит', find: 'Найти', cities: 'Город', allCities: 'Все города',
    tabs: 'Что показать', tabClinics: 'Клиники', tabShops: 'Магазины', tabDoctors: 'Для врачей',
    list: 'Клиники', others: 'Другие стоматологии', book: 'Записаться', telegram: 'В Telegram', more: 'Врачи, услуги и цены', map: 'На карте', doctors: 'Врачи', openNow: 'Открыто сейчас', kids: 'Детский врач',
    away: (km: string) => `${km} от вас`, from: (n: string) => `от ${n} сом`,
    picked: 'Подобрано', reset: 'Сбросить', why: 'Почему здесь',
    clinic: 'Стоматология', moreDoctors: (n: number) => `ещё ${n}`, moreClinics: (n: number) => `Показать ещё ${n}`,
    nothing: 'Ничего не нашлось — попробуйте другое слово или город.', nothingTish: 'Среди клиник с онлайн-записью не нашлось — посмотрите ниже.', showAll: 'Показать все клиники',
    empty: 'Клиники скоро появятся здесь.', error: 'Не удалось загрузить список — обновите страницу через минуту.', loading: 'Загрузка…',
    openMap: 'Открыть карту', places: (n: number) => `${n} ${plural(n, 'место', 'места', 'мест')}`, mapFailed: 'Карта не загрузилась — обновите страницу.',
    inApp: 'Открыли из Instagram? Если Telegram не открывается — нажмите ⋮ вверху → «Открыть в браузере» или запишитесь на сайте.',
    prices: 'Цены', pricesTitle: 'Сколько стоит лечение', faqTitle: 'Частые вопросы',
    patients: 'Пациентам', allClinics: 'Все клиники', clinics: 'Клиникам', about: 'О Tish', tour: 'Тур по Tish', guide: 'Руководство', join: OFFER_I18N.ru.full,
    made: 'Сделано в Кыргызстане', footerAbout: 'Онлайн-запись к стоматологу для пациентов и бесплатная программа для стоматологий.', articles: 'Статьи о зубах',
    contact: 'Связаться с нами', waText: 'Здравствуйте! Вопрос про Tish', call: 'Позвонить', tgSupport: 'Telegram — поддержка', tgWrite: 'написать',
  },
  ky: {
    docTitle: 'Tish (Тиш) — Бишкекте тиш дарыгерине онлайн жазылуу',
    strip: 'Сиз стоматологиясызбы?', stripLink: 'Клиникалар үчүн Tish жөнүндө', labStrip: 'Тиш техниги же лабораториясызбы?', labStripLink: 'Лабораториялар үчүн Tish',
    forClinics: 'Клиникаларга', forLabs: 'Лабораторияларга', labs: 'Лабораторияларга', labAbout: 'Кабинет эмне кыла алат', labLogin: 'Кабинетке кирүү', labSignup: 'Каттоо',
    login: 'Клиникалар үчүн кирүү', openApp: 'Tish ачуу', openAppShort: 'Ачуу', nav: 'Башкы меню', connect: OFFER_I18N.ky.full, connectShort: OFFER_I18N.ky.short,
    title: 'Тиш дарыгерине чалбай эле жазылыңыз',
    tagline: 'Картадагы клиникалар, баалар жана бир мүнөттө жазылуу.',
    search: 'Клиника, дарыгер, кызмат же эмне ооруйт', find: 'Издөө', cities: 'Шаар', allCities: 'Бардык шаарлар',
    tabs: 'Эмнени көрсөтүү', tabClinics: 'Клиникалар', tabShops: 'Дүкөндөр', tabDoctors: 'Дарыгерлер үчүн',
    list: 'Клиникалар', others: 'Башка стоматологиялар', book: 'Жазылуу', telegram: 'Telegram’да', more: 'Дарыгерлер, кызматтар жана баалар', map: 'Картада', doctors: 'Дарыгерлер', openNow: 'Азыр ачык', kids: 'Балдар дарыгери',
    away: (km: string) => `сизден ${km}`, from: (n: string) => `${n} сомдон`,
    picked: 'Тандалды', reset: 'Тазалоо', why: 'Эмне үчүн бул жерде',
    clinic: 'Стоматология', moreDoctors: (n: number) => `дагы ${n}`, moreClinics: (n: number) => `Дагы ${n} көрсөтүү`,
    nothing: 'Эч нерсе табылган жок — башка сөз же шаар менен издеңиз.', nothingTish: 'Онлайн жазылуусу бар клиникалардан табылган жок — төмөндө караңыз.', showAll: 'Бардык клиникаларды көрсөтүү',
    empty: 'Клиникалар жакында ушул жерде болот.', error: 'Тизме жүктөлгөн жок — бир мүнөттөн кийин жаңыртыңыз.', loading: 'Жүктөлүүдө…',
    openMap: 'Картаны ачуу', places: (n: number) => `${n} жер`, mapFailed: 'Карта жүктөлгөн жок — баракты жаңыртыңыз.',
    inApp: 'Instagram’дан ачтыңызбы? Telegram ачылбаса — жогорудагы ⋮ → «Браузерде ачуу» басыңыз же сайтта жазылыңыз.',
    prices: 'Баалар', pricesTitle: 'Дарылоо канча турат', faqTitle: 'Көп берилүүчү суроолор',
    patients: 'Бейтаптарга', allClinics: 'Бардык клиникалар', clinics: 'Клиникаларга', about: 'Tish жөнүндө', tour: 'Tish боюнча тур', guide: 'Колдонмо', join: OFFER_I18N.ky.full,
    made: 'Кыргызстанда жасалган', footerAbout: 'Бейтаптар үчүн тиш дарыгерине онлайн жазылуу жана стоматологиялар үчүн акысыз программа.', articles: 'Тиштер жөнүндө макалалар',
    contact: 'Биз менен байланышуу', waText: 'Саламатсызбы! Tish боюнча суроо бар', call: 'Чалуу', tgSupport: 'Telegram — колдоо', tgWrite: 'жазуу',
  },
  en: {
    docTitle: 'Tish — book a dentist online in Bishkek',
    strip: 'Are you a dental clinic?', stripLink: 'Tish for clinics', labStrip: 'Dental technician or lab?', labStripLink: 'Tish for labs',
    forClinics: 'For clinics', forLabs: 'For labs', labs: 'For dental labs', labAbout: 'What it does', labLogin: 'Lab sign-in', labSignup: 'Register a lab',
    login: 'Clinic login', openApp: 'Open Tish', openAppShort: 'Open', nav: 'Main menu', connect: OFFER_I18N.en.full, connectShort: OFFER_I18N.en.short,
    title: 'Book a dentist without calling',
    tagline: 'Clinics on the map, prices and booking in a minute.',
    search: 'Clinic, dentist, service or what hurts', find: 'Search', cities: 'City', allCities: 'All cities',
    tabs: 'Show', tabClinics: 'Clinics', tabShops: 'Shops', tabDoctors: 'For dentists',
    list: 'Clinics', others: 'Other dental clinics', book: 'Book', telegram: 'In Telegram', more: 'Dentists, services and prices', map: 'On the map', doctors: 'Dentists', openNow: 'Open now', kids: 'Kids’ dentist',
    away: (km: string) => `${km} from you`, from: (n: string) => `from ${n} som`,
    picked: 'Picked for you', reset: 'Reset', why: 'Why it’s here',
    clinic: 'Dental clinic', moreDoctors: (n: number) => `${n} more`, moreClinics: (n: number) => `Show ${n} more`,
    nothing: 'Nothing found — try another word or city.', nothingTish: 'No match among clinics with online booking — see below.', showAll: 'Show all clinics',
    empty: 'Clinics will appear here soon.', error: 'Couldn’t load the list — please refresh in a minute.', loading: 'Loading…',
    openMap: 'Open the map', places: (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`, mapFailed: 'The map didn’t load — please refresh the page.',
    inApp: 'Opened from Instagram? If Telegram doesn’t open, tap ⋮ at the top → “Open in browser”, or book on the site.',
    prices: 'Prices', pricesTitle: 'How much treatment costs', faqTitle: 'FAQ',
    patients: 'For patients', allClinics: 'All clinics', clinics: 'For clinics', about: 'About Tish', tour: 'Tish tour', guide: 'Guide', join: OFFER_I18N.en.full,
    made: 'Made in Kyrgyzstan', footerAbout: 'Online dentist booking for patients and a free program for dental clinics.', articles: 'Articles about teeth (in Russian)',
    // Связь с Tish — поддержка отвечает по-русски и по-кыргызски
    contact: 'Contact us', waText: 'Здравствуйте! Вопрос про Tish', call: 'Call', tgSupport: 'Telegram — support', tgWrite: 'message',
  },
}

export type HomeTexts = (typeof HOME_TEXTS)['ru' | 'ky' | 'en']

/** «Мой кабинет» пациента (/my): в шапке и в подвале одна подпись. */
export const MY = { ru: 'Мой кабинет', ky: 'Менин кабинетим', en: 'My account' } as const
