/** Тексты новых экранов приложения пациента (2026-12-27); остальные — в ../i18n. Подключены к общему переводчику. */
const RU: Record<string, string> = {
  // Меню
  paMenu: 'Разделы', paHome: 'Главная', paVisits: 'Приёмы', paVisitsTab: 'Приёмы', paFamily: 'Семья', paTreatment: 'Лечение', paPapers: 'Оплаты и документы', paBonuses: 'Бонусы', paCare: 'Чистка зубов',
  paBranch: 'В какой филиал записаться?', paClinics: 'Клиники и врачи', paProfile: 'Профиль', paMore: 'Ещё', paBook: 'Записаться', paBack: 'Назад',
  paVisitsHint: 'Ближайшие и вся история', paFamilyHint: 'Приёмы детей и родителей', paTreatmentHint: 'План, зубы, брекеты, гарантии', paPapersHint: 'Квитанции, снимки, назначения',
  paBonusesHint: 'Карта бонусов и «Приведи друга»', paCareHint: 'Таймер на 2 минуты и серия дней', paClinicsHint: 'Контакты, врачи, новости, вопрос клиникам', paProfileHint: 'Имя, язык, оформление, уведомления',
  paMyCabinet: 'Мой кабинет',
  // Главная
  paInDays: 'Ближайший приём — через {n}', paToday: 'Приём сегодня — ждём вас!', paTomorrow: 'Приём уже завтра', paNoVisitLead: 'Запишитесь на удобное время — это займёт минуту',
  paFamilyVisitLead: 'Ближайший приём в семье — {when}', paAt: 'в {time}', paDay1: '{n} день', paDay2: '{n} дня', paDay5: '{n} дней',
  paStatusOk: 'Подтверждена', paStatusWait: 'Ждёт подтверждения врача', paAlso: 'Ещё приёмы', paAllVisits: 'Все приёмы', paOtherClinic: 'Другая клиника',
  paWarn: 'Важно', paWarnMore: 'Ещё {n}', paWarnLess: 'Свернуть',
  paDeposit: 'Клиника просит предоплату {sum}', paDepositHint: 'За приём {when}', paDepositGo: 'Внести',
  paPlanWaits: 'План лечения ждёт вашего решения', paPlanWaitsOf: 'План лечения ждёт решения: {name}', paPlanWaitsHint: '{clinic} · {sum}', paPlanGo: 'Посмотреть',
  paDebt: 'Осталось оплатить {sum}', paDebtHint1: 'За один приём', paDebtHint: 'Приёмов с долгом: {n}', paDebtGo: 'Открыть',
  paBracesHint: '{when}, как в прошлый раз',
  paDue: 'Пора на профилактический осмотр', paDueOf: 'Пора на осмотр: {name}', paDueHint: 'Последний приём — {date}', paDueGo: 'Записать',
  paRate: 'Оцените приём', paRateHint: '{doctor}, {date}', paRateGo: 'Оценить',
  paTilesHint: 'Всё о вашем лечении — в одном месте',
  // Приёмы
  paSoon: 'Предстоящие', paPast: 'История', paWho: 'Чьи приёмы', paEveryone: 'Все', paMe: 'Я', paNoSoon: 'Приёмов впереди нет', paNoSoonOf: 'У {name} приёмов впереди нет',
  paNoPast: 'Здесь появятся прошедшие приёмы', paNoPastHint: 'После приёма здесь будет: какие зубы лечили, рекомендации врача, оплата и квитанция.',
  paAgain: 'Записаться снова', paAgainTo: 'Записаться снова: {service}, {doctor}', paPaid: 'Оплачено {sum}', paDebtLeft: 'Осталось {sum}',
  paShowMore: 'Показать ещё: {n}',
  // Приём подробно
  paWhere: 'Где', paVisitGone: 'Этой записи уже нет', paVisitGoneHint: 'Её отменили, перенесли в другую клинику или приём уже прошёл.',
  paCancelHint: 'Время освободится для других пациентов',
  // Семья
  paWholeFamily: 'Вся семья', paFamilySub: 'Все приёмы и осмотры близких — в одном месте', paYou: 'вы', paLastVisit: 'Последний приём', paCheckup: 'Профилактический осмотр',
  paCheckupDue: 'пора записаться', paCheckupOn: 'после {date}', paWardNote: 'Записывает клиника', paAdd: 'Добавить близкого', paAddHint: 'Ребёнка, родителя, супруга — и записывайте их со своего телефона',
  paAddTitle: 'Добавить близкого', paAddSubmit: 'Добавить', paAdded: '{name} — в вашей семье. Теперь можно записать на приём.', paHistoryOf: 'История: {name}', paHistory: 'История', paBookOf: 'Записать: {name}', paOpenVisit: 'Открыть приём: {name}',
  paAddFirst: 'Сначала запишитесь на приём — себя или ребёнка. После этого можно добавить остальных.', paAddLimit: 'В семье уже {n} — больше добавить нельзя', paYearsKy: '{n} жаш',
  // Лечение
  paTreatSub: 'План, зубы и всё, что вам поставили', paPlanAgreed: 'Согласован', paPlanWait: 'Ждёт решения', paPlanOpen: 'Открыть план',
  paPlanLate: 'Предложение истекло', paTeethCard: 'Мои зубы', paTeethCardHint: 'Что лечили и что в плане — на схеме', paCheckups: 'Профилактические осмотры', paRemind: 'Напоминать об осмотре', paRemindHint: 'Бот напишет, когда подойдёт время',
  paNoTreat: 'Планов лечения пока нет', paNoTreatHint: 'Врач пришлёт план с ценами сюда — вы сможете согласиться или задать вопрос.',
  // Документы
  paPapersSub: 'Квитанции, назначения, снимки и договоры — во всех клиниках', paTabPay: 'Оплаты', paTabRx: 'Назначения', paTabImages: 'Снимки', paTabContracts: 'Договоры', paTotalPaid: 'Оплачено', paTotalDebt: 'Осталось оплатить', paAllPaid: 'Долгов нет',
  paNoneHere: 'Здесь пока пусто', paNoPapers: 'Документов пока нет', paNoPapersHint: 'После приёма здесь появятся квитанция, назначения врача и снимки, которые он вам показал.', paDebtHow: 'Оплатить можно в клинике — на приёме или в регистратуре',
  // Бонусы
  paBonusSub: 'Клиника возвращает часть оплаты бонусами', paNoBonus: 'Бонусов пока нет', paNoBonusHint: 'Если ваша клиника начисляет бонусы, они появятся здесь после оплаты приёма.',
  // Клиники
  paClinicsSub: 'Где вы лечитесь и куда ещё можно записаться', paMyClinics: 'Мои клиники', paFindDoctor: 'Найти врача', paFindDoctorHint: 'Свободно сегодня, услуги и цены', paOpinion: 'Спросить клиники города', paOpinionHint: 'Напишите, что нужно, — они ответят, а вы выберете',
  paNews: 'Новости клиники', paNewsHint: 'Акции и объявления', paAboutClinic: 'О клинике', paNextHere: 'Приём {when}', paNoPhone: 'Телефон не указан', paLastHere: 'Последний приём — {date}', paChosen: 'Выбрана', paCall: 'Позвонить',
  // Профиль
  paProfileSub: 'Ваши данные и настройки приложения', paMyData: 'Мои данные', paLook: 'Язык и оформление', paAccount: 'Вход',
  // Уход
}

