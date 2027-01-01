import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

import type { Schemas } from '../api/client'
import { clinicMode } from './whatsapp'

/** «Откуда узнал о клинике» — как стандартный набор новой клиники (V110 бэкенда), часть вариантов. */
export const SOURCES: Schemas['PatientSourcesOption'][] = [
  { id: 11, code: 'INSTAGRAM', emoji: '📱', title: 'Instagram', titleKy: 'Instagram', active: true, position: 10, patients: 3 },
  { id: 12, code: 'MAPS', emoji: '🗺', title: '2ГИС', titleKy: '2ГИС', active: true, position: 20, patients: 0 },
  { id: 16, code: 'RECOMMENDATION', emoji: '🤝', title: 'Посоветовали знакомые', titleKy: 'Тааныштар сунушташты', active: true, position: 60, patients: 1 },
  { id: 19, code: 'ADS', emoji: '📣', title: 'Реклама', titleKy: 'Жарнама', active: false, position: 90, patients: 2 },
  { id: 20, code: 'OTHER', emoji: '✨', title: 'Другое', titleKy: 'Башка', active: true, position: 100, patients: 0 },
]

/** «Приведи друга» выключено — как у новой клиники. */
export const REFERRAL_OFF: Schemas['PatientReferralsSettingsView'] = {
  enabled: false, validDays: 60, previewRu: '', previewKy: '',
  friend: { kind: 'PERCENT', percent: 10, label: 'скидка 10 %' }, inviter: { kind: 'PERCENT', percent: 10, label: 'скидка 10 %' },
}

/**
 * Фальшивый бэкенд для тестов: обработчики добавляет каждый тест (server.use). Здесь — только
 * фоновые запросы полосы «Сегодня» (склад, выручка, касса) и карточки приёма (материалы, услуги): пусто, если тест не задал своё.
 */
/** «Когда звать человека» по умолчанию (V459): обязательные — всегда, галочки выключены. */
export const HANDOFF_DEFAULT: Schemas['HandoffsView'] = {
  childAge: 6,
  reasons: [
    { id: 'MEDICAL', label: 'медицинский вопрос', on: true, locked: true },
    { id: 'SYMPTOMS', label: 'острая боль, отёк или травма', on: true, locked: true },
    { id: 'COMPLAINT', label: 'жалоба или недовольство', on: true, locked: true },
    { id: 'PAYMENT', label: 'оплата, долг, возврат или документы', on: true, locked: true },
    { id: 'HUMAN', label: 'попросил человека', on: true, locked: true },
    { id: 'DISCOUNT', label: 'просит скидку или торгуется', on: false, locked: false },
    { id: 'CHILD', label: 'ребёнок младше 6 лет', on: false, locked: false },
    { id: 'COMPLEX_PRICE', label: 'цена имплантации, брекетов или протезов', on: false, locked: false },
    { id: 'DOCTOR', label: 'просит позвать врача', on: false, locked: false },
  ],
}

/** Отчёт «ИИ-админ окупился» без данных. */
export const AI_REPORT_EMPTY: Schemas['AiAdminReportView'] = {
  month: '2026-12', botOn: false, conversations: 0, closedByAi: 0, handedOff: 0, answers: 0, templateAnswers: 0, booked: 0,
  rescheduled: 0, cancelled: 0, handoffs: 0, reasons: [], offHours: 0, weekend: 0, savedMinutes: 0, answerMinutes: 3, actionMinutes: 5,
}

