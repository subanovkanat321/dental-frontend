import type { Schemas } from '../api/client'
import { CloseButton } from '../layout/SheetHead'
import { Loading } from '../layout/Loading'
import { contactPhone } from '../lib/guardian'
import { useClose } from '../lib/useClose'
import { usePatientCard } from '../schedule/patientCard'
import type { ImplantPick } from './ImplantRegister'
import { PatientImplants } from './PatientImplants'

type Patient = Schemas['PatientView']

/** Справа от реестра: все импланты пациента с их этапами, «Записать на приём» и переход в его карточку. */
export function ImplantPanel({ pick, onClose, onOpenPatient, onBook }: {
  pick: ImplantPick
  onClose: () => void
  onOpenPatient: (patientId: number) => void
  onBook: (patient: Patient) => void
}) {
  const close = useClose(onClose)
  const card = usePatientCard(pick.patientId)
  const patient = card.data?.patient
  return (
    <aside className="panel implant-panel" aria-label={patient ? `Импланты: ${patient.fullName}` : 'Импланты пациента'}>
      <div className="panel-head">
        <h2>{patient?.fullName ?? 'Импланты'}</h2>
        <CloseButton onClick={close} />
      </div>
      {card.isPending && <Loading />}
      {card.error && <p className="error" role="alert">{card.error.message}</p>}
      {patient && (
        <>
          <div className="implant-panel-act">
            <button type="button" className="btn primary" onClick={() => onBook(patient)}>＋ Записать</button>
            <button type="button" className="btn" onClick={() => onOpenPatient(pick.patientId)}>Карточка пациента</button>
          </div>
          <PatientImplants patient={{ id: pick.patientId, fullName: patient.fullName, birthDate: patient.birthDate, phone: contactPhone(patient) }} focus={pick.id} />
        </>
      )}
    </aside>
  )
}
