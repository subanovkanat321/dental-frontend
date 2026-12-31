import type { Schemas } from '../api/client'
import type { TalkAnswer } from '../voice/useTalk'

export type Answered = Schemas['AssistChatAnswered']
export type ChatButton = Schemas['AssistChatChatButton']

/**
 * Ответ помощника → что сказать и что можно ответить голосом: «да» / «нет» карточки и варианты внутри неё (роль кнопки).
 * Одно и то же для чата Tish AI (HelpChat) и для «Альтрона» в карточке приёма (schedule/talk).
 *
 * @param press нажать кнопку этого ответа; null — нажимать уже нечего (реплики в переписке нет)
 */
export function talkAnswer(a: Answered, press: ((button: ChatButton) => Promise<TalkAnswer>) | null): TalkAnswer {
  const all = (a.rows ?? []).flat()
  const buttons = press ? all.filter((b) => b.data) : []
  const by = (b: ChatButton) => () => press!(b)
  const yes = buttons.find((b) => b.role === 'yes')
  const no = buttons.find((b) => b.role === 'no')
  return {
    text: a.text ?? '',
    yes: yes && by(yes),
    no: no && by(no),
    choices: buttons.filter((b) => b.role === 'choice').map((b) => ({ label: b.text, pick: by(b) })),
    // Переходы («Открыть приём») голосом не нажать — их нажимают пальцем
    links: all.filter((b) => !b.data && (b.link || b.url)).map((b) => ({ label: b.text, link: b.link, url: b.url })),
    template: a.template,
  }
}