export const server = setupServer(
  // Отчёты об ошибках приложения (lib/clientErrors): сервер всегда отвечает 204
  http.post('*/web/client-error', () => new HttpResponse(null, { status: 204 })),
  // Календарь приёмов («Аналитика») и дни, когда клиники заходили («Платформа», V548): по умолчанию пусто
  http.get('*/api/appointments/days', () => HttpResponse.json([] satisfies Schemas['DayVisitsControllerDayVisits'][])),
  http.get('*/api/platform/clinics/activity', () => HttpResponse.json([] satisfies Schemas['ClinicActivityControllerClinicDays'][])),
  // Каталог и «Свободно сегодня» (сайт /clinics и «Найти врача» в Mini App): по умолчанию пусто
  http.get('*/web/clinics', () => HttpResponse.json([] satisfies Schemas['DirectoryControllerClinic'][])),
  // «Другие стоматологии» (V595): видны только согласившиеся — по умолчанию пусто
  // Заявок в клиники не из Tish у пациента нет
  http.get('*/api/patient/clinic-requests', () => HttpResponse.json([])),
  http.get('*/api/platform/outreach/catalog', () => HttpResponse.json({ shown: 0, noAddress: 0, requests: 0, confirmed: 0 } satisfies Schemas['OtherClinicsState'])),
  // Слой «с открытой карты» (V610) выключен, пока его не включит владелец платформы
  http.get('*/api/platform/outreach/open-map', () => HttpResponse.json({ on: false, shown: 0, places: [] } satisfies Schemas['OtherClinicsOpenMap'])),
  http.get('*/web/places', () => HttpResponse.json({ labs: [], places: [] } satisfies Schemas['CityPlacesPlaces'])),
  http.get('*/web/clinics/others', () => HttpResponse.json([] satisfies Schemas['OtherClinicsOtherClinic'][])),
  http.get('*/web/free-today', () => HttpResponse.json([] satisfies Schemas['FreeTodayWindow'][])),
  http.get('*/web/prices', () => HttpResponse.json([] satisfies Schemas['PricePagesTopic'][])),
  // «Опишите, что беспокоит» (подбор клиники): ИИ по умолчанию выключен — работают только правила lib/concern.ts
  http.get('*/web/concern', () => HttpResponse.json({ ai: false } satisfies Schemas['ConcernControllerInfo'])),
  http.get('*/web/links', () => HttpResponse.json({} satisfies Schemas['LinksControllerLinks'])),
  http.get('*/web/prices/clinic/:code', () => HttpResponse.json([] satisfies Schemas['TreatmentEstimate'][])),
  // «Сертификаты и награды» (V471): по умолчанию пусто
  // «Войти как»: кабинета лаборатории у этого Telegram обычно нет
  http.get('*/api/patient/lab', () => HttpResponse.json({ here: false } satisfies Schemas['LabDoorControllerDoor'])),
  http.get('*/api/labs/incoming', () => HttpResponse.json([] satisfies Schemas['LabClientViewsIncoming'][])),
  http.get('*/web/l/community/channels', () => HttpResponse.json([] satisfies Schemas['CommunityServiceChannelView'][])),
  http.get('*/web/l/help/questions', () => HttpResponse.json([] satisfies Schemas['LabHelpDeskQuestion'][])),
  http.get('*/web/l/clinics', () => HttpResponse.json([] satisfies Schemas['LabClientViewsTishClinic'][])),
  http.get('*/api/labs/sites', () => HttpResponse.json([] satisfies Schemas['LabPageViewsCard'][])),
  http.get('*/api/clinic/awards', () => HttpResponse.json([] satisfies Schemas['ClinicAwardsAward'][])),
  // Склад не пустой: на пустом «Расходы на склад» и «Заказ» спрятаны (layout/nav.ts); пустой склад тест задаёт сам
  http.get('*/api/supplies', () => HttpResponse.json([
    { id: 900, name: 'Перчатки', unit: 'пар', quantity: 100, minQuantity: 10, low: false },
  ] satisfies Schemas['SupplyView'][])),
  // Склад «по-простому» (2026-12-03): настройки склада, «Заполнить склад за минуту», себестоимость услуг
  http.get('*/api/supplies/settings', () => HttpResponse.json({ autoSpend: false, buyers: 'ADMIN_RECEPTION' } satisfies Schemas['StockSettingsView'])),
  http.get('*/api/supplies/start', () => HttpResponse.json([] satisfies Schemas['SupplyStarterStartRow'][])),
  http.get('*/api/service-types/supply-costs', () => HttpResponse.json([] satisfies Schemas['ServiceSuppliesCost'][])),
  // WhatsApp через Tish (V256): по умолчанию не подключён — напоминания как раньше (бот или WhatsApp вручную)
  http.get('*/api/clinic/whatsapp', () => HttpResponse.json({ available: false, connected: false, confirmation: true, reminder: true, soon: true,
    templates: [], recent: [], aiAnswers: false, aiReady: false, embedded: false, coexistence: false, voiceText: false, voiceAvailable: false, tokenInvalid: false, ...clinicMode(false) } satisfies Schemas['WhatsAppAdminClinicView'])),
  // Банк для оплаты по QR (V443): по умолчанию не подключён и без MKassa — оплата и «QR на оплату» как раньше
  http.get('*/api/clinic/bank', () => HttpResponse.json({ connected: false, working: false, keyPresent: true, mkassa: false,
    providers: [{ code: 'mbank', name: 'MBank', kind: 'BANK', available: false }] } satisfies Schemas['AcquiringServiceBankView'])),
  // «Мой WhatsApp» (V440): клиника на одном номере — раздела в «Моём профиле» нет
  http.get('*/api/clinic/whatsapp/mine', () => HttpResponse.json({ mode: 'CLINIC', available: false, connected: false, working: false,
    coexistence: false, tokenInvalid: false, approved: 0, pending: 0, rejected: 0, total: 24, clinicNumber: false } satisfies Schemas['WhatsAppAdminMyLineView'])),
  http.get('*/api/platform/whatsapp', () => HttpResponse.json({ enabled: false, webhookReady: false, graphVersion: 'v23.0',
    webhookPath: '/api/whatsapp/webhook', secretsKey: false, connections: [], last24h: {}, failures: [],
    signupReady: false, appWebhookReady: false, doctorLines: [], costs: [] } satisfies Schemas['WhatsAppAdminPlatformView'])),
  // «Кто может давать скидку» (форма оплаты): по умолчанию — только руководитель, и он же вошёл (fixtures.me — админ)
  // «QR на оплату»: по умолчанию QR банка не добавлен — кнопки нет (тесты оплаты не меняются)
  http.get('*/api/clinic/bank-qr', () => HttpResponse.json({ doctorIds: [] } satisfies Schemas['PayRequisitesControllerClinicBankQr'])),
  http.get('*/api/doctors/:id/pay/bank-qr', () => HttpResponse.json({} satisfies Schemas['PayRequisitesBankQrSettings'])),
  http.get('*/api/clinic/discounts', () => HttpResponse.json(
    { who: 'ADMIN', maxPercent: 10, canGive: true, myMaxPercent: 100 } satisfies Schemas['DiscountPoliciesPolicy'])),
  // «Согласование скидки»: по умолчанию заявок нет (204)
  http.get('*/api/appointments/:id/discount-request', () => new HttpResponse(null, { status: 204 })),
  // Диагнозы (шаг 3): подсказки в «Диагнозе» и «Аналитика → Диагнозы за период» — по умолчанию пусто
  http.get('*/api/diagnoses/suggest', () => HttpResponse.json({ codes: [], own: [] } satisfies Schemas['DiagnosesSuggestions'])),
  // Протоколы лечения: по умолчанию нет
  http.get('*/api/protocols', () => HttpResponse.json([] satisfies Schemas['TreatmentProtocolsSummary'][])),
  http.get('*/api/diagnoses/report', () => HttpResponse.json([] satisfies Schemas['DiagnosesCodeCount'][])),
  // Загрузка и конверсия (шаг 5Б, «Аналитика»): по умолчанию пусто
  http.get('*/api/appointments/load', ({ request }) => {
    const q = new URL(request.url).searchParams
    return HttpResponse.json({ from: q.get('from')!, to: q.get('to')!, doctors: [], chairs: [], plannedMinutes: 0, bookedMinutes: 0, doneMinutes: 0 } satisfies Schemas['OwnerReportsLoadView'])
  }),
  http.get('*/api/appointments/conversion', ({ request }) => {
    const q = new URL(request.url).searchParams
    return HttpResponse.json({ from: q.get('from')!, to: q.get('to')!, booked: 0, done: 0, cancelled: 0, noShow: 0, waiting: 0, patients: 0, continued: 0,
      newPatients: 0, returningPatients: 0, money: false, creators: [] } satisfies Schemas['OwnerReportsConversionView'])
  }),
  // Долги (полоса «Сегодня», карточка приёма): по умолчанию нет. Без обработчика запрос падал бы обрывом
  // сети — а это плашка «Tish обновляется» (api/updating.ts) поверх того, что проверяет тест
  http.get('*/api/appointments/debts', () => HttpResponse.json([] satisfies Schemas['PaymentQueryDebt'][])),
  // Долги из прежней программы (шаблон переезда): по умолчанию нет — блока в «Должниках» и карточке пациента нет
  http.get('*/api/opening-debts', () => HttpResponse.json([] satisfies Schemas['OpeningDebtsView'][])),
  // Аванс пациента (V243, шапка карточки, «Деньги», форма оплаты): по умолчанию пуст — строки «аванс …» и «С аванса» нет
  // Числа «Все · Долг · Аванс» над «Пациентами»: по умолчанию без денег — кнопок нет (тест задаёт свои)
  // «Пациенты в боте» (сводка над списком пациентов, плитка «Аналитики»): по умолчанию пациентов нет — метрики нет
  http.get('*/api/patients/bot-coverage', () => HttpResponse.json({ inBot: 0, total: 0, percent: 0 } satisfies Schemas['BotCoverageControllerCoverage'])),
  http.get('*/api/patients/recent/counts', () => HttpResponse.json({ all: 0 } satisfies Schemas['PatientListControllerCounts'])),
  http.get('*/api/patients/:patientId/advance', ({ params }) => HttpResponse.json(
    { patientId: Number(params.patientId), balanceSom: 0, members: [], entries: [] } satisfies Schemas['AdvancesView'])),
  // Подсказка «🪑 время коллеги по креслу» в «Новой записи» и переносе: по умолчанию коллеги в это время нет
  http.get('*/api/appointments/chair-check', () => HttpResponse.json({ strict: false, freeChairs: [], notified: [] } satisfies Schemas['ChairCheckView'])),
  http.get('*/api/appointments/chair-options', () => HttpResponse.json([] satisfies Schemas['ChairOptionView'][])),
  // «Смелый пациент» (V310 бэкенда): по умолчанию не предлагаем — тесты карточки приёма не видят блока
  http.get('*/api/appointments/:id/brave', () => HttpResponse.json(
    { firstName: 'Пациент', clinicName: 'Клиника', date: '2026-12-03', offer: false, canSend: false } satisfies Schemas['BraveCertificatesCertificate'])),
  // «🎁 Пригласите коллег» и /join?ref=…: по умолчанию нет — блоков нет (их тесты — account/invite.test.tsx, site/joinRef.test.tsx)
  http.get('*/api/clinic/referral', () => HttpResponse.json({ detail: 'нет' }, { status: 404 })),
  // «Приведи друга» пациентов (V260): по умолчанию выключено — подсказок в оплате, блока в карточке и карточки Mini App нет
  // (их тесты — refer/*.test.tsx)
  http.get('*/api/clinic/referral-settings', () => HttpResponse.json(REFERRAL_OFF)),
  http.get('*/api/appointments/:id/referral-offers', () => HttpResponse.json([] satisfies Schemas['PatientReferralsOffer'][])),
  http.get('*/api/patients/:id/referral', () => HttpResponse.json({ enabled: false, invited: 0, came: 0, rewardsAvailable: 0, rewardsUsed: 0,
    friends: [] } satisfies Schemas['PatientReferralsCard'])),
  // «Проверка карт» в «Аналитике»: по умолчанию всё дописано — плитки нет
  http.get('*/api/reports/card-check', () => HttpResponse.json({ visits: 0, noNote: 0, noDiagnosis: 0, noConsent: 0, noService: 0, noTeeth: 0, noOrder: 0, checks: ['SERVICE', 'TEETH'],
    rows: [], total: 0 } satisfies Schemas['CardChecksReport'])),
  http.get('*/api/reports/referrals', ({ request }) => {
    const q = new URL(request.url).searchParams
    return HttpResponse.json({ from: q.get('from')!, to: q.get('to')!, enabled: false, invited: 0, came: 0, revenueSom: 0, rewardsGiven: 0,
      rewardsUsed: 0, top: [] } satisfies Schemas['PatientReferralsReport'])
  }),
  http.get('*/api/patient/referral', () => HttpResponse.json({ enabled: false, validDays: 60, invited: 0, came: 0,
    rewardsUntil: [] } satisfies Schemas['PatientReferralsPatientLink'])),
  http.get('*/web/referral', () => HttpResponse.json({ detail: 'Приглашение не найдено' }, { status: 404 })),
  // Кейс на /join не заполнен — блока нет; черновик в «Платформа → Настройки» — пустой
  // Демо-клиника без регистрации: по умолчанию выключена (как на сервере) — кнопок «Посмотреть демо» нет
  http.get('*/api/platform/demo/entries', () => HttpResponse.json({ days: [], total: 0, enabled: false } satisfies Schemas['DemoControllerEntries'])),
  http.get('*/web/demo', () => HttpResponse.json({ enabled: false } satisfies Schemas['DemoControllerInfo'])),
  // «Свободно сегодня» в каталоге /clinics: по умолчанию окон нет — блока нет (site/freeToday.test.tsx)
  http.get('*/web/free-today', () => HttpResponse.json([] satisfies Schemas['FreeTodayWindow'][])),
  // «Клиники»: воронка пустая — тесты своих экранов задают своё
  http.get('*/api/platform/funnel', () => HttpResponse.json({ total: 0, stages: [], leads: [] } satisfies Schemas['SalesFunnelFunnel'])),
  // «Контент»: Instagram на сервере не подключён — кнопок публикации нет
  // Уведомления в приложение: по умолчанию на сервере не включены — блок в «Настройках» скрыт
  http.get('*/api/push', () => HttpResponse.json({ enabled: false, channel: 'TELEGRAM', devices: [] })),
  // «Логин и пароль»: по умолчанию вошли через Telegram — блока нет
  http.get('*/api/me/name', () => HttpResponse.json({ fullName: 'Айпери', editable: true } satisfies Schemas['StaffMembersOwnName'])),
  // «Мой профиль → Удаление аккаунта»: обычный сотрудник может удалить свой аккаунт; запроса на удаление клиники нет
  http.get('*/api/me/account-deletion', () => HttpResponse.json({ allowed: true, lastAdmin: false, admin: false, doctor: false, platform: false } satisfies Schemas['AccountDeletionPreview'])),
  http.get('*/api/support/clinic-deletion', () => HttpResponse.json({} satisfies Schemas['SupportTicketsClinicDeletion'])),
  // Чат ассистента: по умолчанию «не его» — вопрос уходит помощнику техподдержки, как до 2026-12-12 (account/HelpChat.tsx)
  http.post('*/api/assist/chat', () => HttpResponse.json({ handled: false, rows: [], keepButtons: false, template: false } satisfies Schemas['AssistChatAnswered'])),
  // Готовые вопросы Tish AI: по умолчанию сервер их не прислал — в приветствии прежние подсказки
  http.get('*/api/assist/quick', () => HttpResponse.json([] satisfies Schemas['AssistChatQuickChip'][])),
  // Распознавание речи на сервере не настроено — микрофона в чате нет (тест голоса включает сам)
  // Карточка дня Tish AI: пустой день — без денег и медкарты (тесты дня ставят свои цифры)
  http.get('*/api/assist/day', () => HttpResponse.json({ own: true, total: 0, done: 0, left: 0, unconfirmedTomorrow: 0,
    unconfirmedLink: 'screen=booked&day=tomorrow&unconfirmed=1', tasks: 0, upcoming: [], tomorrow: 0, todo: [] } satisfies Schemas['DayCardDay'])),
  http.get('*/api/assist/voice', () => HttpResponse.json({ available: false, speech: false, speechMaxChars: 600 } satisfies Schemas['AssistControllerVoice'])),
  http.get('*/api/me/password', () => HttpResponse.json({ phoneLogin: false, passwordSet: false, temporary: false, telegram: false, telegramCode: false } satisfies Schemas['PasswordControllerPasswordState'])),
  // «Мой профиль → Почта»: по умолчанию почта на сервере не настроена — блока нет (почту проверяет profileEmail.test)
  http.get('*/api/me/email', () => HttpResponse.json({ email: undefined, phoneLogin: false, available: false } satisfies Schemas['MyEmailControllerMyEmail'])),
  // «Мой профиль → Telegram»: вход через Telegram, бот настроен
  http.get('*/api/me/telegram', () => HttpResponse.json({ telegram: true, available: true } satisfies Schemas['TelegramChangeControllerMyTelegram'])),
  // Сведения о платформе: по умолчанию пусто
  http.get('*/api/platform-info', () => HttpResponse.json({ accessLog: false, accessNotify: false, accessRequiresGrant: false } satisfies Schemas['PlatformInfoInfo'])),
  // «Мои клиники» (ADR 0017 бэкенда): по умолчанию врач одной клиники — переключателя нет
  http.get('*/api/me/clinics', () => HttpResponse.json({ clinics: [{ clinicId: 1, clinicName: 'Улыбка', home: true, current: true, doctor: true }], canJoin: true } satisfies Schemas['DoctorSeatControllerClinicsView'])),
  http.get('*/api/me/clinics/branches', () => HttpResponse.json({ clinics: [], canOpen: false } satisfies Schemas['ClinicBranchesView'])),
  // Тур при первом входе: по умолчанию уже пройден — не закрывает экраны остальных тестов (тесты тура — tour/tour.test.tsx)
  http.get('*/api/me/tour', () => HttpResponse.json({ seenAt: '2026-11-01T06:00:00Z' } satisfies Schemas['StaffTourTourView'])),
  http.put('*/api/me/tour', () => HttpResponse.json({ seenAt: '2026-11-01T06:00:00Z' } satisfies Schemas['StaffTourTourView'])),
  // «Совет дня»: по умолчанию сегодня уже показали — карточки нет (свои тесты — tips/tips.test.tsx)
  http.get('*/api/me/tips', () => HttpResponse.json({ ready: false, shownToday: true, seen: [], off: false, used: [], hidden: false } satisfies Schemas['StaffTipsTipsView'])),
  // Код на свой номер не ждём (шаг «Код» в «Логин и пароль» после перезагрузки — свои тесты)
  http.get('*/api/me/password/code', () => HttpResponse.json({ pending: false, secondsLeft: 0, resendSeconds: 0 } satisfies Schemas['PasswordControllerCodePending'])),
  // Экран входа: незаконченного входа нет (шаг после перезагрузки — свои тесты)
  http.get('*/web/login/phone/pending', () => new HttpResponse(null, { status: 204 })),
  http.delete('*/web/login/phone/pending', () => new HttpResponse(null, { status: 204 })),
  // «Войти через Telegram»: подтверждения не ждём (ожидание и вход — layout/telegramLogin.test.tsx)
  http.get('*/web/login/telegram/status', () => HttpResponse.json({ state: 'none', secondsLeft: 0, link: null })),
  http.get('*/api/patient-sources', () => HttpResponse.json(SOURCES)),
  // Промокоды (V122): по умолчанию у клиники их нет
  http.get('*/api/promo-codes', () => HttpResponse.json([])),
  http.get('*/api/appointments/promo-codes', () => HttpResponse.json({ rows: [], money: false })),
  // «Пациенты от Tish» (V232): по умолчанию никого — тест отчёта (cash/tish.test.tsx) задаёт своё
  http.get('*/api/appointments/from-tish', () => HttpResponse.json({
    month: '2026-11', from: '2026-11-01', to: '2026-11-18', previousFrom: '2026-10-01', previousTo: '2026-10-18', partial: true,
    current: { newPatients: 0, came: 0, revenueSom: 0, allNewPatients: 0 }, previous: { newPatients: 0, came: 0, revenueSom: 0, allNewPatients: 0 }, channels: [],
    returned: { patients: 0, revenueSom: 0, invited: 0, autoInvited: 0 },
  } satisfies Schemas['TishReportControllerTishReport'])),
  http.get('*/api/appointments/revenue', () => HttpResponse.json({ totalSom: 0, paidCount: 0, unpaidCount: 0, byMethod: {}, days: [] })),
  http.get('*/api/appointments/to-pay', () => HttpResponse.json([])),
  http.get('*/api/appointments/unpaid-at-desk', () => HttpResponse.json([])),
  // «⭐ Попросить оценку» (V222): по умолчанию просить некого и в карточке кнопки нет — тесты оценки задают своё
  http.get('*/api/appointments/review-asks', () => HttpResponse.json([] satisfies Schemas['ReviewLinksCandidate'][])),
  http.get('*/api/appointments/:id/review-link', () => HttpResponse.json({ available: false, reason: 'rated' } satisfies Schemas['ReviewLinksDraft'])),
  // «Мой заработок» — по умолчанию нет (как у админа без кресла): тесты своих экранов не видят лишний чип
  http.get('*/api/me/earnings', () => HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })),
  // «Чистыми за месяц»: по умолчанию врач работает за клинику (блока нет), итога по врачам нет
  http.get('*/api/me/net-month', () => HttpResponse.json({ month: '2026-11', purchasedSom: 0 } satisfies Schemas['NetMonthMine'])),
  // Расходы: по умолчанию пусто (общие с долями — тоже), касса «Деньги» показывает приход, расход и итог
  http.get('*/api/expenses/shared', () => HttpResponse.json([] satisfies Schemas['ExpensesExpense'][])),
  http.get('*/api/expenses', () => HttpResponse.json([] satisfies Schemas['ExpensesExpense'][])),
  http.get('*/api/finance/net-month', () => HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })),
  http.get('*/api/appointments/report', () => HttpResponse.json([])),
  http.get('*/api/appointments/:id/supplies', () => HttpResponse.json([])),
  http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([])),
  http.get('*/api/service-types/:id/supplies', () => HttpResponse.json([])),
  http.get('*/api/supplies/starter', () => HttpResponse.json({ missing: [], services: [] })),
  http.get('*/api/care-memos/starter', () => HttpResponse.json([])),
  http.get('*/api/clinic/starter', () => HttpResponse.json({ services: [], memos: [], questions: [], sources: [], warranties: [] })),
  http.get('*/api/families', () => HttpResponse.json([])),
  http.get('*/api/comebacks', () => HttpResponse.json({ patients: [], planSom: 0, planPatients: 0, noShows: 0, recalls: 0 })),
  // Воронка планов лечения (волна 2): по умолчанию планов в период нет — плитки нет
  http.get('*/api/plans/funnel', ({ request }) => {
    const q = new URL(request.url).searchParams
    const zero = { count: 0, som: 0, now: 0 }
    const row = { proposed: zero, agreed: zero, inProgress: zero, completed: zero, refused: zero }
    return HttpResponse.json({ from: q.get('from') ?? '', to: q.get('to') ?? '', clinic: row, doctors: [] } satisfies Schemas['PlanStatesFunnel'])
  }),
  // Прогноз выручки (волна 2): по умолчанию не руководитель — плиток нет
  http.get('*/api/appointments/month-forecast', () => HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })),
  http.get('*/api/appointments/cash-forecast', () => HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })),
  // Окупаемость рекламы (волна 2): по умолчанию не руководитель — плитки нет
  http.get('*/api/ad-spend', () => HttpResponse.json({ status: 403, title: 'Forbidden' }, { status: 403 })),
  http.get('*/api/dropped', () => HttpResponse.json({ patients: [], total: 0, leftSom: 0, days: 30 } satisfies Schemas['PlanStatesBoard'])),
  // «Пациенты → Группы» (шаг 9А): по умолчанию ничего не делали — плитки в «Аналитике» нет
  // «Позвать снова»: числа карточек групп и группа карточки — пусто, пока тест не задал своё
  http.get('*/api/patient-groups', () => HttpResponse.json({ ready: [], tags: [], custom: [] } satisfies Schemas['SegmentServiceGroups'])),
  http.get('*/api/patient-groups/members', () => HttpResponse.json({ name: 'Группа', total: 0, inBot: 0, optedOut: 0, patients: [], taskTitle: 'Позвонить',
    messageText: 'Здравствуйте, {имя}!', history: [] } satisfies Schemas['SegmentServiceMembers'])),
  http.get('*/api/patient-groups/results', () => HttpResponse.json({ days: 90, messaged: 0, messagedBooked: 0, called: 0, calledBooked: 0 } satisfies Schemas['SegmentServiceResults'])),
  http.get('*/api/comebacks/auto', () => HttpResponse.json({ invites: [], total: 0, all: 0, booked: 0, week: 0, enabled: false } satisfies Schemas['AutoComebacksInvitedList'])),
  http.get('*/api/comebacks/result', () => HttpResponse.json({ invited: 0, returned: 0, returnedPlanSom: 0, paidSom: 0 })),
  // «💎 План есть, не записались» (2026-12-05): по умолчанию пусто — ни плашки, ни плитки, ни числа у «Позвать снова»
  http.get('*/api/comebacks/plans', () => HttpResponse.json({ patients: [], total: 0, totalSom: 0, allPatients: 0, allSom: 0, days: 30,
    doctors: [], sent: 0 } satisfies Schemas['ComebacksPlanBoard'])),
  // «Tish принёс» и показ клиники в «Результатах»: по умолчанию ноль и выключено
  http.get('*/api/tish-effect', () => HttpResponse.json({ period: 'QUARTER', from: '2026-09-06', to: '2026-12-05', effect: {
    totalSom: 0, newPatients: { patients: 0, came: 0, revenueSom: 0, channels: [] }, returned: { patients: 0, revenueSom: 0, invited: 0, autoInvited: 0 },
    debts: { patients: 0, collectedSom: 0 }, planStages: { stages: 0, patients: 0, som: 0 },
    noShows: { reminded: 0, remindedNoShow: 0, notReminded: 0, notRemindedNoShow: 0 }, selfBooking: { appointments: 0, selfBooked: 0 },
  } } satisfies Schemas['TishEffectControllerView'])),
  http.get('*/api/clinic/results-sharing', () => HttpResponse.json({ shown: false } satisfies Schemas['ResultsSharingControllerSharing'])),
  http.get('*/web/results', () => HttpResponse.json({ days: 90, shown: [], at: '2026-12-05T10:00:00Z' } satisfies Schemas['PublicResultsControllerResults'])),
  http.get('*/api/appointments/:id/visit-report', () => new HttpResponse(null, { status: 204 })),
  http.get('*/api/clinic/visit-report-ai', () => HttpResponse.json({ available: false, on: false } satisfies Schemas['VisitReportControllerAiSetting'])),
  http.get('*/api/patients/:id/guardian/relatives', () => HttpResponse.json([])),
  http.get('*/api/patients/:id/family', () => new HttpResponse(null, { status: 204 })),
  // Окно «Семья» и сегмент «Семьи» (2026-12-02): по умолчанию пациент не в семье, семей нет
  http.get('*/api/patients/:id/family/overview', () => new HttpResponse(null, { status: 204 })),
  http.get('*/api/families/summary', () => HttpResponse.json([])),
  http.get('*/api/service-types', () => HttpResponse.json([])),
  // «Часто» в выборе услуги: по умолчанию записей нет; раздел новой услуги — «Другое»
  http.get('*/api/service-types/popular', () => HttpResponse.json({ ids: [] } satisfies Schemas['ServiceTypeControllerPopular'])),
  http.get('*/api/service-types/group-guess', () => HttpResponse.json({ group: 'OTHER' } satisfies Schemas['ServiceTypeControllerGroupGuess'])),
  http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
  // «＋ Товар» в оплате (V380): по умолчанию ничего не продано и товаров нет
  http.get('*/api/appointments/:id/goods', () => HttpResponse.json([] satisfies Schemas['GoodsServiceSaleView'][])),
  http.get('*/api/appointments/:id/goods/options', () => HttpResponse.json([] satisfies Schemas['GoodsServiceGoods'][])),
  http.get('*/api/waitlist', () => HttpResponse.json([])),
  // Шаг 6Б: окна для листа ожидания и кто подходит — по умолчанию никого; именинников нет, авто-поздравление выключено
  http.get('*/api/waitlist/windows', () => HttpResponse.json([] satisfies Schemas['WaitlistWindowsFreeWindow'][])),
  http.get('*/api/waitlist/fits', () => HttpResponse.json([] satisfies Schemas['WaitlistWindowsMatch'][])),
  // «Ближайшее: завтра 11:30» у строк листа и задач: по умолчанию свободного времени не нашли
  http.get('*/api/waitlist/nearest', () => HttpResponse.json([] satisfies Schemas['WaitlistWindowsNearest'][])),
  http.get('*/api/tasks/nearest', () => HttpResponse.json([] satisfies Schemas['TaskSlotsTaskSlot'][])),
  http.get('*/api/birthdays/today', () => HttpResponse.json({ date: '2026-11-20', items: [] } satisfies Schemas['BirthdaysToday'])),
  http.get('*/api/birthdays', ({ request }) => {
    const q = new URL(request.url).searchParams
    return HttpResponse.json({ today: '2026-11-20', from: q.get('from') ?? '', to: q.get('to') ?? '', items: [] } satisfies Schemas['BirthdaysRange'])
  }),
  http.get('*/api/clinic/birthday-settings', () => HttpResponse.json({ autoGreet: false, greetHour: 10 } satisfies Schemas['BirthdaysSettings'])),
  // Подарок на день рождения этого дня рождения ещё не взяли (подсказка в оплате — один раз)
  http.get('*/api/birthdays/:patientId/gift-use', () => HttpResponse.json({ used: false } satisfies Schemas['BirthdaysGiftUse'])),
  // «Настройки → Главное»: напоминания накануне включены в 18:00 (V276), оценка — через 2 часа, «Позвать снова» выключено
  // Короткие дни в календаре записи («9–14» под датой): по умолчанию — нет
  http.get('*/api/patient/short-days', () => HttpResponse.json([] satisfies Schemas['BookingServiceShortDay'][])),
  http.get('*/web/booking/short-days', () => HttpResponse.json([] satisfies Schemas['BookingServiceShortDay'][])),
  http.get('*/api/patients/telegram-waiting', () => HttpResponse.json([])),
  http.get('*/api/patients/:id/telegram-waiting', () => new HttpResponse(null, { status: 204 })),
  http.get('*/api/patients/:id/telegram-accounts', () => HttpResponse.json({ linked: false, others: [] })),
  http.get('*/api/plans/installments/due', () => HttpResponse.json({ rows: [], overdueCount: 0, overdueSom: 0, remindersOn: false } satisfies Schemas['InstallmentDuesBoard'])),
  http.get('*/api/clinic/auto-reminders', () => HttpResponse.json({ enabled: true, hour: 18, minute: 0, hours: [12, 15, 18], prepTip: true, aftercareTips: false, twoDays: false, anamnesis: false, installmentReminders: false } satisfies Schemas['AutoRemindersControllerAutoRemindersView'])),
  http.get('*/api/clinic/review-timing', () => HttpResponse.json({ timing: 'TWO_HOURS' } satisfies Schemas['ReviewSettingsControllerReviewTimingView'])),
  http.get('*/api/clinic/review-change', () => HttpResponse.json({ days: 0 } satisfies Schemas['ReviewSettingsControllerReviewChangeView'])),
  http.get('*/api/clinic/comeback-auto', () => HttpResponse.json({
    settings: { enabled: false, plan: true, recall: true, noShow: true, cancelled: true, sendHour: 11, dailyLimit: 20 },
  } satisfies Schemas['AutoComebacksView'])),
  // График смен (V150): по умолчанию смен нет — в «Сводке дня» строки «На смене» нет
  // Неделя сотрудника (строка «Часы» в «Персонале»): по умолчанию — как у клиники
  http.get('*/api/shifts/weekly/:telegramId', () => HttpResponse.json({ telegramId: 0, custom: false, days: [] } satisfies Schemas['ShiftServiceWeekly'])),
  http.get('*/api/shifts', () => HttpResponse.json({ people: [], shifts: [], canEdit: false, me: 0 } satisfies Schemas['ShiftControllerSchedule'])),
  // «Бонусы пациентам» (V288): по умолчанию выключено — в оплате и в «Моей улыбке» бонусов нет
  http.get('*/api/patients/:id/cashback', () => HttpResponse.json({ enabled: false, balanceSom: 0, earnPercent: 5, spendPercent: 30, entries: [] } satisfies Schemas['CashbackAccount'])),
  http.get('*/api/patient/bonuses', () => HttpResponse.json([] satisfies Schemas['CashbackBalance'][])),
  // Настройка бонусов клиники: по умолчанию «включено» — подсказка «🎁 Бонусы как в супермаркете» на «Главном» не мешает другим тестам
  http.get('*/api/clinic/cashback', () => HttpResponse.json({ enabled: true, earnPercent: 5, spendPercent: 30 } satisfies Schemas['CashbackSettings'])),
  // «Пациенты → Запросы» (запросы города): число новых запросов города — по умолчанию нет
  http.get('*/api/clinic/opinions/count', () => HttpResponse.json({ count: 0 } satisfies Schemas['OpinionsCount'])),
  // «Склад → Заказ»: число у подраздела, список, поставщики, цены материала
  http.get('*/api/purchases/count', () => HttpResponse.json({ count: 0 } satisfies Schemas['PurchaseViewsCount'])),
  http.get('*/api/purchases', () => HttpResponse.json({ count: 0, groups: [], orders: [] } satisfies Schemas['PurchaseViewsPurchaseList'])),
  http.get('*/api/suppliers', () => HttpResponse.json([] satisfies Schemas['PurchaseViewsSupplierView'][])),
  http.get('*/api/supplies/:id/prices', () => HttpResponse.json({ suppliers: [], entries: [] } satisfies Schemas['PurchaseViewsPriceHistory'])),
  // Задачи (V218): по умолчанию нет ни одной — ни числа у «Задач», ни строки в расписании
  http.get('*/api/tasks/summary', () => HttpResponse.json({ overdue: 0 } satisfies Schemas['TaskControllerSummary'])),
  // «Новости Tish» в «Ещё» (2026-12-10): по умолчанию ещё ничего не отправляли
  http.get('*/api/tish-news', () => HttpResponse.json({ news: [] } satisfies Schemas['TishNewsControllerView'])),
  // «Мои цифры» врача (2026-12-14): полоска в «Моей клинике сегодня» и страница «Я → Мои цифры»
  http.get('*/api/doctor-stats', () => HttpResponse.json({
    doctorId: 1, doctorName: 'Айгерим Садыкова', visits: 0, patients: 0, month: '2026-12',
    thisMonth: { visits: 0, newPatients: 0 }, lastMonth: { visits: 0, newPatients: 0 }, reviews: 0, fiveStars: 0,
    topServices: [], goals: [], workDaysLeft: 0,
  } satisfies Schemas['DoctorStatsView'])),
  http.get('*/api/doctor-stats/clinic', () => HttpResponse.json({ month: '2026-12', rows: [] } satisfies Schemas['DoctorStatsTable'])),
  // 🔔 Колокольчик (V278): по умолчанию пусто — ни числа, ни уведомлений
  http.get('*/api/me/notifications/unread', () => HttpResponse.json({ unread: 0 } satisfies Schemas['BellControllerUnreadView'])),
  http.get('*/api/me/notifications', () => HttpResponse.json({ items: [], unread: 0, hasMore: false } satisfies Schemas['BellControllerNotificationsView'])),
  http.get('*/api/leads/summary', () => HttpResponse.json({ attention: 0 } satisfies Schemas['LeadControllerSummary'])),
  http.get('*/api/appointments/requests/count', () => HttpResponse.json({ count: 0 } satisfies Schemas['AppointmentControllerRequestCount'])),
  http.get('*/api/appointments/requests', () => HttpResponse.json([] satisfies Schemas['AppointmentView'][])),
  http.get('*/api/platform/attention', () => HttpResponse.json({ tickets: 0, applications: 0, payments: 0 } satisfies Schemas['PlatformAttentionCounts'])),
  http.get('*/api/leads', () => HttpResponse.json([] satisfies Schemas['LeadView'][])),
  http.get('*/api/leads/conversion', () => HttpResponse.json({ from: '2026-11-01', to: '2026-11-30', total: 0, booked: 0, refused: 0, channels: [] } satisfies Schemas['LeadServiceConversion'])),
  http.get('*/api/tasks/assignees', () => HttpResponse.json([] satisfies Schemas['TaskControllerAssignee'][])),
  http.get('*/api/tasks', () => HttpResponse.json([] satisfies Schemas['TaskView'][])),
  // Лаборатория (V221): по умолчанию ни работ, ни лабораторий, ни долгов
  http.get('*/api/lab-orders/debts', () => HttpResponse.json({ totalSom: 0, labs: [], comingSom: 0 } satisfies Schemas['LabControllerDebts'])),
  http.get('*/api/lab-orders/visits', () => HttpResponse.json([] satisfies Schemas['LabControllerVisit'][])),
  // «Добавить в оплату» после «Установлено»: по умолчанию предлагать нечего — окно не появляется
  http.get('*/api/lab-orders/:id/bill', () => HttpResponse.json({ lines: [] } satisfies Schemas['LabBillingOffer'])),
  http.get('*/api/labs/recent', () => HttpResponse.json({ labIds: [] } satisfies Schemas['LabControllerRecentLab'])),
  http.get('*/api/lab-orders/expenses', () => HttpResponse.json([] satisfies Schemas['ExpensesExpense'][])),
  http.get('*/api/lab-orders', () => HttpResponse.json([] satisfies Schemas['LabOrderView'][])),
  // «Гарантии на работы»: у пациента гарантий нет — блока в карточке и подсказки в приёме нет; в кабинете пациента — тоже пусто
  http.get('*/api/patients/:patientId/xrays', () => HttpResponse.json({ exams: [], yearUsv: 0, yearShots: 0, yearEstimated: false, presets: [] } satisfies Schemas['XrayLogPatientLog'])),
  http.get('*/api/patients/:patientId/warranties', () => HttpResponse.json([] satisfies Schemas['WarrantyView'][])),
  http.get('*/api/patient/warranties', () => HttpResponse.json({ cards: [] } satisfies Schemas['MyWarrantiesView'])),
  http.get('*/api/patients/:patientId/implants', () => HttpResponse.json({ implants: [], unrecorded: [], systems: [], healingUpperDays: 183, healingLowerDays: 91 } satisfies Schemas['ImplantsOfPatient'])),
  http.get('*/api/patient/implants', () => HttpResponse.json({ cards: [] } satisfies Schemas['MyImplantsView'])),
  // «Сообщество Tish»: число непрочитанного у раздела (Shell), каналы и «кто я» — пусто
  http.get('*/api/community/summary', () => HttpResponse.json({ unread: 0 } satisfies Schemas['CommunityControllerSummary'])),
  http.get('*/api/community/channels', () => HttpResponse.json([] satisfies Schemas['CommunityServiceChannelView'][])),
  http.get('*/api/community/channels/:id/pinned', () => HttpResponse.json([] satisfies Schemas['CommunityServiceMessageView'][])),
  http.get('*/api/community/me', () => HttpResponse.json({ name: 'Айгерим Садыкова', clinic: 'Стоматология «Демо»', moderator: false, banned: false } satisfies Schemas['CommunityServiceMe'])),
  http.get('*/api/labs', () => HttpResponse.json([] satisfies Schemas['LabView'][])),
  // Вопросы пациентов (V142): по умолчанию новых нет — бейджа у «Пациентов» нет
  http.get('*/api/patient-questions/new-count', () => HttpResponse.json({ count: 0 } satisfies Schemas['QuestionControllerNewCount'])),
  // «Летучка» в «Сводке дня»: по умолчанию пациентов с пометками нет — блока нет
  http.get('*/api/huddle', ({ request }) => HttpResponse.json({ date: new URL(request.url).searchParams.get('date') ?? '2026-01-01', visits: [], patients: 0, withDebt: 0, debtSom: 0, withPlan: 0, planLeftSom: 0 } satisfies Schemas['HuddleDay'])),
  // «Потенциал лечения» в «Аналитике»: по умолчанию живых планов нет — плитки нет
  http.get('*/api/plans/potential', () => HttpResponse.json({ all: { count: 0, leftSom: 0 }, notBooked: { count: 0, leftSom: 0 }, proposed: { count: 0, leftSom: 0 }, agreed: { count: 0, leftSom: 0 }, inProgress: { count: 0, leftSom: 0 }, call: [] } satisfies Schemas['PlanStatesPotential'])),
  http.get('*/api/clinic/bot-handoff', () => HttpResponse.json(HANDOFF_DEFAULT)),
  // «ИИ-админ готов на N%»: по умолчанию всё заполнено — списка «что заполнить» нет
  http.get('*/api/bot-ai/readiness', () => HttpResponse.json({ percent: 100, items: [] } satisfies Schemas['AiReadinessView'])),
  http.get('*/api/bot-ai/report', () => HttpResponse.json({ ...AI_REPORT_EMPTY, month: new Date().toISOString().slice(0, 7) })),
  http.get('*/api/patient-questions/week', () => HttpResponse.json({ asked: 0, aiAnswered: 0, aiBooked: 0, night: 0, notBooked: 0, slow: 0, lost: [] } satisfies Schemas['PatientQuestionsWeek'])),
  // Кресла (V185): по умолчанию у клиники их нет — значков и штриховки «кресло занято» нет
  http.get('*/api/chairs', () => HttpResponse.json([] satisfies Schemas['ChairOverview'][])),
  // Новый врач в «＋ Добавить сотрудника» по умолчанию получает новое кресло: создать и назначить
  http.post('*/api/chairs', () => HttpResponse.json({ id: 1, name: 'Кресло 1' } satisfies Schemas['ChairsChair'], { status: 201 })),
  http.put('*/api/doctors/:id/chair', () => HttpResponse.json([] satisfies Schemas['ChairOverview'][])),
  // «Персонал»: по умолчанию сотрудников без кресла и приглашений нет — только врачи
  http.get('*/api/members', () => HttpResponse.json([] satisfies Schemas['StaffMembersMemberView'][])),
  http.get('*/api/members/invites', () => HttpResponse.json([] satisfies Schemas['StaffMembersInviteView'][])),
  http.get('*/api/slots/nearest', () => HttpResponse.json({ specialties: [], slots: [] })),
  http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, starts: [], free: [], breaks: [] })),
  // Свободные дни врача за месяц: по умолчанию отметок нет — календарь как обычный
  http.get('*/api/slots/month', () => HttpResponse.json([] satisfies Schemas['SlotServiceFreeDay'][])),
  // ❗ «Важно для врача»: по умолчанию ни у кого нет отметок в анкете
  http.post('*/api/anamnesis/alerts', () => HttpResponse.json([] satisfies Schemas['AnamnesisAlert'][])),
  http.get('*/api/appointments/:id/note', () => HttpResponse.json({ note: '' })),
  http.get('*/api/appointments/:id/prescriptions', () => HttpResponse.json({ items: [], editable: true } satisfies Schemas['VisitPrescriptionsRead'])),
  http.get('*/api/patients/:id/notes', () => HttpResponse.json([])),
  // Шаг 8А: похожих карточек и событий ленты по умолчанию нет
  http.get('*/api/patients/duplicates', () => HttpResponse.json([] satisfies Schemas['PatientDuplicatesPair'][])),
  http.get('*/api/patients/not-duplicates', () => HttpResponse.json([] satisfies Schemas['PatientDuplicatesDismissed'][])),
  http.get('*/api/patients/:id/duplicates', () => HttpResponse.json([] satisfies Schemas['PatientDuplicatesMatch'][])),
  http.get('*/api/patients/:id/timeline', () => HttpResponse.json({ items: [] } satisfies Schemas['PatientTimelinePage'])),
  // «Зубы этого приёма» и история зубов по визитам (V155): по умолчанию ничего не отмечено
  http.get('*/api/appointments/:id/teeth', () => HttpResponse.json([] satisfies Schemas['VisitToothView'][])),
  // Карта зубов — у формулы в плане лечения (план с зубов); по умолчанию все здоровы
  http.get('*/api/patients/:id/teeth', () => HttpResponse.json([] satisfies Schemas['ToothView'][])),
  http.get('*/api/appointments/:id/continuations', () => HttpResponse.json([] satisfies Schemas['ContinuationOffer'][])),
  http.get('*/api/patients/:id/teeth/history', () => HttpResponse.json([] satisfies Schemas['VisitTeethView'][])),
  // Протезы на дугу (V442): по умолчанию нет
  http.get('*/api/patients/:id/prostheses', () => HttpResponse.json([] satisfies Schemas['ProsthesesView'][])),
  // Брекеты (V446): журнал пуст; кнопки размеров — обычная последовательность
  http.get('*/api/patients/:id/ortho/plan', () => HttpResponse.json({} satisfies Schemas['OrthoPlansView'])),
  http.get('*/api/patients/:id/ortho/expander', () => HttpResponse.json({} satisfies Schemas['OrthoExpandersView'])),
  http.get('*/api/patients/:id/ortho/retention', () => HttpResponse.json({} satisfies Schemas['OrthoRetentionView'])),
  http.get('*/api/patients/:id/ortho/ceph', () => HttpResponse.json({ items: [] } satisfies Schemas['OrthoCephCephs'])),
  http.get('*/api/patients/:id/ortho/models', () => HttpResponse.json({ items: [] } satisfies Schemas['OrthoModelsModels'])),
  http.get('*/api/patients/:id/ortho', () => HttpResponse.json({ items: [], active: [] } satisfies Schemas['OrthoItemsLog'])),
  http.get('*/api/ortho/wire-sizes', () => HttpResponse.json(([['0.012', '12'], ['0.014', '14'], ['0.016', '16'], ['0.018', '18'],
    ['0.016x0.022', '16×22'], ['0.017x0.025', '17×25'], ['0.019x0.025', '19×25']] as const)
    .map(([size, label]) => ({ size, label, shape: size.includes('x') ? 'RECT' as const : 'ROUND' as const })) satisfies Schemas['OrthoItemsWireSize'][])),
  http.get('*/api/patients/:id/plan', () => HttpResponse.json([] satisfies Schemas['TreatmentStepView'][])),
  // Статус плана (V236): плана нет — status пусто, нули
  // Варианты плана (V254): по умолчанию — пусто, план работает как один вариант
  http.get('*/api/patients/:id/plan/variants', () => HttpResponse.json({ variants: [], switchable: true } satisfies Schemas['PlanVariantsVariants'])),
  http.get('*/api/patients/:id/plan/next', () => HttpResponse.json({ planActive: false, stepIds: [] } satisfies Schemas['TreatmentPlanNextStep'])),
  http.get('*/api/patients/:id/plan/status', () => HttpResponse.json({ done: 0, total: 0, doneSom: 0, totalSom: 0, manualAgreed: false } satisfies Schemas['PlanStatesProgress'])),
  http.get('*/api/patients/:id/expenses', () => HttpResponse.json([])),
  http.get('*/api/patients/:id/anamnesis', () => HttpResponse.json({ items: [] })),
  // Нужна ли анкета (карточка приёма): по умолчанию нет — вопросов у клиники нет
  http.get('*/api/patients/:id/home-sign/anamnesis', () => HttpResponse.json({ needed: false, old: false, bot: false, byPatient: false } satisfies Schemas['HomeSignsAnamnesisState'])),
  // Согласие на публикацию фото (V139): по умолчанию его нет — «До / после» выключена
  http.get('*/api/patients/:id/files', () => HttpResponse.json([] satisfies Schemas['PatientFilesView'][])),
  // Договор с пациентом (V181): по умолчанию не подписан
  http.get('*/api/patients/:id/contract', () => HttpResponse.json({ signed: false, title: 'Договор', text: 'Текст договора', canSign: true, hasSignature: false, hasScan: false, signedHome: false } satisfies Schemas['PatientContractsView'])),
  http.get('*/api/patients/:id/publication-consent', () => HttpResponse.json({} satisfies Schemas['PublicationConsentsView'])),
  // Опрос команды Tish (src/survey): по умолчанию ответа никто не ждёт — приглашения нет
  http.get('*/api/surveys/current', () => HttpResponse.json({} satisfies Schemas['SurveyAnswersCurrent'])),
  // Напоминания админу (AdminNotices): по умолчанию всё в порядке — напоминаний нет
  http.get('*/api/clinic/agreement', () => HttpResponse.json({ scans: [] })),
  http.get('*/api/clinic', () => HttpResponse.json({ legalName: 'ИП Тест', address: 'Бишкек' })),
  // «Перерывы и выходные» (их видят и часы работы): по умолчанию нет; врач работает каждый день 09–18
  http.get('*/api/time-off', () => HttpResponse.json([])),
  // «Как оплатить мне» в карточке врача (V225): по умолчанию не заполнено, выручку собирает клиника
  http.get('*/api/doctors/:id/pay', () => HttpResponse.json({ hasQr: false, ownRevenue: false } satisfies Schemas['PayRequisitesDoctorPay'])),
  // «Телефон для пациентов» врача (V252): по умолчанию не указан
  http.get('*/api/doctors/:id/patient-phone', () => HttpResponse.json({} satisfies Schemas['DoctorServicePatientPhone'])),
  http.get('*/api/doctors/:id/hours', () => HttpResponse.json({ custom: false, days: (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const)
    .map((weekday) => ({ weekday, start: '09:00:00', end: '18:00:00' })) } satisfies Schemas['DoctorHoursView'])),
  http.get('*/api/settings', () => HttpResponse.json({ clinicSignature: 'Стоматология «Тест»', reminderContact: 'CLINIC', doctorPhones: {} })),
  // Документы приёма и плана (src/print): по умолчанию у услуги памятки нет, квитанция пустая
  http.get('*/api/appointments/:id/care-memo', () => HttpResponse.json({ telegram: false, ky: false } satisfies Schemas['CareMemosAppointmentMemo'])),
  // «Приведите друга» под строками «Отправить пациенту»: акции нет — подсказки нет
  http.post('*/api/appointments/:id/send-bundle/preview', () => HttpResponse.json({ parts: 0, stars: false, referral: { on: false, added: false, bot: false } } satisfies Schemas['VisitBundlesPreview'])),
  http.get('*/api/care-memos', () => HttpResponse.json([] satisfies Schemas['CareMemosCareMemoView'][])),
  http.get('*/api/care-memos/links', () => HttpResponse.json([] satisfies Schemas['CareMemosLink'][])),
  http.get('*/api/appointments/:id/receipt', () => HttpResponse.json({ payments: [], text: '', telegram: false, appointmentId: 0, paidSom: 0, debtSom: 0 } satisfies Schemas['ReceiptsReceiptView'])),
  // План с ценами (V140): по умолчанию не отправляли, у пациента в Mini App плана нет
  http.get('*/api/patients/:id/plan/offers', () => HttpResponse.json([] satisfies Schemas['PlanOffersOfferView'][])),
  http.get('*/api/patient/plans', () => HttpResponse.json([] satisfies Schemas['PlanOffersPatientPlan'][])),
  // «Моя улыбка» и «Для вас» на главной: по умолчанию визитов нет; вечернее напоминание о чистке выключено
  http.get('*/api/patient/smile', () => HttpResponse.json({ reminders: false, clinics: [], checkups: [] } satisfies Schemas['MySmileView'])),
  http.get('*/api/patient/documents', () => HttpResponse.json({ payments: [], contracts: [], prescriptions: [], works: [], images: [] } satisfies Schemas['PatientDocumentsView'])),
  http.get('*/api/patient/health', () => HttpResponse.json({ cards: [] } satisfies Schemas['MyHealthView'])),
  http.get('*/api/patient/braces', () => HttpResponse.json({ cards: [] } satisfies Schemas['MyBracesView'])),
  http.get('*/api/patient/news', () => HttpResponse.json({ news: [], subscribed: false } satisfies Schemas['NewsControllerPatientNews'])),
  http.get('*/api/patient/platform-info', () => HttpResponse.json({ accessLog: false, accessNotify: false, accessRequiresGrant: false } satisfies Schemas['PlatformInfoInfo'])),
  http.get('*/api/patient/brush-reminder', () => HttpResponse.json({ enabled: false, hour: 21 } satisfies Schemas['BrushReminderView'])),
  // PDF плана (собирает сервер) — «%PDF-» хватает: окна «Отправить листом» и «Отправить план пациенту» грузят его заранее
  http.post('*/api/patients/:id/plan/pdf', () => new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), {
    headers: { 'Content-Type': 'application/pdf' },
  })),
  http.get('*/api/patients/:id/plan/message', () => HttpResponse.json({ text: '', telegram: false } satisfies Schemas['PatientMessage'])),
  // Метки пациентов (V239): по умолчанию у клиники только встроенная «ВИП» (свои тесты — tags/tags.test.tsx)
  http.get('*/api/patient-tags', () => HttpResponse.json([{ id: 1, code: 'VIP', name: 'ВИП', color: 'yellow', position: 10, patients: 0 }] satisfies Schemas['PatientTagsTag'][])),
)
