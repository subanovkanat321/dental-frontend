import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somNumber } from '../lib/time'

type Day = Schemas['DayCardDay']

/** Строка «что требует внимания»: показываем только ненулевые. */
export type Todo = { key: string; icon: string; text: string; link?: string; quick?: string; hot?: boolean }

/** Что требует внимания — по данным карточки и счётчикам приложения (заявки, вопросы — те же ключи, что у значков). */
export function dayTodos(day: Day, requests: number, questions: number): Todo[] {
  const list: Todo[] = []
  if (day.unconfirmedTomorrow > 0) {
    list.push({ key: 'unconfirmed', icon: '❔', text: `Не подтвердили завтра: ${day.unconfirmedTomorrow}`, link: day.unconfirmedLink })
  }
  if (requests > 0) list.push({ key: 'requests', icon: '🆕', text: `${requests} ${plural(requests, 'заявка', 'заявки', 'заявок')} на запись`, link: 'screen=schedule', hot: true })
  if (questions > 0) list.push({ key: 'questions', icon: '💬', text: `${questions} ${plural(questions, 'вопрос', 'вопроса', 'вопросов')} пациентов ждут ответа`, link: 'screen=questions', hot: true })
  if (day.tasks > 0) list.push({ key: 'tasks', icon: '✅', text: `Задачи на сегодня: ${day.tasks}`, link: 'screen=tasks' })
  if (day.alerts != null && day.alerts > 0) {
    list.push({ key: 'alerts', icon: '⚠️', text: `Важно в анкете у ${day.alerts} ${plural(day.alerts, 'пациента', 'пациентов', 'пациентов')} сегодня`, quick: 'ALERTS' })
  }
  if (day.debtors != null && day.debtors > 0) {
    list.push({ key: 'debts', icon: '💳', text: `${plural(day.debtors, 'Должен', 'Должны', 'Должны')} ${day.debtors} ${plural(day.debtors, 'пациент', 'пациента', 'пациентов')} — ${somNumber(day.debtSom ?? 0)} сом`, link: 'screen=debtors' })
  }
  return list
}

