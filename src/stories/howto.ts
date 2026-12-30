import type { Schemas } from '../api/client'
import { subsOf } from '../layout/nav'
import type { Page } from '../lib/route'
import { isAssistant, seesAllMoney, seesOwnEarnings } from '../lib/roles'
import { guideImage, type StorySet } from './types'

type Me = Schemas['BookingViewsMe']

/** Перейти в раздел или подраздел (#/раздел/подраздел). */
function go(target: string): () => void {
  return () => { window.location.hash = `/${target}` }
}

/** Подраздел есть у человека в меню — те же права, что у меню (layout/nav). Касса — не ассистенту: денег он не видит. */
function has(me: Me, page: Page, sub?: string): boolean {
  const subs = subsOf(page, me)
  if (page === 'cash' && isAssistant(me)) return false
  return sub ? subs.some((s) => s.key === sub) : true
}

/** Медкарту и план видят врачи, ассистенты и руководитель; регистратура без кресла — нет (как в руководстве). */
function clinical(me: Me): boolean {
  return Boolean(me.admin || me.doctorId != null || isAssistant(me))
}

/**
 * «Как сделать в Tish» — короткие истории по главам руководства (src/site/guide/content.ts): те же снимки
 * (public/guide, вымышленная клиника) и те же шаги, только коротко — 2–3 слайда, что нажать. Подробно — в «Помощь →
 * Руководство». Кому набор: по тем же правам, что меню; пустой набор ряд не покажет.
 */
