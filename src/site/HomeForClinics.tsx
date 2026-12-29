import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { HELP_FORM, HELP_OFFER_I18N, localPhone, OFFER_I18N, TISH_INSTAGRAM, TISH_INSTAGRAM_NAME, TISH_PHONE, TISH_TELEGRAM, tgHandle, tishWhatsapp } from '../lib/brand'
import { DEMO_PATH } from '../lib/demo'
import { LOGO_BIG } from '../lib/logo'
import { homeSignupLink } from '../lib/referral'
import { ClinicResults } from './ClinicResults'
import { useDemoEnabled, type Links } from './web'
import './homeClinics.css'

/*
 * Вторая половина главной tish.kg — для клиник и врачей (2026-12-03, владелец: «нужно сильно улучшить главную…
 * там можно вообще грамотно сделать»). Первый экран главной остаётся пациентам (поиск и запись — её находят поисковики),
 * а ниже — полноценный рассказ для клиник: что такое Tish со снимками приложения, что он делает по задачам клиники,
 * как начать, безопасность данных, частые вопросы пациентов и клиник, последний призыв и «липкие» кнопки на телефоне.
 * Снимки — те же, что на /about (public/about): вымышленная клиника «Стоматология «Тест»», настоящий интерфейс.
 * Тексты — только правда: бесплатность — FREE_LINE (lib/brand.ts), безопасность и вопросы — как в FAQ /about.
 */

type Lang = 'ru' | 'ky'
const IMG = `${import.meta.env.BASE_URL}about/`

type Shot = { src: string; alt: string; w: number; h: number }
const desk = (name: string, alt: string): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 1600, h: 1000 })
const phone = (name: string, alt: string): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 600, h: 1298 })

type JobId = 'booking' | 'patients' | 'money' | 'stock' | 'bot' | 'site' | 'reviews'
type Job = { id: JobId; tab: string; title: string; text: string; points: string[] }
/** Картинки по задачам — одни на оба языка (интерфейс на снимках русский). */
const JOB_SHOTS: Record<JobId, { desktop?: Shot; phones: Shot[] }> = {
  booking: { desktop: desk('reception', 'Расписание на компьютере: день двух врачей колонками, заявка из бота, кнопки напоминания'),
    phones: [phone('phone-schedule', 'Завтрашний день в телефоне: кто подтвердил и кто ещё молчит')] },
  patients: { desktop: desk('card', 'Карточка приёма: аллергия и долг сверху, прошлый визит, что осталось по плану и заметка голосом'),
    phones: [phone('phone-card', 'Карточка приёма в телефоне и кнопка «Приём состоялся»')] },
  money: { desktop: desk('money', 'Касса за месяц: сколько пришло наличными, картой и переводом, выручка, расходы и цель месяца'), phones: [] },
  stock: { desktop: desk('stock', 'Склад: материалы, сколько осталось и минимум'), phones: [] },
  bot: { phones: [
    phone('phone-booking', 'Самозапись пациента: «Что вас беспокоит?» — болит зуб, осмотр, лечение, чистка, удаление'),
    phone('phone-time', 'Самозапись пациента: услуга, врач и день выбраны, ниже — свободное время'),
    phone('phone-ky', 'Самозапись на кыргызском языке'),
  ] },
  site: { desktop: desk('clinic-site', 'Сайт клиники в Tish: название, оценка, «Записаться онлайн», разделы'),
    phones: [phone('phone-clinic-site', 'Сайт клиники на телефоне: запись онлайн, Telegram и WhatsApp')] },
  reviews: { desktop: desk('comeback', '«Позвать снова»: бросили лечение, не пришли, пора на осмотр — с кнопкой «Пригласить»'), phones: [] },
}

type Texts = {
  eyebrow: string; title: ReactNode; lead: string; facts: string[]; demo: string; tour: string; tourSmall: string; about: string
  heroAlt: [string, string]
  jobsTitle: string; jobsLead: string; jobs: Job[]
  howTitle: string; how: [string, string][]; helpNote: string
  /** «Регистрация клиники» и «Помогите подключить» на языке страницы */
  offer: string; help: string
  trustTitle: string; trustLead: string; trust: [string, string][]
  faqTitle: string; faqPatients: string; faqClinics: string; patientsFaq: [string, string][]; clinicsFaq: [string, string][]
  finalTitle: string; finalText: string; whatsapp: string; waText: string; signIn: string; call: string
  stickyLabel: string
}

