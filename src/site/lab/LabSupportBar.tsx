import { useLab } from './labContext'
import { LabIcon } from './LabIcon'

/** Кабинет открыла команда Tish из «Платформы» (V568 бэкенда): на каждом экране видно, что он чужой, и есть дорога назад. */
export function LabSupportBar({ onLeave }: { onLeave: () => void }) {
  const { tr, busy } = useLab()
  return (
    <div className="lab-asteam">
      <p>{tr('asTeam')}</p>
      <button type="button" className="btn" disabled={busy} onClick={onLeave}><LabIcon name="back" size={18} />{tr('asTeamBack')}</button>
    </div>
  )
}