export function howtoSets(me: Me): StorySet[] {
  const money = !isAssistant(me)
  const sets: StorySet[] = [
    {
      id: 'howto-zapis',
      title: 'Запись за 4 секунды',
      icon: '⚡',
      tone: 'var(--ico-schedule)',
      slides: [
        { key: 'free', title: 'Нажмите на свободное время', text: 'Врач и время подставятся сами. Дальше — имя, «＋ Новый пациент», номер и «Записать».',
          image: guideImage('novaya-zapis.webp'), imageAlt: 'Форма «Новая запись»', action: { label: 'Открыть расписание', run: go('schedule') } },
        { key: 'now', title: 'Пришёл без записи — «⚡ Сейчас»', text: '«＋ Новая запись» → «⚡ Сейчас» → пациент и услуга → «Начать приём». Приём — с этой минуты.',
          image: guideImage('prinyat-seichas.webp'), imageAlt: 'Кнопка «⚡ Сейчас» в новой записи', action: { label: 'Открыть расписание', run: go('schedule') } },
        { key: 'request', title: 'Заявки из бота', text: 'Пациент записался сам — в расписании заявка. Откройте её и нажмите «Подтвердить».',
          image: guideImage('zayavka.webp'), imageAlt: 'Карточка заявки из бота', action: { label: 'Открыть расписание', run: go('schedule') } },
      ],
    },
    {
      id: 'howto-napominaniya',
      title: 'Напоминания',
      icon: '🔔',
      tone: 'var(--ico-patients)',
      slides: [
        { key: 'bot', title: 'Бот напоминает сам', text: 'Тем, кто записался через бота, — накануне вечером, с кнопками «Приду» и «Нужно перенести». Ответ сразу виден в карточке.',
          image: guideImage('napomnit.webp'), imageAlt: 'Карточка записи с напоминанием' },
        { key: 'wa', title: 'Остальным — из карточки приёма', text: '«📞 Связаться» → «Напомнить о приёме в WhatsApp»: текст готов, только отправить. Пациент ответил по телефону — нажмите статус и выберите ответ.',
          image: guideImage('napomnit.webp'), imageAlt: 'Карточка записи: «Связаться»', action: { label: 'Открыть расписание', run: go('schedule') } },
        ...(has(me, 'settings', 'messages') ? [{ key: 'text', title: 'Свой текст напоминания', text: '«Настройки → Сообщения пациентам → Напоминание о приёме»: свои слова, язык и предпросмотр.',
          image: guideImage('tekst-napominaniya.webp'), imageAlt: 'Настройка текста напоминания', action: { label: 'Открыть настройку', run: go('settings/messages') } }] : []),
      ],
    },
    {
      id: 'howto-kassa',
      title: 'Касса',
      icon: '💰',
      tone: 'var(--ico-cash)',
      slides: money ? [
        { key: 'pay', title: 'Оплата после приёма', text: '«Приём состоялся» → «Принять оплату»: сумма кнопками цен, «Всё сразу» или «Часть, остальное потом», чем заплатил → «Сохранить оплату».',
          image: guideImage('oplata.webp'), imageAlt: 'Форма оплаты приёма', action: { label: 'Открыть расписание', run: go('schedule') } },
        ...(has(me, 'cash', 'debtors') ? [{ key: 'debt', title: 'Должники', text: '«Касса → Должники» → «Напомнить»: вежливое сообщение с суммой от бота клиники или в WhatsApp.',
          image: guideImage('dolzhniki.webp'), imageAlt: 'Список должников', action: { label: 'Открыть должников', run: go('cash/debtors') } }] : []),
        ...(has(me, 'cash', 'money') ? [{ key: 'money', title: 'Деньги за период', text: '«Касса → Деньги»: касса и выручка по приёмам за день, неделю или месяц.',
          image: guideImage('kassa.webp'), imageAlt: '«Касса → Деньги»', action: { label: 'Открыть кассу', run: go('cash/money') } }] : []),
      ] : [],
    },
    {
      id: 'howto-plan',
      title: 'План лечения',
      icon: '🦷',
      tone: 'var(--ico-clinic)',
      slides: clinical(me) ? [
        { key: 'teeth', title: 'План — с зубов', text: 'В медкарте пациента нажмите зубы → «Что сделать» → услуга из прайса. Цена подставится за зуб.',
          image: guideImage('plan.webp'), imageAlt: 'План лечения: зубная формула и этапы', action: { label: 'Открыть пациентов', run: go('patients') } },
        { key: 'send', title: 'Отправить план пациенту', text: '«Отправить план пациенту» → Telegram или WhatsApp. Пациент соглашается одной кнопкой — вам придёт уведомление.',
          image: guideImage('plan-otpravit.webp'), imageAlt: 'Окно «Отправить план пациенту»', action: { label: 'Открыть пациентов', run: go('patients') } },
      ] : [],
    },
    {
      id: 'howto-sklad',
      title: 'Склад',
      icon: '📦',
      tone: 'var(--ico-stock)',
      slides: has(me, 'stock') && subsOf('stock', me).length > 0 ? [
        { key: 'list', title: 'Остатки', text: '«Только заканчивается» — что пора купить. «−1» — списать штуку, ошиблись — «Вернуть».',
          image: guideImage('sklad.webp'), imageAlt: '«Склад → Остатки»', action: { label: 'Открыть склад', run: go('stock/materials') } },
        { key: 'supply', title: 'Пришла поставка', text: 'Нажмите на материал → «＋ Пришла поставка»: сколько, сумма и дата. Минимум — в «Настройках» материала.',
          image: guideImage('material.webp'), imageAlt: 'Карточка материала', action: { label: 'Открыть склад', run: go('stock/materials') } },
      ] : [],
    },
    {
      id: 'howto-ozhidanie',
      title: 'Лист ожидания',
      icon: '⏳',
      tone: 'var(--ico-patients)',
      slides: has(me, 'patients', 'waitlist') ? [
        { key: 'add', title: 'Хочет прийти раньше', text: '«Пациенты → Лист ожидания» → «＋ Добавить»: врач, длительность и «Когда удобно». Освободилось окно — «Записать».',
          image: guideImage('list-ozhidaniya.webp'), imageAlt: 'Лист ожидания', action: { label: 'Открыть лист ожидания', run: go('patients/waitlist') } },
      ] : [],
    },
  ]
  return sets.filter((s) => s.slides.length > 0)
}

/**
 * Истории страницы раздела на телефоне (layout/SectionHub.tsx, 2026-12-10): «как сделать» именно в этом разделе — коротко,
 * 1–3 слайда, кнопка ведёт туда, где это делается. Где набор уже есть в «Ещё» (напоминания, лист ожидания, план, склад), —
 * тот же набор с тем же id: посмотрели в одном месте — кольцо серое и в другом. Права — те же, что у меню: денег — только
 * тем, кто видит деньги (у остальных страницы «Кассы» и нет), медкарты — не регистратуре, настройки — тем, у кого пункт есть.
 */