const KY: Record<string, string> = {
  paMenu: 'Бөлүмдөр', paHome: 'Башкы бет', paVisits: 'Кабыл алуулар', paVisitsTab: 'Кабылдоо', paFamily: 'Үй-бүлө', paTreatment: 'Дарылоо', paPapers: 'Төлөмдөр жана документтер', paBonuses: 'Бонустар', paCare: 'Тиш тазалоо',
  paBranch: 'Кайсы филиалга жазыласыз?', paClinics: 'Клиникалар жана дарыгерлер', paProfile: 'Профиль', paMore: 'Дагы', paBook: 'Жазылуу', paBack: 'Артка',
  paVisitsHint: 'Жакынкылары жана бүт тарыхы', paFamilyHint: 'Балдардын жана ата-эненин кабыл алуулары', paTreatmentHint: 'План, тиштер, брекеттер, кепилдиктер', paPapersHint: 'Дүмүрчөктөр, сүрөттөр, дайындоолор',
  paBonusesHint: 'Бонус картасы жана «Досуңду чакыр»', paCareHint: '2 мүнөттүк таймер жана күндөр сериясы', paClinicsHint: 'Байланыштар, дарыгерлер, жаңылыктар, клиникаларга суроо', paProfileHint: 'Аты-жөнү, тил, көрүнүш, билдирмелер',
  paMyCabinet: 'Менин кабинетим',
  paInDays: 'Жакынкы кабыл алууга {n} калды', paToday: 'Кабыл алуу бүгүн — күтөбүз!', paTomorrow: 'Кабыл алуу эртең', paNoVisitLead: 'Ыңгайлуу убакытка жазылыңыз — бир мүнөт гана кетет',
  paFamilyVisitLead: 'Үй-бүлөдөгү жакынкы кабыл алуу — {when}', paAt: 'саат {time}', paDay1: '{n} күн', paDay2: '{n} күн', paDay5: '{n} күн',
  paStatusOk: 'Ырасталды', paStatusWait: 'Дарыгердин ырастоосун күтүүдө', paAlso: 'Дагы кабыл алуулар', paAllVisits: 'Бардык кабыл алуулар', paOtherClinic: 'Башка клиника',
  paWarn: 'Маанилүү', paWarnMore: 'Дагы {n}', paWarnLess: 'Жыйнап коюу',
  paDeposit: 'Клиника алдын ала төлөм сурайт: {sum}', paDepositHint: 'Кабыл алуу үчүн: {when}', paDepositGo: 'Төлөө',
  paPlanWaits: 'Дарылоо планы чечимиңизди күтүүдө', paPlanWaitsOf: 'Дарылоо планы чечимди күтүүдө: {name}', paPlanWaitsHint: '{clinic} · {sum}', paPlanGo: 'Көрүү',
  paDebt: 'Төлөнө элек: {sum}', paDebtHint1: 'Бир кабыл алуу үчүн', paDebtHint: 'Карызы бар кабыл алуулар: {n}', paDebtGo: 'Ачуу',
  paBracesHint: '{when}, өткөн жолкудай',
  paDue: 'Профилактикалык кароого убакыт келди', paDueOf: 'Кароого убакыт келди: {name}', paDueHint: 'Акыркы кабыл алуу — {date}', paDueGo: 'Жаздыруу',
  paRate: 'Кабыл алууну баалаңыз', paRateHint: '{doctor}, {date}', paRateGo: 'Баалоо',
  paTilesHint: 'Дарылооңуз тууралуу баары — бир жерде',
  paSoon: 'Алдыдагы', paPast: 'Тарых', paWho: 'Кимдин кабыл алуулары', paEveryone: 'Баары', paMe: 'Мен', paNoSoon: 'Алдыда кабыл алуу жок', paNoSoonOf: '{name}: алдыда кабыл алуу жок',
  paNoPast: 'Өткөн кабыл алуулар ушул жерде болот', paNoPastHint: 'Кабыл алуудан кийин бул жерде: кайсы тиштер дарыланды, дарыгердин сунуштары, төлөм жана дүмүрчөк.',
  paAgain: 'Кайра жазылуу', paAgainTo: 'Кайра жазылуу: {service}, {doctor}', paPaid: 'Төлөндү: {sum}', paDebtLeft: 'Калды: {sum}',
  paShowMore: 'Дагы көрсөтүү: {n}',
  paWhere: 'Кайда', paVisitGone: 'Бул жазылуу жок болду', paVisitGoneHint: 'Аны жокко чыгарышкан, башка клиникага которушкан же кабыл алуу өтүп кеткен.',
  paCancelHint: 'Убакыт башка бейтаптар үчүн бошойт',
  paWholeFamily: 'Бүт үй-бүлө', paFamilySub: 'Жакындарыңыздын кабыл алуулары жана кароолору — бир жерде', paYou: 'сиз', paLastVisit: 'Акыркы кабыл алуу', paCheckup: 'Профилактикалык кароо',
  paCheckupDue: 'жазылууга убакыт келди', paCheckupOn: '{date} кийин', paWardNote: 'Клиника жаздырат', paAdd: 'Жакыныңызды кошуу', paAddHint: 'Балаңызды, ата-энеңизди, жубайыңызды — жана аларды өз телефонуңуздан жаздырыңыз',
  paAddTitle: 'Жакыныңызды кошуу', paAddSubmit: 'Кошуу', paAdded: '{name} — үй-бүлөңүздө. Эми кабыл алууга жаздырса болот.', paHistoryOf: 'Тарых: {name}', paHistory: 'Тарых', paBookOf: 'Жаздыруу: {name}', paOpenVisit: 'Кабыл алууну ачуу: {name}',
  paAddFirst: 'Адегенде өзүңүздү же балаңызды кабыл алууга жаздырыңыз. Андан кийин калгандарын кошсо болот.', paAddLimit: 'Үй-бүлөдө {n} киши бар — андан ашык кошууга болбойт', paYearsKy: '{n} жаш',
  paTreatSub: 'План, тиштер жана сизге коюлгандын баары', paPlanAgreed: 'Макулдашылды', paPlanWait: 'Чечимди күтүүдө', paPlanOpen: 'Планды ачуу',
  paPlanLate: 'Сунуштун мөөнөтү бүттү', paTeethCard: 'Менин тиштерим', paTeethCardHint: 'Эмне дарыланды жана планда эмне бар — схемада', paCheckups: 'Профилактикалык кароолор', paRemind: 'Кароо жөнүндө эскертүү', paRemindHint: 'Убактысы келгенде бот жазат',
  paNoTreat: 'Азырынча дарылоо планы жок', paNoTreatHint: 'Дарыгер баалары менен планды ушул жерге жөнөтөт — макул болсоңуз же суроо берсеңиз болот.',
  paPapersSub: 'Дүмүрчөктөр, дайындоолор, сүрөттөр жана келишимдер — бардык клиникаларда', paTabPay: 'Төлөмдөр', paTabRx: 'Дайындоолор', paTabImages: 'Сүрөттөр', paTabContracts: 'Келишимдер', paTotalPaid: 'Төлөндү', paTotalDebt: 'Төлөнө элек', paAllPaid: 'Карыз жок',
  paNoneHere: 'Бул жерде азырынча бош', paNoPapers: 'Азырынча документ жок', paNoPapersHint: 'Кабыл алуудан кийин бул жерде дүмүрчөк, дарыгердин дайындоолору жана сизге көрсөткөн сүрөттөр болот.', paDebtHow: 'Клиникада — кабыл алууда же каттоо бөлүмүндө төлөсө болот',
  paBonusSub: 'Клиника төлөмдүн бир бөлүгүн бонус менен кайтарат', paNoBonus: 'Азырынча бонус жок', paNoBonusHint: 'Клиникаңыз бонус эсептесе, алар кабыл алуу төлөнгөндөн кийин ушул жерде болот.',
  paClinicsSub: 'Кайда дарыланып жатасыз жана дагы кайда жазылса болот', paMyClinics: 'Менин клиникаларым', paFindDoctor: 'Дарыгер табуу', paFindDoctorHint: 'Бүгүн бош убакыт, кызматтар жана баалар', paOpinion: 'Шаардагы клиникалардан суроо', paOpinionHint: 'Эмне керек экенин жазыңыз — алар жооп берет, сиз тандайсыз',
  paNews: 'Клиниканын жаңылыктары', paNewsHint: 'Акциялар жана кулактандыруулар', paAboutClinic: 'Клиника жөнүндө', paNextHere: 'Кабыл алуу {when}', paNoPhone: 'Телефон көрсөтүлгөн эмес', paLastHere: 'Акыркы кабыл алуу — {date}', paChosen: 'Тандалган', paCall: 'Чалуу',
  paProfileSub: 'Маалыматыңыз жана тиркеменин жөндөөлөрү', paMyData: 'Менин маалыматым', paLook: 'Тил жана көрүнүш', paAccount: 'Кирүү',
}

export const APP_TEXTS: Record<'ru' | 'ky', Record<string, string>> = { ru: RU, ky: KY }
