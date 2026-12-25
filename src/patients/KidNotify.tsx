import type { Schemas } from '../api/client'
import { childText } from '../lib/age'
import { useFamilyGuardian } from './useFamilyGuardian'
import { usePhoneHidden } from './usePhoneHidden'

type Patient = Schemas['PatientView']

/**
 * Ребёнок без номера, Telegram и представителя: напоминание о приёме никто не получит. Говорим об этом в шапке карточки и
 * предлагаем маму или папу из «Семьи».
 */
export function KidNotify({ patient }: { patient: Patient }) {
  const hidden = usePhoneHidden()
  const needed = !hidden && childText(patient.birthDate) != null && !patient.phone && !patient.telegram && !patient.guardian && !patient.erased
  const { relatives, take } = useFamilyGuardian(patient.id, needed)
  if (!needed || !relatives) return null
  return (
    <div className="kid-notify" role="group" aria-label="Кому отправлять напоминания">
      <span className="tone-wait">🔔 Напоминания некому отправить: у ребёнка нет номера.</span>
      {relatives.length > 0
        ? <span className="family-members"><span className="hint">Отправлять:</span>
            {relatives.map((r) => <button key={r.id} type="button" className="chip" disabled={take.isPending} onClick={() => take.mutate(r.id)}>{r.fullName}</button>)}</span>
        : <span className="hint">Укажите маму или папу: карточка пациента → «Прочее» → «Представитель».</span>}
      {take.error && <span className="error" role="alert">{take.error.message}</span>}
    </div>
  )
}
