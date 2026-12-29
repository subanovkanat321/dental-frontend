import { useEffect } from 'react'

import { appText } from './labAppTexts'
import { blankText } from './labBlankTexts'
import { useLab } from './labContext'
import type { LabRoute } from './labRoute'
import type { LabTask } from './LabTaskText'
import { teamText } from './labTeamTexts'
import { LabEmpty, LabPage } from './LabUi'

/** Чем занят сейчас — первым, потом что можно начать, свободное, что ждёт соседа, и уже сданное. */
const rank = (t: LabTask) => t.status === 'DONE' ? 4 : t.waiting ? 3 : t.techId == null ? 2 : t.status === 'NEW' ? 1 : 0

/** Техник навёл камеру на бланк: в заказе ему нужно своё задание, а сам заказ (с ценами и клиникой) — руководителю. */
export function LabScanned({ route }: { route: LabRoute }) {
  const { lang, data, go } = useLab()
  const t = blankText(lang)
  const all = [...data.mine?.tasks ?? [], ...data.mine?.free ?? []]
  const mine = all.filter((x) => route.kind === 'own' ? x.orderId === route.id : x.labId === route.id && x.number === route.number)
  const id = mine.sort((a, b) => rank(a) - rank(b))[0]?.id
  useEffect(() => { if (id != null) go(`#/mine/${id}`, true) }, [id, go])
  if (id != null) return null
  return (
    <LabPage title={appText(lang)('mine')} back={{ href: '#/mine', label: teamText(lang)('backMine') }}>
      <LabEmpty icon="mine" title={route.number != null ? t('notYours', { n: route.number }) : t('notYoursAny')} hint={t('notYoursHint')} />
    </LabPage>
  )
}