export function sectionHowto(me: Me, page: Page): StorySet[] {
  const common = howtoSets(me)
  const reuse = (id: string) => common.filter((s) => s.id === id)
  const attract = has(me, 'settings', 'attract')
  if (page === 'patients') {
    const sets: StorySet[] = [
      {
        id: 'hub-p-comeback',
        title: 'Позвать снова',
        icon: '📣',
        tone: 'var(--ico-patients)',
        slides: has(me, 'patients', 'comeback') ? [
          { key: 'who', title: 'Кого позвать — считает Tish', text: '«Пациенты → Позвать снова»: план есть, а не записались, бросили лечение, отменили, пора на осмотр. Нажмите строку вверху — выберите, кого звать.',
            image: guideImage('vernut.webp'), imageAlt: '«Позвать снова»: кого звать и приглашение', action: { label: 'Открыть «Позвать снова»', run: go('patients/comeback') } },
          { key: 'invite', title: '«Пригласить» — текст уже готов', text: 'По плану лечения или от ИИ: поправьте и отправьте в Telegram с кнопкой «Записаться» или в WhatsApp. Сразу многим — «Позвать всех».',
            action: { label: 'Открыть «Позвать снова»', run: go('patients/comeback') } },
          ...(attract ? [{ key: 'auto', title: 'Звать автоматически', text: '«Настройки → Привлечение пациентов → Позвать снова»: раз в день бот сам пригласит тех, кто в боте. Одному пациенту — не чаще раза в 30 дней.',
            action: { label: 'Открыть настройку', run: go('settings/attract') } }] : []),
        ] : [],
      },
      ...reuse('howto-napominaniya'),
      {
        id: 'hub-p-birthdays',
        title: 'Дни рождения',
        icon: '🎂',
        tone: 'var(--ico-appearance)',
        slides: has(me, 'patients', 'birthdays') ? [
          { key: 'today', title: 'Кого поздравить сегодня', text: '«Пациенты → Дни рождения»: «Поздравить через бот» или «🎉 Поздравить» (откроется WhatsApp) — готовый текст с названием клиники, по-русски или по-кыргызски.',
            action: { label: 'Открыть дни рождения', run: go('patients/birthdays') } },
          ...(attract ? [{ key: 'auto', title: 'Бот поздравит сам — с подарком', text: '«Настройки → Привлечение пациентов → Дни рождения»: поздравлять утром автоматически и «🎁 Подарок» — скидка или профчистка, промокод Tish заведёт сам.',
            action: { label: 'Открыть настройку', run: go('settings/attract') } }] : []),
        ] : [],
      },
      {
        id: 'hub-p-nobot',
        // Неразрывные пробелы: подпись в две строки — «Без бота» / «→ в бот», а не «Без бота → в» / «бот»
        title: 'Без бота →\u00a0в\u00a0бот',
        icon: '📲',
        tone: 'var(--ico-learn)',
        slides: has(me, 'patients', 'nobot') ? [
          { key: 'why', title: 'В боте — меньше звонков', text: 'Пациенту в боте напоминания уходят сами и бесплатно: он отвечает «Приду» или переносит приём, получает отчёт о визите.' },
          { key: 'invite', title: 'Пригласить одной ссылкой', text: '«Пациенты → Без бота» — сначала те, у кого скоро приём. «📲 Пригласить» → WhatsApp или SMS: пациент нажимает «Старт» — и он в боте, номер вводить не нужно.',
            action: { label: 'Открыть «Без бота»', run: go('patients/nobot') } },
        ] : [],
      },
      ...reuse('howto-ozhidanie'),
      ...reuse('howto-plan'),
    ]
    return sets.filter((s) => s.slides.length > 0)
  }
  if (page === 'cash') {
    // Страница «Кассы» есть только у тех, кто видит деньги (nav.ts: без денег у «Кассы» нет подразделов); ассистенту — нет
    // Регистратуре — два подраздела («К оплате», «Касса дня») без страницы раздела: и историй нет
    if (!has(me, 'cash') || subsOf('cash', me).length <= 2) return []
    const all = seesAllMoney(me)
    const sets: StorySet[] = [
      {
        id: 'hub-c-pay',
        title: 'Принять оплату',
        icon: '💳',
        tone: 'var(--ico-cash)',
        slides: [
          { key: 'pay', title: 'Оплата после приёма', text: '«Приём состоялся» → «Принять оплату»: сумма кнопками цен, «Всё сразу» или «Часть, остальное потом», чем заплатил → «Сохранить оплату».',
            image: guideImage('oplata.webp'), imageAlt: 'Форма оплаты приёма', action: { label: 'Открыть расписание', run: go('schedule') } },
          { key: 'discount', title: 'Скидка — в той же форме', text: '«＋ Скидка» — процент или сумма и причина: итог посчитает Tish. Остаток после «Часть» станет долгом пациента.' },
        ],
      },
      {
        id: 'hub-c-qr',
        title: 'QR на оплату',
        icon: '📱',
        tone: 'var(--ico-learn)',
        slides: [
          { key: 'scan', title: 'QR с суммой приёма', text: 'В карточке приёма — «📱 QR на оплату»: пациент сканирует его в приложении любого банка, сумма уже вписана. Пришли деньги — «✅ Оплатил — отметить».' },
          ...(me.admin ? [{ key: 'setup', title: 'Добавить QR банка', text: '«Клиника → О клинике»: ссылка или картинка QR, которую дал ваш банк. Без неё кнопки «QR на оплату» нет.',
            image: guideImage('o-klinike.webp'), imageAlt: '«Клиника → О клинике»', action: { label: 'Открыть «О клинике»', run: go('clinic/about') } }] : []),
        ],
      },
      {
        id: 'hub-c-installments',
        title: 'Рассрочка',
        icon: '🗓',
        tone: 'var(--ico-schedule)',
        slides: [
          { key: 'plan', title: 'Дорогой план — частями', text: 'В плане лечения — «🧾 Смета»: первый взнос и сколько месяцев, даты и суммы посчитаются сами. Пациент видит график в своём плане, оплату по кассе Tish отметит сам.',
            image: guideImage('plan.webp'), imageAlt: 'План лечения пациента', action: { label: 'Открыть пациентов', run: go('patients') } },
          ...(all && has(me, 'cash', 'debtors') ? [{ key: 'due', title: 'Кто просрочил платёж', text: '«Касса → Должники», сверху — «Платежи по рассрочке»: просрочили и у кого платёж в ближайшие 7 дней. «Связаться» — WhatsApp с суммой и датой.',
            action: { label: 'Открыть должников', run: go('cash/debtors') } }] : []),
        ],
      },
      {
        id: 'hub-c-goal',
        title: 'Цель месяца',
        icon: '🎯',
        tone: 'var(--ico-stock)',
        slides: all && has(me, 'cash', 'analytics') ? [
          { key: 'set', title: 'Поставьте цель месяца', text: '«Касса → Аналитика» → «🎯 Поставить цель месяца»: выручка и, по желанию, новые пациенты. Tish подскажет: прошлый месяц + 10 %.',
            image: guideImage('analitika.webp'), imageAlt: '«Касса → Аналитика»', action: { label: 'Открыть аналитику', run: go('cash/analytics') } },
          { key: 'see', title: 'Успеваем или нет', text: 'Полоса — сколько уже получено; ниже — дотягивает ли прогноз и сколько нужно в рабочий день. Та же полоса — в сводке «Касса сегодня».' },
        ] : seesOwnEarnings(me) && has(me, 'cash', 'earnings') ? [
          { key: 'mine', title: 'Своя цель на месяц', text: '«Касса → Мой заработок»: сколько заработали сегодня и за месяц и цель, которую вы ставите себе сами.',
            image: guideImage('zarabotok.webp'), imageAlt: '«Мой заработок»', action: { label: 'Открыть «Мой заработок»', run: go('cash/earnings') } },
        ] : [],
      },
      {
        id: 'hub-c-debtors',
        title: 'Должники',
        icon: '💸',
        tone: 'var(--ico-cash)',
        slides: has(me, 'cash', 'debtors') ? [
          { key: 'list', title: 'Кто должен клинике', text: '«Касса → Должники»: сумма, последний визит и врач. «По сумме» или «По давности» — кого звать первым.',
            image: guideImage('dolzhniki.webp'), imageAlt: 'Список должников', action: { label: 'Открыть должников', run: go('cash/debtors') } },
          { key: 'remind', title: 'Напомнить вежливо', text: '«Напомнить» — сообщение с суммой от бота клиники или в WhatsApp; реквизиты и QR для перевода уйдут следом.',
            action: { label: 'Открыть должников', run: go('cash/debtors') } },
        ] : [],
      },
    ]
    return sets.filter((s) => s.slides.length > 0)
  }
  if (page === 'stock') return reuse('howto-sklad')
  return []
}
