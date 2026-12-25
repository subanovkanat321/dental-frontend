import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

type Patient = Schemas['PatientView']

/** Взрослые из «Семьи», которым можно писать за пациента, и «отправлять ему» одним нажатием. */
export function useFamilyGuardian(patientId: number, enabled = true, onDone?: () => void) {
  const client = useQueryClient()
  const relatives = useQuery({
    queryKey: ['family', patientId, 'guardians'],
    queryFn: () => unwrap(api.GET('/api/patients/{id}/guardian/relatives', { params: { path: { id: patientId } } })),
    enabled,
  })
  const take = useMutation<Patient, ApiError, number>({
    mutationFn: (relativeId) => unwrap(api.PUT('/api/patients/{id}/guardian/relative', { params: { path: { id: patientId } }, body: { relativeId } })),
    onSuccess: () => {
      for (const key of ['patient-card', 'appointments', 'patients']) void client.invalidateQueries({ queryKey: [key] })
      onDone?.()
    },
  })
  return { relatives: relatives.data, take }
}
