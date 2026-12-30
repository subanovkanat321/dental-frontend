import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { missing, missingMessage, missingText } from './labMissing'
import type { TeethWork } from './labTeethModel'
import { LabCard } from './LabUi'

/** «Чего не хватает» до начала работы: что не названо в заказе и готовый вопрос клинике. Всё есть — карточки нет. */
export function LabMissing({ number, works, dueOn, extra, onAsk }: {
  number: number; works: readonly TeethWork[]; dueOn?: string | null; extra?: string | null
  /** Текст вопроса — в переписку заказа, отправит сам человек */
  onAsk: (text: string) => void
}) {
  const { lang } = useLab()
  const t = missingText(lang)
  const list = missing(works, dueOn, extra)
  if (list.length === 0) return null
  return (
    <LabCard title={t('title')} hint={t('hint')} className="is-missing">
      <ul className="lab-missing">{list.map((m) => <li key={m.gap}><strong>{t(m.gap)}</strong>{works.length > 1 && m.works.length > 0 && <span className="hint">{m.works.join(', ')}</span>}</li>)}</ul>
      <button type="button" className="btn" onClick={() => onAsk(missingMessage(lang, number, list, works.length > 1))}><LabIcon name="chat" size={18} />{t('ask')}</button>
    </LabCard>
  )
}
