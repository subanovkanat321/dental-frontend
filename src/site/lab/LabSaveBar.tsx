import { useLab } from './labContext'
import { pageText } from './labPageTexts'

/** «Правки не сохранены» — прилипает к низу, пока длинную форму листают: искать «Сохранить» не надо. */
export function LabSaveBar({ busy, onUndo }: { busy: boolean; onUndo?: () => void }) {
  const t = pageText(useLab().lang)
  return (
    <div className="lab-savebar">
      <strong>{t('unsaved')}</strong>
      {onUndo && <button type="button" className="btn" disabled={busy} onClick={onUndo}>{t('undo')}</button>}
      <button type="submit" className="btn primary" disabled={busy}>{t('save')}</button>
    </div>
  )
}