const TEXTS: Record<Lang, Texts> = {
  ru: {
    eyebrow: 'Для клиник и врачей',
    title: <>Программа для стоматологии, <span className="hc-hl">которая работает за вас</span></>,
    lead: 'Запись, расписание, медкарта, касса, склад и лаборатория — в одном приложении. Пациенты записываются сами, Tish сам напоминает о приёме. С телефона и компьютера, без установки.',
    facts: ['Бесплатно — без пробного срока и оплаты', 'Клиника готова за 5 минут', 'На русском и кыргызском'],
    demo: 'Посмотреть демо', tour: 'Тур по Tish', tourSmall: '2 минуты, 9 шагов', about: 'Всё о Tish — подробно →',
    heroAlt: ['Расписание на компьютере: день врача, следующий пациент и «Требует внимания»', 'Свой день врача в телефоне'],
    jobsTitle: 'Всё, что нужно клинике, — в одном месте',
    jobsLead: 'Выберите задачу — покажем, как это выглядит в Tish. На снимках — вымышленная клиника.',
    jobs: [
      { id: 'booking', tab: 'Запись и расписание', title: 'Вся клиника — на одном экране',
        text: 'День каждого врача, заявки из бота, кто подтвердил, кто молчит и кто ждёт оплаты. Пациент звонит — записали за пять секунд.',
        points: ['Двойной записи не будет: занятое время и кресло Tish не даст', 'Накануне Tish сам напомнит пациенту в Telegram или WhatsApp', 'Отменили — лист ожидания подскажет, кого позвать'] },
      { id: 'patients', tab: 'Пациенты и медкарта', title: 'Всё важное — ещё до осмотра',
        text: 'Аллергия и долг — сверху красным, ниже — когда пациент был и что делали. Заметка шаблоном или голосом, зубы, план лечения и снимки — в одной карточке.',
        points: ['Карта зубов с корнями и каналами — и в телефоне', 'План лечения по этапам: «Что сделали сегодня?» одним нажатием', 'После приёма — сообщение пациенту и памятка'] },
      { id: 'money', tab: 'Касса и зарплата', title: 'Деньги — не «примерно», а в цифрах',
        text: 'Оплата прямо в карточке приёма: наличные, карта, перевод, частями. Касса за день и за месяц, долги — одним списком.',
        points: ['Зарплата врачей считается сама: процент, оклад или аренда кресла', 'Расходы клиники делятся между врачами', 'Видно, сколько каждый врач приносит чистыми'] },
      { id: 'stock', tab: 'Склад и лаборатория', title: 'Материалы и заказы технику — под контролем',
        text: 'Материалы списываются с приёма, склад сам предупредит, что заканчивается. Заказы в зуботехническую лабораторию — в том же приложении, со сроками.',
        points: ['Остаток и минимум по каждому материалу', 'Заказ технику — из карточки пациента', 'Бот напомнит о примерке и сроке заказа'] },
      { id: 'bot', tab: 'Бот и Mini App', title: 'Пациент записывается сам — 24/7',
        text: 'В Telegram или на сайте, на русском или кыргызском — ночью и в выходные. Видит только свободное время, а запись сразу попадает в расписание.',
        points: ['Пациент нажал «Приду» — и вы это видите', 'ИИ-помощник отвечает на вопросы и записывает', 'Мама записывает ребёнка со своего Telegram'] },
      { id: 'site', tab: 'Сайт клиники', title: 'Свой сайт с онлайн-записью',
        text: 'Готовый сайт по адресу tish.kg/ваша-клиника: врачи, услуги и цены, отзывы, как добраться и запись онлайн. Сразу заполнен из ваших данных.',
        points: ['Клиника в каталоге «Клиники Tish»: пациенты находят по услуге и цене', 'Ссылка и QR-код — для Instagram, 2ГИС и ресепшена', 'Страницы видны в Google — без программиста'] },
      { id: 'reviews', tab: 'Отзывы и возвраты', title: 'Оценки пациентов и те, кого стоит позвать',
        text: 'После приёма пациент ставит оценку по своей ссылке — средняя видна на сайте клиники и в каталоге. Tish сам находит, кого позвать снова: лечение не закончено, не пришли, пора на осмотр.',
        points: ['Пригласить — одной кнопкой или автоматически в срок', 'Видно, сколько пациентов вернулись', 'Незаконченный план — с суммой: понятно, с кого начать'] },
    ],
    howTitle: 'Как начать за 5 минут',
    how: [
      ['Нажмите «Регистрация клиники»', 'Название клиники, город, ваше имя и телефон.'],
      ['Подтвердите в Telegram', 'Одной кнопкой. Клиника создана: услуги с ценами «от» и часы работы уже готовы.'],
      ['Отправьте ссылку пациентам', 'Запись по ссылке работает сразу. Пригласите коллег — подсказки «Что настроить» есть в приложении.'],
    ],
    helpNote: 'Не хотите сами? Оставьте номер — позвоним, подключим и перенесём пациентов из Excel или другой программы.',
    offer: OFFER_I18N.ru.full, help: HELP_OFFER_I18N.ru,
    trustTitle: 'Данные клиники — под защитой',
    trustLead: 'Медкарты и деньги — чувствительные данные. Вот что мы для этого делаем.',
    trust: [
      ['У каждого — свои права', 'Регистратура не видит медкарты, ассистент — денег. Данные клиники видит только клиника.'],
      ['Журнал действий', 'Кто отменил или перенёс запись, принял оплату, поменял цену — видно. Ничего не пропадёт молча.'],
      ['Копия каждый день', 'Соединение защищено (HTTPS). Резервная копия — ежедневно, зашифрована и хранится отдельно от сервера.'],
      ['Данные — ваши', 'Выгрузка пациентов и записей в Excel — в любой момент. Сломался телефон — ничего не потеряно.'],
    ],
    faqTitle: 'Частые вопросы', faqPatients: 'Пациентам', faqClinics: 'Клиникам',
    patientsFaq: [
      ['Сколько стоит запись через Tish?', 'Нисколько — запись бесплатная. За лечение вы платите клинике; цены «от» видны на странице клиники и в разделе «Цены».'],
      ['Клиника увидит мою запись?', 'Да, она сразу появляется в расписании клиники. В Telegram бот пришлёт подтверждение и накануне напомнит о приёме.'],
      ['Как перенести или отменить запись?', 'В Telegram — в боте Tish. Без Telegram — в «Мой кабинет» на tish.kg/my или по телефону клиники.'],
    ],
    clinicsFaq: [
      ['Сколько стоит Tish?', 'Нисколько: всё приложение бесплатно для любой клиники и частного врача — без пробного срока, оплаты и ограничений по числу врачей. Платно — только сторонние сервисы, если подключите их сами (например, официальный WhatsApp).'],
      ['Нужно что-то устанавливать?', 'Нет — Tish работает в браузере на компьютере и телефоне. По желанию можно поставить значок на экран телефона, как приложение.'],
      ['Нужен ли Telegram?', 'Руководителю — да: клиника подтверждается одной кнопкой в Telegram. Сотрудники входят по логину или номеру и паролю. Пациент без Telegram запишется на сайте, а напоминание уйдёт в WhatsApp.'],
      ['У нас уже есть база в Excel или другой программе', 'Перенесём пациентов и записи — ничего не потеряется. Напишите нам или загрузите таблицу сами в приложении.'],
      ['Подойдёт частному врачу?', 'Да: одно кресло — запись, медкарта и касса в телефоне. И большой клинике — у каждого сотрудника свои права.'],
    ],
    finalTitle: 'Меньше рутины — больше пациентов и спокойствия',
    finalText: 'Tish бесплатный: всё приложение, без ограничений, пробного срока и оплаты. С переносом данных и настройкой поможем — просто напишите.',
    whatsapp: 'Написать в WhatsApp', waText: 'Здравствуйте! Хочу узнать про Tish для клиники', signIn: 'Вход для клиник', call: 'Позвонить',
    stickyLabel: OFFER_I18N.ru.full,
  },
  ky: {
    eyebrow: 'Клиникаларга жана дарыгерлерге',
    title: <>Стоматология үчүн программа — <span className="hc-hl">сиз үчүн иштейт</span></>,
    lead: 'Жазылуу, жадыбал, медкарта, касса, кампа жана лаборатория — бир тиркемеде. Бейтаптар өздөрү жазылат, Tish кабыл алууну өзү эскертет. Телефондон жана компьютерден, орнотуусуз.',
    facts: ['Акысыз — сыноо мөөнөтү жана төлөм жок', 'Клиника 5 мүнөттө даяр', 'Орусча жана кыргызча'],
    demo: 'Демону көрүү', tour: 'Tish боюнча тур', tourSmall: '2 мүнөт, 9 кадам', about: 'Tish жөнүндө толук →',
    heroAlt: ['Компьютердеги жадыбал: дарыгердин күнү жана кийинки бейтап', 'Дарыгердин телефондогу күнү'],
    jobsTitle: 'Клиникага керектүүнүн баары — бир жерде',
    jobsLead: 'Тапшырманы тандаңыз — Tish’те кандай көрүнөрүн көрсөтөбүз. Сүрөттөрдө — ойдон чыгарылган клиника.',
    jobs: [
      { id: 'booking', tab: 'Жазылуу жана жадыбал', title: 'Бүт клиника — бир экранда',
        text: 'Ар бир дарыгердин күнү, боттон келген өтүнүчтөр, ким ырастады, ким үндөбөй жатат, ким төлөм күтөт. Бейтап чалды — беш секундда жаздыңыз.',
        points: ['Эки жолу жазылуу болбойт: бош эмес убакытка Tish жаздырбайт', 'Мурунку күнү Tish бейтапка Telegram же WhatsApp аркылуу өзү эскертет', 'Жокко чыгарышты — күтүү тизмеси кимди чакырууну айтат'] },
      { id: 'patients', tab: 'Бейтаптар жана медкарта', title: 'Эң маанилүүсү — кароого чейин эле',
        text: 'Аллергия жана карыз — жогоруда кызыл менен, төмөндө — бейтап качан келгени жана эмне жасалганы. Эскертме шаблон же үн менен, тиштер, дарылоо планы жана сүрөттөр — бир карточкада.',
        points: ['Тамыры жана каналдары менен тиш картасы — телефондо да', 'Дарылоо планы этаптар боюнча', 'Кабыл алуудан кийин — бейтапка билдирүү жана эскертме'] },
      { id: 'money', tab: 'Касса жана айлык', title: 'Акча — «болжол менен» эмес, сандарда',
        text: 'Төлөм кабыл алуунун карточкасында: накталай, карта, которуу, бөлүп төлөө. Күндүк жана айлык касса, карыздар — бир тизмеде.',
        points: ['Дарыгерлердин айлыгы өзү эсептелет: пайыз, оклад же кресло ижарасы', 'Клиниканын чыгымдары дарыгерлердин ортосунда бөлүнөт', 'Ар бир дарыгер таза канча алып келерин көрөсүз'] },
      { id: 'stock', tab: 'Кампа жана лаборатория', title: 'Материалдар жана техникке буйрутмалар — көзөмөлдө',
        text: 'Материалдар кабыл алуудан чегерилет, кампа түгөнүп баратканын өзү эскертет. Тиш техникалык лабораторияга буйрутмалар — ошол эле тиркемеде, мөөнөтү менен.',
        points: ['Ар бир материалдын калдыгы жана минимуму', 'Техникке буйрутма — бейтаптын карточкасынан', 'Бот ченөө жана буйрутманын мөөнөтүн эскертет'] },
      { id: 'bot', tab: 'Бот жана Mini App', title: 'Бейтап өзү жазылат — 24/7',
        text: 'Telegram’да же сайтта, орусча же кыргызча — түнү жана дем алыш күндөрү. Бош убакытты гана көрөт, жазылуу дароо жадыбалга түшөт.',
        points: ['Бейтап «Келем» дегенде — сиз аны көрөсүз', 'ИИ-жардамчы суроолорго жооп берип, жазып коёт', 'Апа баласын өз Telegram’ынан жаздырат'] },
      { id: 'site', tab: 'Клиниканын сайты', title: 'Онлайн жазылуусу бар өз сайты',
        text: 'tish.kg/сиздин-клиника дарегинде даяр сайт: дарыгерлер, кызматтар жана баалар, пикирлер, кантип жетүү жана онлайн жазылуу. Сиздин маалыматтар менен дароо толтурулган.',
        points: ['Клиника «Клиники Tish» каталогунда: бейтаптар кызмат жана баа боюнча табат', 'Instagram, 2ГИС жана ресепшен үчүн шилтеме жана QR-код', 'Барактар Google’до көрүнөт — программистсиз'] },
      { id: 'reviews', tab: 'Пикирлер жана кайтуу', title: 'Бейтаптардын баалары жана кимди чакыруу керек',
        text: 'Кабыл алуудан кийин бейтап өз шилтемеси боюнча баа коёт — орточо баа клиниканын сайтында жана каталогдо көрүнөт. Tish кимди кайра чакыруу керектигин өзү табат.',
        points: ['Чакыруу — бир баскыч менен же мөөнөтүндө автоматтык түрдө', 'Канча бейтап кайтып келгени көрүнөт', 'Бүтпөгөн план — суммасы менен'] },
    ],
    howTitle: '5 мүнөттө кантип баштоо керек',
    how: [
      ['«Клиниканы каттоо» басыңыз', 'Клиниканын аталышы, шаар, атыңыз жана телефонуңуз.'],
      ['Telegram’да ырастаңыз', 'Бир баскыч менен. Клиника түзүлдү: «...дан» баалары менен кызматтар жана иш убактысы даяр.'],
      ['Бейтаптарга шилтеме жөнөтүңүз', 'Шилтеме аркылуу жазылуу дароо иштейт. Кесиптештериңизди чакырыңыз — кеңештер тиркемеде бар.'],
    ],
    helpNote: 'Өзүңүз каалабайсызбы? Номериңизди калтырыңыз — чалып, туташтырып, бейтаптарды Excel’ден же башка программадан көчүрүп беребиз.',
    offer: OFFER_I18N.ky.full, help: HELP_OFFER_I18N.ky,
    trustTitle: 'Клиниканын маалыматтары — коргоодо',
    trustLead: 'Медкарталар жана акча — купуя маалымат. Ал үчүн эмне кылабыз.',
    trust: [
      ['Ар кимдин өз укугу', 'Каттоо бөлүмү медкартаны, ассистент акчаны көрбөйт. Клиниканын маалыматын клиника гана көрөт.'],
      ['Аракеттер журналы', 'Ким жазылууну жокко чыгарды же жылдырды, төлөм алды, бааны өзгөрттү — көрүнөт.'],
      ['Күн сайын көчүрмө', 'Байланыш корголгон (HTTPS). Камдык көчүрмө — күн сайын, шифрленген жана серверден өзүнчө сакталат.'],
      ['Маалымат — сиздики', 'Бейтаптарды жана жазылууларды Excel’ге каалаган убакта жүктөп алсаңыз болот.'],
    ],
    faqTitle: 'Көп берилүүчү суроолор', faqPatients: 'Бейтаптарга', faqClinics: 'Клиникаларга',
    patientsFaq: [
      ['Tish аркылуу жазылуу канча турат?', 'Акысыз. Дарылоо үчүн клиникага төлөйсүз; «...дан» баалары клиниканын барагында көрүнөт.'],
      ['Клиника менин жазылуумду көрөбү?', 'Ооба, ал дароо клиниканын жадыбалында пайда болот. Telegram’да бот ырастоо жөнөтүп, мурунку күнү эскертет.'],
      ['Жазылууну кантип жылдырам же жокко чыгарам?', 'Telegram’да — Tish ботунда. Telegram жок болсо — tish.kg/my «Менин кабинетим» же клиниканын телефону аркылуу.'],
    ],
    clinicsFaq: [
      ['Tish канча турат?', 'Акысыз: бүт тиркеме ар кандай клиника жана жеке дарыгер үчүн акысыз — сыноо мөөнөтү, төлөм жана дарыгерлердин саны боюнча чек жок.'],
      ['Бир нерсе орнотуу керекпи?', 'Жок — Tish компьютерде жана телефондо браузерде иштейт.'],
      ['Telegram керекпи?', 'Жетекчиге — ооба: клиника Telegram’да бир баскыч менен ырасталат. Кызматкерлер логин же номер жана сырсөз менен киришет.'],
      ['Бизде Excel’де же башка программада база бар', 'Бейтаптарды жана жазылууларды көчүрүп беребиз — эч нерсе жоголбойт.'],
      ['Жеке дарыгерге ылайыктуубу?', 'Ооба: бир кресло — жазылуу, медкарта жана касса телефондо. Чоң клиникага да — ар бир кызматкердин өз укугу.'],
    ],
    finalTitle: 'Күнүмдүк иш азыраак — бейтап жана тынчтык көбүрөөк',
    finalText: 'Tish акысыз: бүт тиркеме, чектөөсүз, сыноо мөөнөтүсүз жана төлөмсүз. Маалыматты көчүрүүгө жана жөндөөгө жардам беребиз — жөн гана жазыңыз.',
    whatsapp: 'WhatsApp’ка жазуу', waText: 'Саламатсызбы! Клиника үчүн Tish жөнүндө билгим келет', signIn: 'Клиникалар үчүн кирүү', call: 'Чалуу',
    stickyLabel: OFFER_I18N.ky.full,
  },
}

