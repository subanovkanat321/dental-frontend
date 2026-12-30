import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'

export type XrayExam = Schemas['XrayLogExam']
export type XrayKind = XrayExam['kind']
export type XrayPreset = Schemas['XrayLogPreset']
export type PatientLog = Schemas['XrayLogPatientLog']
export type JournalRow = Schemas['XrayLogJournalRow']
export type NewExam = Schemas['XrayLogNewExam']

/** Всё про журнал рентгена — под одним ключом: записали снимок — обновились и медкарта, и журнал клиники. */
const XRAY = ['xray'] as const

/** Журнал пациента: записи, сумма за 12 месяцев и что подставить в форму. Кому медкарта закрыта — сервер ответит 403. */
export function usePatientXrays(patientId: number, enabled = true) {
  return useQuery<PatientLog, ApiError>({
    queryKey: [...XRAY, 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/xrays', { params: { path: { patientId } } })),
    enabled,
    staleTime: 30_000,
  })
}

/** Журнал клиники за период: руководителю — все пациенты, врачу и ассистенту — свои (решает сервер). */
export function useXrayJournal(from: string, to: string) {
  return useQuery<JournalRow[], ApiError>({
    queryKey: [...XRAY, 'journal', from, to],
    queryFn: () => unwrap(api.GET('/api/xrays', { params: { query: { from, to } } })),
  })
}

export function useXrayActions(patientId: number) {
  const client = useQueryClient()
  const done = () => { void client.invalidateQueries({ queryKey: XRAY }) }
  // Ответ — свежий журнал пациента: строка «В журнале» под снимком появляется сразу, без второго запроса
  const saved = (log: PatientLog) => { client.setQueryData([...XRAY, 'patient', patientId], log); done() }
  const add = useMutation<PatientLog, ApiError, NewExam>({
    mutationFn: (body) => unwrap(api.POST('/api/patients/{patientId}/xrays', { params: { path: { patientId } }, body })),
    onSuccess: saved,
  })
  const update = useMutation<PatientLog, ApiError, { xrayId: number; body: NewExam }>({
    mutationFn: ({ xrayId, body }) => unwrap(api.PUT('/api/patients/{patientId}/xrays/{xrayId}', { params: { path: { patientId, xrayId } }, body })),
    onSuccess: saved,
  })
  const attach = useMutation<PatientLog, ApiError, { xrayId: number; fileIds: number[] }>({
    mutationFn: ({ xrayId, fileIds }) => unwrap(api.POST('/api/patients/{patientId}/xrays/{xrayId}/files', { params: { path: { patientId, xrayId } }, body: { fileIds } })),
    onSuccess: saved,
  })
  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (xrayId) => unwrap(api.DELETE('/api/patients/{patientId}/xrays/{xrayId}', { params: { path: { patientId, xrayId } } })),
    onSuccess: done,
  })
  return { add, update, attach, remove }
}
