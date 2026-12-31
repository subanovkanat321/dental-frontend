import { addDays } from '../../lib/time'
import { linkDayText, type LinkLang } from '../linkPage'
import { askText } from './labAskTexts'
import { endDate } from './labAskWords'

/** Дни сдачи: с какого по какой, как их назвать в ответе и какими словами спросить снова («а у Арчи?»). */
export type Span = { from: string; to: string; name: string; topic: string }

const MONTH_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const inWords = (day: string) => `${Number(day.slice(8))} ${MONTH_OF[Number(day.slice(5, 7)) - 1]}`

/** «До пятницы», «по 15 число», «жумага чейин» — но не «что по заказам на завтра». */
const UP_TO = / (?:до|по) (?:\d|завтра|послезавтра|понедельник|вторник|сред|четверг|пятниц|суббот|воскресен)| чейин /

/**
 * Что имеют в виду, спрашивая «что сдать»: «в пятницу», «до 15 числа», «до конца месяца», «на неделе», «на следующей неделе».
 * day — день из askedDay. О времени не сказали — undefined.
 */
export function dueSpan(text: string, day: string | undefined, lang: LinkLang, today: string): Span | undefined {
  const t = askText(lang)
  const till = day ? day > today && UP_TO.test(text) ? day : undefined : endDate(text, today).day
  if (till) return { from: today, to: till, name: t('till', { day: linkDayText(lang, till) }), topic: `что сдать до ${inWords(till)}` }
  if (day) return day === today ? { from: day, to: day, name: t('today'), topic: 'что сдать сегодня' } : day === addDays(today, 1) ? { from: day, to: day, name: t('tomorrow'), topic: 'что сдать завтра' } : { from: day, to: day, name: linkDayText(lang, day), topic: `что сдать ${inWords(day)}` }
  if (!/ недел[а-я]* | бул жума| жумада | жумага /.test(text)) return undefined
  // «На следующей неделе» — с понедельника по воскресенье, «на неделе» — семь дней вперёд
  const monday = addDays(today, 7 - (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)
  return / следующ[а-я]* недел| кийинки жума/.test(text) ? { from: monday, to: addDays(monday, 6), name: t('nextWeek'), topic: 'что сдать на следующей неделе' } : { from: today, to: addDays(today, 6), name: t('week'), topic: 'что сдать на неделе' }
}