function Img({ shot, className }: { shot: Shot; className?: string }) {
  return <img className={className} src={shot.src} alt={shot.alt} width={shot.w} height={shot.h} loading="lazy" decoding="async" />
}

/**
 * Глава «Для клиник» на главной: #for-clinics (шапка «Для клиник» ведёт сюда), задачи вкладками, «Как начать»,
 * «Под защитой», вопросы, последний призыв. На телефоне внутри главы снизу — «Регистрация клиники» и WhatsApp.
 */
export function HomeForClinics({ lang, links }: { lang: Lang; links: Links }) {
  const t = TEXTS[lang]
  // Регистрация клиники сама (src/signup): главное действие для клиники, как на /about. Метка from=home, а пришли из
  // Instagram (ссылка tish.kg в шапке профиля) — from=instagram: «Платформа → Аналитика → Откуда пришли клиники»
  const start = homeSignupLink('home')
  const demo = useDemoEnabled()
  const whatsapp = tishWhatsapp(t.waText, links.supportWhatsapp || undefined)
  const callPhone = links.supportPhone || TISH_PHONE
  const support = links.supportUrl || TISH_TELEGRAM
  const { chapter: chapterRef, final: finalRef, shown } = useStickyInside()
  return (
    <div className="hc" ref={chapterRef}>
      <section id="for-clinics" className="home-wrap hc-intro reveal" aria-labelledby="hc-title">
        <div className="hc-intro-copy">
          <p className="hc-eyebrow">{t.eyebrow}</p>
          <h2 id="hc-title" className="hc-title">{t.title}</h2>
          <p className="hc-lead">{t.lead}</p>
          <ul className="hc-facts">{t.facts.map((f) => <li key={f}><CheckIcon />{f}</li>)}</ul>
          <div className="hc-ctas">
            <a className="home-btn home-btn-primary hc-big" href={start}>{t.offer}</a>
            {demo && <a className="home-btn hc-big" href={DEMO_PATH}>{t.demo}</a>}
            <a className="hc-tour" href="/tour"><span className="hc-tour-ico" aria-hidden="true"><PlayIcon /></span>
              <span>{t.tour}<small>{t.tourSmall}</small></span></a>
            {/* Страница /about — главный рассказ для клиник; раньше с главной туда вела только ссылка в подвале */}
            <a className="hc-about" href="/about">{t.about}</a>
          </div>
        </div>
        <div className="hc-intro-vis">
          <div className="hc-duo">
            <div className="hc-desktop"><Img shot={desk('day', t.heroAlt[0])} /></div>
            <div className="hc-phone"><Img shot={phone('phone-day', t.heroAlt[1])} /></div>
          </div>
        </div>
      </section>

      <JobTabs t={t} />

      <section className="home-wrap hc-section reveal" aria-labelledby="hc-how">
        <div className="hc-how">
          <h2 id="hc-how">{t.howTitle}</h2>
          <ol className="hc-steps">
            {t.how.map(([title, text], i) => (
              <li key={title}><span className="hc-step-n" aria-hidden="true">{i + 1}</span><strong>{title}</strong><span>{text}</span></li>
            ))}
          </ol>
          {/* Две кнопки (2026-12-11): сами — «Регистрация клиники», с нами — «Помогите подключить» (белая с рамкой,
              вместо мелкой ссылки «Оставьте заявку»): заявка на /join#form, владельцу Tish приходит уведомление */}
          <div className="hc-how-foot">
            <div className="hc-ctas">
              <a className="home-btn home-btn-primary hc-big" href={start}>{t.offer}</a>
              <a className="home-btn hc-big" href={HELP_FORM}>{t.help}</a>
            </div>
            <p>{t.helpNote}</p>
          </div>
        </div>
      </section>

      <ClinicResults lang={lang} />

      <section className="home-wrap hc-section reveal" aria-labelledby="hc-trust">
        <div className="hc-head">
          <h2 id="hc-trust">{t.trustTitle}</h2>
          <p>{t.trustLead}</p>
        </div>
        <ul className="hc-trust">
          {t.trust.map(([title, text], i) => (
            <li key={title}><span className="hc-trust-ico" aria-hidden="true">{TRUST_ICONS[i]}</span><strong>{title}</strong><span>{text}</span></li>
          ))}
        </ul>
      </section>

      <section id="faq" className="home-wrap hc-section reveal" aria-labelledby="hc-faq">
        <h2 id="hc-faq">{t.faqTitle}</h2>
        <div className="hc-faq">
          <div role="group" aria-labelledby="hc-faq-p">
            <h3 id="hc-faq-p">{t.faqPatients}</h3>
            {t.patientsFaq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
          <div role="group" aria-labelledby="hc-faq-c">
            <h3 id="hc-faq-c">{t.faqClinics}</h3>
            {t.clinicsFaq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <section className="home-wrap hc-section reveal" aria-labelledby="hc-final" ref={finalRef}>
        <div className="hc-final">
          <img className="hc-final-logo" src={LOGO_BIG} alt="" width={84} height={84} loading="lazy" />
          <h2 id="hc-final">{t.finalTitle}</h2>
          <p>{t.finalText}</p>
          <div className="hc-ctas hc-center">
            <a className="home-btn home-btn-primary hc-big" href={start}>{t.offer}</a>
            <a className="home-btn hc-big" href={whatsapp} target="_blank" rel="noopener noreferrer"><WaIcon />{t.whatsapp}</a>
            <a className="home-btn hc-big" href={`tel:+${callPhone}`}>{t.call} <span className="num">{localPhone(callPhone)}</span></a>
          </div>
          {/* Остальная связь — строкой: Instagram и Telegram (полный список — в подвале ниже) */}
          <p className="hc-more-contacts">
            <a href={TISH_INSTAGRAM} target="_blank" rel="noopener noreferrer">Instagram {TISH_INSTAGRAM_NAME}</a>
            <span aria-hidden="true"> · </span>
            <a href={support} target="_blank" rel="noopener noreferrer">Telegram {tgHandle(support) ?? ''}</a>
          </p>
          <a className="hc-signin" href="/login">{t.signIn} →</a>
        </div>
      </section>

      {/* Телефон: внутри главы для клиник «Регистрация клиники» всегда под пальцем; у последнего призыва — прячется */}
      <div className={`hc-sticky${shown ? ' shown' : ''}`} role="group" aria-label={t.stickyLabel} aria-hidden={!shown}>
        <a className="home-btn" href={whatsapp} target="_blank" rel="noopener noreferrer" tabIndex={shown ? 0 : -1}><WaIcon />WhatsApp</a>
        <a className="home-btn home-btn-primary" href={start} tabIndex={shown ? 0 : -1}>{t.offer}</a>
      </div>
    </div>
  )
}

/**
 * Задачи клиники вкладками (шаблон WAI-ARIA Tabs: стрелки, Home/End). Картинки грузятся только у открытой вкладки —
 * семь снимков сразу заметно утяжелили бы главную для пациентов.
 */
function JobTabs({ t }: { t: Texts }) {
  const [active, setActive] = useState<JobId>('booking')
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const job = t.jobs.find((j) => j.id === active) ?? t.jobs[0]!
  const shots = JOB_SHOTS[job.id]
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = t.jobs.findIndex((j) => j.id === active)
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1
      : e.key === 'Home' ? 0 : e.key === 'End' ? t.jobs.length - 1 : null
    if (next == null) return
    e.preventDefault()
    const n = (next + t.jobs.length) % t.jobs.length
    setActive(t.jobs[n]!.id)
    tabs.current[n]?.focus()
  }
  return (
    <section id="features" className="home-wrap hc-section reveal" aria-labelledby="hc-jobs">
      <div className="hc-head">
        <h2 id="hc-jobs">{t.jobsTitle}</h2>
        <p>{t.jobsLead}</p>
      </div>
      <div className="hc-jobs">
        <div className="hc-tabs" role="tablist" aria-label={t.jobsTitle} aria-orientation="vertical" onKeyDown={onKey}>
          {t.jobs.map((j, i) => (
            <button key={j.id} ref={(el) => { tabs.current[i] = el }} type="button" role="tab" id={`hc-tab-${j.id}`}
              aria-selected={j.id === active} aria-controls="hc-panel" tabIndex={j.id === active ? 0 : -1}
              className={`hc-tab hc-tab-${j.id}`} onClick={() => setActive(j.id)}>
              <span className="hc-tab-ico" aria-hidden="true">{JOB_ICONS[j.id]}</span>{j.tab}
            </button>
          ))}
        </div>
        <div className="hc-panel" id="hc-panel" role="tabpanel" aria-labelledby={`hc-tab-${job.id}`} key={job.id}>
          <div className="hc-panel-copy">
            <h3>{job.title}</h3>
            <p>{job.text}</p>
            <ul className="hc-points">{job.points.map((p) => <li key={p}><CheckIcon />{p}</li>)}</ul>
          </div>
          <div className={`hc-panel-vis${shots.desktop ? (shots.phones.length ? ' duo' : ' solo') : ' phones'}`}>
            {shots.desktop && <div className="hc-desktop"><Img shot={shots.desktop} /></div>}
            {shots.phones.map((p) => <div key={p.src} className="hc-phone"><Img shot={p} /></div>)}
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * Липкие кнопки на телефоне: видны, пока глава «Для клиник» на экране, и прячутся у последнего призыва (там те же
 * кнопки крупно). Без IntersectionObserver (тесты, старый браузер) — не показываются: на странице кнопки и так есть.
 */
function useStickyInside() {
  const chapter = useRef<HTMLDivElement>(null)
  const final = useRef<HTMLElement>(null)
  const [inChapter, setInChapter] = useState(false)
  const [atFinal, setAtFinal] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !chapter.current || !final.current) return
    const a = new IntersectionObserver(([e]) => setInChapter(Boolean(e?.isIntersecting)), { rootMargin: '0px 0px -40% 0px' })
    const b = new IntersectionObserver(([e]) => setAtFinal(Boolean(e?.isIntersecting)), { threshold: 0.2 })
    a.observe(chapter.current)
    b.observe(final.current)
    return () => { a.disconnect(); b.disconnect() }
  }, [])
  return { chapter, final, shown: inChapter && !atFinal }
}

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
)

