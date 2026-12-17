/**
 * Готовые «Темы недели» (2026-12-17, владелец: «готовые опросы… по кнопке отправил, автоматически не отправляй»): команда
 * Tish выбирает тему в «📋 Готовые темы» и отправляет сама, сразу или после правки. Сами по себе не уходят никуда.
 * Варианты — до 80 знаков, 2–6 штук (сервер: CommunityService.createPoll). id не менять: по нему помечаем «уже задавали».
 */
export interface ReadyPoll {
  id: string
  question: string
  options: string[]
  /** Канал обсуждения (slug); по умолчанию — «Общий» */
  channel?: string
}

export const READY_POLLS: ReadyPoll[] = [
  { id: 'plomby', question: 'Чем пломбируете жевательные зубы?', options: ['Композит', 'Стеклоиономер', 'Вкладки', 'По-разному'] },
  { id: 'pacientov-v-den', question: 'Сколько пациентов в день вы принимаете?', options: ['До 5', '5–10', '10–15', 'Больше 15'] },
  { id: 'napominaniya', question: 'Как напоминаете пациентам о приёме?', options: ['Бот в Telegram', 'WhatsApp', 'Звоним', 'Не напоминаем'] },
  { id: 'koffer', question: 'Работаете с коффердамом?', options: ['Всегда', 'Часто', 'Иногда', 'Почти никогда'] },
  { id: 'obturaciya', question: 'Как чаще пломбируете каналы?', options: ['Латеральная конденсация', 'Горячая гуттаперча', 'Один штифт и биокерамика', 'По-разному'], channel: 'cases' },
  { id: 'anestetik', question: 'Какой анестетик у вас основной?', options: ['Артикаин', 'Лидокаин', 'Мепивакаин', 'По-разному'] },
  { id: 'snimok', question: 'Делаете снимок перед лечением каналов?', options: ['Всегда', 'Чаще да', 'Только если нужно', 'Сразу КТ'], channel: 'cases' },
  { id: 'dlitelnost', question: 'Сколько длится ваш обычный приём?', options: ['30 минут', '45 минут', '1 час', 'Больше часа'] },
  { id: 'profchistka', question: 'Как часто зовёте пациентов на профчистку?', options: ['Раз в 3 месяца', 'Раз в полгода', 'Раз в год', 'Не зовём'] },
  { id: 'meshaet', question: 'Что чаще всего мешает пациенту начать лечение?', options: ['Цена', 'Страх', 'Нет времени', 'Не верит, что нужно'] },
  { id: 'uvelichenie', question: 'Работаете с увеличением?', options: ['Микроскоп', 'Бинокуляры', 'Без увеличения', 'Иногда'] },
  { id: 'kresla', question: 'Сколько кресел в вашей клинике?', options: ['1', '2–3', '4–6', 'Больше 6'] },
  { id: 'uchyoba', question: 'Где учитесь новому?', options: ['Курсы и конференции', 'YouTube и Instagram', 'У коллег', 'Книги и статьи'] },
  { id: 'tish-dalshe', question: 'Что вам больше всего нужно от Tish дальше?', options: ['Больше отчётов', 'Удобнее склад', 'Больше для пациентов', 'Всё устраивает'], channel: 'tish' },
]

const SENT_KEY = 'tish.readyPolls.sent'

/** Какие готовые темы команда уже задавала с этого устройства (только id тем — никаких данных людей). */
export function sentReadyPolls(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function markReadyPollSent(id: string) {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify([...new Set([...sentReadyPolls(), id])]))
  } catch {
    // нет хранилища (приватный режим) — просто без отметки
  }
}
