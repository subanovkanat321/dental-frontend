import type { Schemas } from '../api/client'

export type HandoffReason = NonNullable<Schemas['PatientQuestionsQuestionView']['aiReason']>

/**
 * Почему ИИ-администратор (бот) передал вопрос сотрудникам (бэкенд V459, `HandoffReason`): «Передано сотрудникам: …» в
 * «Вопросах», «передал бы: …» в «Проверить бота». Тексты — как у сервера в настройках и отчёте.
 */
export const HANDOFF_REASON_TEXT: Record<HandoffReason, string> = {
  HUMAN: 'попросил человека',
  SYMPTOMS: 'острая боль, отёк или травма',
  MEDICAL: 'медицинский вопрос',
  COMPLAINT: 'жалоба или недовольство',
  PAYMENT: 'оплата, долг, возврат или документы',
  DISCOUNT: 'просит скидку или торгуется',
  CHILD: 'ребёнок младше выбранного возраста',
  COMPLEX_PRICE: 'цена имплантации, брекетов или протезов',
  DOCTOR: 'просит позвать врача',
  NO_DATA: 'нет ответа в данных клиники',
  LIMIT: 'лимит ответов ИИ на сегодня',
  OTHER: 'другое',
}