/** Линейные значки задач — рисунок 24×24, stroke 1.8, цвет — оттенок раздела CRM (DESIGN.md → icon-*). */
const JOB_ICONS: Record<JobId, ReactNode> = {
  booking: svg(<><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17M8 14h3" /></>),
  patients: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M3 20c.5-3.6 3-5.5 6-5.5s5.5 1.9 6 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c1.7.6 2.8 2.4 3 5.5" /></>),
  money: svg(<><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18M7 15h3" /></>),
  stock: svg(<><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>),
  bot: svg(<><path d="M21 4 3 11l6 2.5L11.5 20l3-4.2 4.5 3.2L21 4Z" /><path d="m9 13.5 7.5-5.5" /></>),
  site: svg(<><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M7 6.5h.01M10 6.5h.01M7 13h6M7 16h10" /></>),
  reviews: svg(<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />),
}

const TRUST_ICONS: ReactNode[] = [
  svg(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.6-3.8 3.4-6 7-6s6.4 2.2 7 6" /></>),
  svg(<><path d="M7 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A1.5 1.5 0 0 1 6 19V5" /><path d="M10 11h6M10 15h6" /></>),
  svg(<><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2" /></>),
  svg(<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></>),
]

function CheckIcon() {
  return (
    <svg className="hc-check" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5Z" /></svg>
}

function WaIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z" /><path d="M9.2 8.6c.2-.5.5-.5.8-.5h.5l.9 2.1-.6.8c.5 1 1.3 1.8 2.3 2.3l.8-.6 2.1.9v.5c0 .3 0 .6-.5.8-.8.4-1.8.3-3.4-.7a9 9 0 0 1-2.4-2.4c-1-1.6-1.1-2.6-.7-3.4Z" />
    </svg>
  )
}
