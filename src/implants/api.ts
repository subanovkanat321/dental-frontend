import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, upload, type ApiError, type Schemas } from '../api/client'
import { aiFilesForm } from '../lib/aiFiles'

export type Implant = Schemas['ImplantView']
export type ImplantStage = Implant['stage']
export type ImplantLoss = NonNullable<Implant['removedReason']>
export type PatientImplantsData = Schemas['ImplantsOfPatient']
export type KnownSystem = Schemas['ImplantsKnownSystem']
export type KnownSize = Schemas['ImplantsSize']
export type NewImplants = Schemas['ImplantsNewImplants']
export type ImplantChange = Schemas['ImplantsChange']
export type StageChange = Schemas['ImplantsStageChange']
export type Label = Schemas['ImplantLabelsLabel']
export type Registry = Schemas['ImplantsRegistry']
export type RegistryRow = Schemas['ImplantsRegistryRow']

/** Всё про импланты — под одним ключом: записали — обновились и медкарта, и реестр клиники. */
const IMPLANTS = ['implants'] as const

/** Импланты пациента и всё для формы. Кому медкарта закрыта — сервер ответит 403. */
export function usePatientImplants(patientId: number, enabled = true) {
  return useQuery<PatientImplantsData, ApiError>({
    queryKey: [...IMPLANTS, 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/implants', { params: { path: { patientId } } })),
    enabled,
    staleTime: 30_000,
  })
}

/** Реестр клиники целиком: руководителю — все пациенты, врачу и ассистенту — свои. Ищем и отбираем на экране. */
export function useImplantRegistry() {
  return useQuery<Registry, ApiError>({
    queryKey: [...IMPLANTS, 'registry'],
    queryFn: () => unwrap(api.GET('/api/implants')),
  })
}

export function useImplantActions(patientId: number) {
  const client = useQueryClient()
  // Ответ любого изменения — импланты пациента целиком: сразу в кэш; карта зубов меняется вместе с записью
  const done = (fresh: PatientImplantsData) => {
    client.setQueryData([...IMPLANTS, 'patient', patientId], fresh)
    void client.invalidateQueries({ queryKey: [...IMPLANTS, 'registry'] })
    void client.invalidateQueries({ queryKey: ['teeth', patientId] })
  }
  const path = (implantId: number) => ({ path: { patientId, implantId } })
  const add = useMutation<PatientImplantsData, ApiError, NewImplants>({
    mutationFn: (body) => unwrap(api.POST('/api/patients/{patientId}/implants', { params: { path: { patientId } }, body })),
    onSuccess: done,
  })
  const change = useMutation<PatientImplantsData, ApiError, { id: number; body: ImplantChange }>({
    mutationFn: ({ id, body }) => unwrap(api.PUT('/api/patients/{patientId}/implants/{implantId}', { params: path(id), body })),
    onSuccess: done,
  })
  const remove = useMutation<PatientImplantsData, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/patients/{patientId}/implants/{implantId}', { params: path(id) })),
    onSuccess: done,
  })
  const mark = useMutation<PatientImplantsData, ApiError, { id: number; stage: ImplantStage; body: StageChange }>({
    mutationFn: ({ id, stage, body }) => unwrap(api.PUT('/api/patients/{patientId}/implants/{implantId}/stages/{stage}', {
      params: { path: { patientId, implantId: id, stage } }, body,
    })),
    onSuccess: done,
  })
  const undo = useMutation<PatientImplantsData, ApiError, { id: number; stage: ImplantStage }>({
    mutationFn: ({ id, stage }) => unwrap(api.DELETE('/api/patients/{patientId}/implants/{implantId}/stages/{stage}', {
      params: { path: { patientId, implantId: id, stage } },
    })),
    onSuccess: done,
  })
  return { add, change, remove, mark, undo }
}

/** Фото наклейки с коробки → что на ней напечатано. Ничего не сохраняет: заполняет форму. */
export function useReadLabels() {
  return useMutation<Label[], ApiError, File[]>({
    mutationFn: async (files) => upload<Label[]>('/api/implants/label', await aiFilesForm(files, 'label.jpg')),
  })
}
