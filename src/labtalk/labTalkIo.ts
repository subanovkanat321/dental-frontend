import type { Schemas } from '../api/client'
import { getJson, sendSite, type SiteProblem } from '../site/web'

export type Talk = Schemas['LabTalkViewsTalk']
export type TalkMessage = Talk['messages'][number]
export type TalkFile = NonNullable<TalkMessage['file']>

/** Ответ на отправку: новая лента или почему не вышло (error пуст — нет связи). */
export type Said = { talk: Talk | null; error?: string; offline?: boolean }

/** Откуда лента: сайт (кабинет лаборатории, страницы по ссылке) или CRM клиники — у них разный вход, а переписка одна. */
export type TalkIo = {
  load: () => Promise<Talk | null>
  say: (text: string, file: { body: Blob; name: string } | null) => Promise<Said>
  remove: (id: number) => Promise<Said>
  /** CRM: файл грузим с заголовком входа; нет — браузер откроет адрес сам */
  blob?: (url: string) => Promise<Blob>
}

/** Сообщение уходит формой: текст и, если есть, файл. */
export function talkForm(text: string, file: { body: Blob; name: string } | null): FormData {
  const data = new FormData()
  data.append('text', text)
  if (file) data.append('file', file.body, file.name)
  return data
}

const said = ({ status, data, problem }: { status: number; data: Talk | null; problem: SiteProblem | null }): Said =>
  ({ talk: data, offline: status === 0, error: data ? undefined : problem?.errors?.[0]?.message ?? problem?.detail })

export const siteTalk = (path: string): TalkIo => ({
  load: async () => (await getJson<Talk>(path)).data,
  say: async (text, file) => said(await sendSite<Talk>('POST', path, talkForm(text, file))),
  remove: async (id) => said(await sendSite<Talk>('DELETE', `${path}/${id}`)),
})
