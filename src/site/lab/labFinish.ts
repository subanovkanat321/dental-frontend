import { ask } from '../../lib/confirm'
import type { LinkLang } from '../linkPage'
import { sendSite } from '../web'
import { stageText } from './labStageTexts'

/** Заказ закрыли, а этапы отмечены не все: спросить и отметить их готовыми — иначе техникам не начислится. path — заказ на сервере. */
export async function finishStages(lang: LinkLang, path: string): Promise<void> {
  const st = stageText(lang)
  if (await ask(st('finishAsk'), { ok: st('finishOk'), cancel: st('finishNo'), danger: false })) await sendSite('POST', `${path}/tasks/finish`)
}
