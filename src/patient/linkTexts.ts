import type { Lang, WebLang } from './i18n'

/**
 * Тексты страниц по ссылке из WhatsApp и бота: QR для оплаты (/pay), отзыв (/r/<секрет>), снимок (/x). Эти страницы
 * открывают без входа и с телефона — им отдельный маленький словарь, а не весь i18n.ts экранов пациента (~54 КБ).
 * Экраны пациента видят эти же тексты: i18n.ts подмешивает LINK_TEXTS в свой словарь, тексты — только здесь.
 */
export const LINK_TEXTS: Record<Lang, Record<string, string>> = {
  ru: {
    reviewTitle: 'Как прошёл приём?',
    reviewWhere: '{clinic}',
    reviewWhen: '{date} · врач {doctor}',
    reviewWhenNoDoctor: '{date}',
    reviewAsk: 'Оцените, пожалуйста, — одно нажатие',
    reviewStar: '{n} из 5',
    reviewThanks: 'Спасибо за оценку!',
    reviewGood: 'Рады, что всё прошло хорошо 😊 Будем ждать вас снова.',
    review2gisAsk: 'Если не сложно, оставьте отзыв — так другим пациентам проще нас найти 🙏',
    review2gisButton: '⭐ Оставить отзыв в 2ГИС',
    reviewGoogleButton: 'Отзыв в Google',
    reviewBad: 'Спасибо, что честно. Нам жаль, что что-то не понравилось.',
    reviewWhat: 'Что было не так?',
    reviewWhatHint: 'Врач прочитает и постарается исправить. Можно и не писать.',
    reviewSend: 'Отправить',
    reviewSaved: 'Спасибо! 🙏 Передали врачу — врач прочитает и постарается исправить.',
    reviewAlsoPublic: 'Если захотите, можно также оставить отзыв о клинике:',
    reviewAlso2gis: 'в 2ГИС',
    reviewAlsoGoogle: 'в Google',
    reviewAlready: 'Оценка уже сохранена — спасибо!',
    reviewGone: 'Ссылка не найдена или устарела — позвоните в клинику.',
    reviewEmpty: 'Напишите пару слов',
    payTitle: 'QR для оплаты',
    payScan: 'Откройте приложение банка, нажмите «Сканировать QR» и наведите камеру. Или сохраните картинку и выберите её в приложении банка.',
    payDetails: 'Реквизиты',
    payDoctor: 'Врач: {doctor}',
    payGone: 'QR не найден или клиника его заменила — попросите прислать новый.',
    payDue: 'К оплате: {sum}',
    payVisit: 'за приём {date}',
    payDueScan: 'Сумма уже вписана в QR. Сохраните картинку (скриншот) и выберите её в приложении любого банка: «Сканировать QR» → «Из галереи». Или откройте эту страницу на другом экране и наведите камеру.',
    payOpenBank: 'Открыть в {bank}',
    payPaid: '✅ Оплачено — спасибо!',
    payPaidHint: 'За этот приём всё оплачено. Если платили только что — клиника отметит оплату.',
    payNoQr: 'Клиника пока не добавила QR — оплатите по реквизитам или в клинике.',
    xrayTitle: 'Снимок от {date}',
    xrayDownload: 'Скачать',
    xraySave: 'Нажмите «Скачать» — снимок сохранится на телефон. Ссылка действует до {date}.',
    xrayGone: 'Ссылка устарела — попросите клинику прислать снова.',
    pdfTitle: 'Документ от {date}',
    pdfOpen: 'Открыть PDF',
    pdfHint: 'PDF-файл от клиники',
    pdfSave: 'Нажмите «Скачать» — файл сохранится на телефон. Ссылка действует до {date}.',
    noConnection: 'Нет связи с сервером',
  },
  ky: {
    reviewTitle: 'Кабыл алуу кандай өттү?',
    reviewWhere: '{clinic}',
    reviewWhen: '{date} · дарыгер {doctor}',
    reviewWhenNoDoctor: '{date}',
    reviewAsk: 'Баа бериңизчи — бир басуу гана',
    reviewStar: '5тен {n}',
    reviewThanks: 'Баа бергениңиз үчүн рахмат!',
    reviewGood: 'Баары жакшы өткөнүнө кубанычтабыз 😊 Сизди дагы күтөбүз.',
    review2gisAsk: 'Кыйын болбосо, пикир калтырыңыз — ошондо башка бейтаптар бизди оңой табат 🙏',
    review2gisButton: '⭐ 2ГИСте пикир калтыруу',
    reviewGoogleButton: 'Google’да пикир',
    reviewBad: 'Ачык айтканыңыз үчүн рахмат. Бир нерсе жакпай калганына өкүнөбүз.',
    reviewWhat: 'Эмне туура эмес болду?',
    reviewWhatHint: 'Дарыгер окуп, оңдоого аракет кылат. Жазбасаңыз да болот.',
    reviewSend: 'Жөнөтүү',
    reviewSaved: 'Рахмат! 🙏 Дарыгерге жеткирдик — ал окуп, оңдоого аракет кылат.',
    reviewAlsoPublic: 'Кааласаңыз, клиника жөнүндө пикирди бул жерге да калтырсаңыз болот:',
    reviewAlso2gis: '2ГИС',
    reviewAlsoGoogle: 'Google',
    reviewAlready: 'Баа мурун эле сакталган — рахмат!',
    reviewGone: 'Шилтеме табылган жок же мөөнөтү өтүп кеткен — клиникага чалыңыз.',
    reviewEmpty: 'Бир-эки сөз жазыңыз',
    payTitle: 'Төлөм үчүн QR',
    payScan: 'Банктын тиркемесин ачып, «QR сканерлөө» баскычын басып, камераны багыттаңыз. Же сүрөттү сактап, банктын тиркемесинен тандаңыз.',
    payDetails: 'Реквизиттер',
    payDoctor: 'Дарыгер: {doctor}',
    payGone: 'QR табылган жок же клиника аны алмаштырган — жаңысын жөнөтүүнү сураңыз.',
    payDue: 'Төлөнүүчү сумма: {sum}',
    payVisit: '{date} кабыл алуу үчүн',
    payDueScan: 'Сумма QR\'га жазылган. Сүрөттү (скриншот) сактап, каалаган банктын тиркемесинен тандаңыз: «QR сканерлөө» → «Галереядан». Же бул баракты башка экранда ачып, камераны багыттаңыз.',
    payOpenBank: '{bank} тиркемесинде ачуу',
    payPaid: '✅ Төлөндү — рахмат!',
    payPaidHint: 'Бул кабыл алуу үчүн баары төлөнгөн. Азыр эле төлөсөңүз — клиника белгилеп коёт.',
    payNoQr: 'Клиника азырынча QR кошо элек — реквизиттер боюнча же клиникада төлөңүз.',
    xrayTitle: '{date} күнкү сүрөт',
    xrayDownload: 'Жүктөп алуу',
    xraySave: '«Жүктөп алуу» баскычын басыңыз — сүрөт телефонго сакталат. Шилтеме {date} чейин иштейт.',
    xrayGone: 'Шилтеменин мөөнөтү бүттү — клиникадан кайра жөнөтүүнү сураңыз.',
    pdfTitle: '{date} күнкү документ',
    pdfOpen: 'PDF ачуу',
    pdfHint: 'Клиникадан PDF файл',
    pdfSave: '«Жүктөп алуу» баскычын басыңыз — файл телефонго сакталат. Шилтеме {date} чейин иштейт.',
    noConnection: 'Сервер менен байланыш жок',
  },
}

export const KY_MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
// С воскресенья — как getUTCDay()
export const KY_WEEKDAYS = ['жекшемби', 'дүйшөмбү', 'шейшемби', 'шаршемби', 'бейшемби', 'жума', 'ишемби']

/** Как translator() из i18n.ts, только по LINK_TEXTS: нет текста на кыргызском — русский, нет и его — ключ. */
export function linkTranslator(lang: Lang): (key: string, vars?: Record<string, string | number>) => string {
  return (key, vars = {}) => (LINK_TEXTS[lang][key] ?? LINK_TEXTS.ru[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''))
}

/** «Среда, 12 ноября» — «12-ноябрь, шаршемби»: день в итоге записи и над сеткой времени. */
export function dayLong(lang: WebLang, date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  if (lang === 'ky') return `${d.getUTCDate()}-${KY_MONTHS[d.getUTCMonth()]}, ${KY_WEEKDAYS[d.getUTCDay()]}`
  const text = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(d)
  return text.charAt(0).toUpperCase() + text.slice(1)
}
