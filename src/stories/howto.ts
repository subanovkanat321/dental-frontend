import type { Schemas } from '../api/client'
import { subsOf } from '../layout/nav'
import type { Page } from '../lib/route'
import { isAssistant } from '../lib/roles'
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
          image: guideImage('plan-otpravit.webp'), imageAlt: 'Предпросмотр плана для пациента', action: { label: 'Открыть пациентов', run: go('patients') } },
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
