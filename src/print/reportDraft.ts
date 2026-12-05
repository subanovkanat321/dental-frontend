import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { isAssistant, seesAllMoney } from '../lib/roles'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Draft = Schemas['VisitReportsDraft']
type Via = NonNullable<Schemas['VisitReportControllerSend']['via']>

export const VIA_TEXT: Record<Via, string> = { TELEGRAM: 'в Telegram', WHATSAPP: 'в WhatsApp', PRINT: 'на печать' }

export function errorText(e: ApiError | null): string | null {
  return e ? Object.values(e.fieldErrors)[0] ?? e.message : null
}

type Mode = 'SELF' | 'AI' | 'TEMPLATE'

/**
 * Последний черновик ИИ по приёму и один прежний (после «С ИИ ✨ заново») — только в памяти страницы, в кэше
 * react-query: в тексте имя пациента, поэтому не localStorage. Закрыли черновик или панель и открыли снова —
 * удачный вариант не потерян; перезагрузка страницы или отправка — забыт.
 */
type AiDrafts = { current: Draft; previous: Draft | null }

export const aiDraftsKey = (id: number) => ['visit-report-ai-draft', id] as const

/** «Указать мой номер» в подписи — выбор врача на этом устройстве: только флаг, сам номер не храним. */
const PHONE_FLAG = 'visit-report-doctor-phone'

function phoneFlag(): boolean {
  try {
    return localStorage.getItem(PHONE_FLAG) !== '0'
  }
  catch {
    return true
  }
}

function savePhoneFlag(on: boolean) {
  try {
    localStorage.setItem(PHONE_FLAG, on ? '1' : '0')
  }
  catch {
    // приватный режим — просто не запомним
  }
}

/**
 * Можно ли этому сотруднику «Сообщение от врача» по приёму: врач приёма и админ (сервер). Регистратуре на чужом приёме и
 * ассистенту — нет, и не спрашиваем (сервер ответил бы 403 — ошибка в консоли). Последнее отправленное — для строки
 * «✓ отправлено 3 дек в Telegram».
 */
export function useReportAccess(a: Appointment, me: Me) {
  const memoOnly = isAssistant(me) || (Boolean(me.reception) && !seesAllMoney(me) && a.doctorId !== me.doctorId)
  const last = useQuery<Schemas['VisitReportsSent'] | null, ApiError>({
    queryKey: ['visit-report', a.id],
    queryFn: async () => (await unwrap(api.GET('/api/appointments/{id}/visit-report', { params: { path: { id: a.id } } }))) ?? null,
    retry: false,
    enabled: !memoOnly,
  })
  const allowed = !memoOnly && last.isSuccess
  return { allowed, last: last.data ?? null }
}

/**
 * Черновик «Сообщения от врача» для блока «Отправить пациенту»: «Написать самому» (без ИИ), «С ИИ ✨» или «По шаблону»
 * (ИИ у клиники выключен), прежний вариант ИИ. Уход дома в сообщение не кладём — памятка уходит своим пунктом.
 */
export function useReportDraft(a: Appointment) {
  const client = useQueryClient()
  const id = a.id
  const ai = useQuery({ queryKey: ['visit-report-ai'], queryFn: () => unwrap(api.GET('/api/clinic/visit-report-ai')), retry: false })
  const aiOn = Boolean(ai.data?.on)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [mode, setMode] = useState<Mode>('TEMPLATE')
  const [text, setText] = useState('')
  const [withPhone, setWithPhoneState] = useState(phoneFlag)
  // Наблюдатель держит черновики ИИ в кэше, пока панель открыта, и ещё 30 минут после; сам ничего не запрашивает
  const saved = useQuery<AiDrafts | null>({
    queryKey: aiDraftsKey(id),
    queryFn: () => client.getQueryData<AiDrafts>(aiDraftsKey(id)) ?? null,
    enabled: false,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  }).data ?? null
  const open = (d: Draft, m: Mode) => {
    setMode(m)
    setDraft(d)
    setText(d.text ?? '')
  }
  const make = useMutation<Draft, ApiError, Mode>({
    mutationFn: (m) => unwrap(api.POST('/api/appointments/{id}/visit-report/draft', { params: { path: { id }, query: { mode: m } } })),
    onSuccess: (d, m) => {
      // Новый вариант ИИ — последний, прежний остаётся на одну ступень назад; шаблон (ИИ не ответил) их не трогает
      if (d.ai) {
        const before = client.getQueryData<AiDrafts>(aiDraftsKey(id))?.current ?? null
        client.setQueryData<AiDrafts>(aiDraftsKey(id), { current: d, previous: before })
      }
      open(d, m)
    },
  })
  const restore = () => {
    if (!saved?.previous) return
    client.setQueryData<AiDrafts>(aiDraftsKey(id), { current: saved.previous, previous: null })
    open(saved.previous, 'AI')
  }
  const clear = (sent: boolean) => {
    setDraft(null)
    // Отправили — черновики ИИ больше не нужны (и имя пациента не держим в памяти)
    if (sent) client.removeQueries({ queryKey: aiDraftsKey(id) })
  }
  const setWithPhone = (on: boolean) => {
    setWithPhoneState(on)
    savePhoneFlag(on)
  }
  return { draft, mode, text, setText, withPhone: Boolean(draft?.doctorPhone) && withPhone, setWithPhone, aiOn, make, open, restore, saved, clear }
}

export type ReportDraft = ReturnType<typeof useReportDraft>

