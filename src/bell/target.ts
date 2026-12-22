import type { Notice } from './api'

/**
 * Куда ведёт уведомление колокольчика (2026-12-03, владелец: «сделай уведомления кликабельными»). Обычно — его ссылка
 * (тот же адрес, что у кнопки бота и push: lib/deepLink — приём, карточка пациента, вопрос, задача, склад…). Ссылки нет
 * (старые уведомления, сводки, сообщения команды Tish) — раздел по виду уведомления; не знаем — главный экран. Права
 * проверяет открывшийся экран и сервер: чужого пациента там не покажут.
 */
export function noticeTarget(n: Pick<Notice, 'link' | 'kind' | 'title'> & { body?: string }): string {
  if (n.link) return n.link
  // Утренняя сводка «Карты за вчера…» — «Касса → Аналитика → Проверка карт»
  if (n.title === 'Утро в клинике' && n.body?.includes('Проверка карт')) return 'screen=stats'
  const byTitle = TITLE_TARGET[n.title ?? '']
  if (byTitle) return byTitle
  if (n.title === 'Дни рождения') return 'screen=birthdays'
  if (n.title === 'ИИ-помощник') return 'screen=ai'
  if (n.title === 'Приглашения Tish') return 'screen=invite'
  return KIND_TARGET[n.kind ?? ''] ?? ''
}

/** По заголовку: уведомления, которые приходили без ссылки (до 2026-12), и сводки. */
const TITLE_TARGET: Record<string, string> = {
  'Пациент с сайта подключает Telegram': 'screen=nobot',
  'На смене сегодня': 'screen=shifts',
  'Договор с платформой': 'screen=agreement',
  'WhatsApp': 'screen=whatsapp',
  'Перезвонить': 'screen=leads',
  'Отчёт за месяц': 'screen=month-report',
  'Новый вопрос от пациента': 'screen=questions',
  'Отзыв словами': 'screen=ratings',
}

/** Вид уведомления (Bell.Kind бэкенда) → раздел. Сводки, записи и остальное — главный экран (расписание). */
const KIND_TARGET: Record<string, string> = {
  REVIEW: 'screen=ratings', TASK: 'screen=tasks', LAB: 'screen=lab', STOCK: 'screen=stock', MONEY: 'screen=cash', MESSAGE: 'screen=questions',
}
