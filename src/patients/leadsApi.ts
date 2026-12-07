import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { addDays, dateOf, shortDate, timeOf, todayIn } from '../lib/time'

export type Lead = Schemas['LeadView']
export type NewLead = Schemas['NewLead']
export type LeadStatus = Lead['status']
export type LeadChannel = Lead['channel']

/** Все запросы обращений — под одним ключом: изменили — обновились строка «📞 Перезвонить», список и отчёт. */
export const LEADS = ['leads'] as const

/** «Откуда» — по порядку (звонок — по умолчанию: чаще всего). */
export const CHANNELS: [LeadChannel, string][] = [
  ['CALL', 'Звонок'], ['WHATSAPP', 'WhatsApp'], ['INSTAGRAM', 'Instagram'], ['TELEGRAM', 'Telegram'], ['SITE', 'Сайт'],
  ['WALK_IN', 'Пришёл сам'], ['RECOMMENDATION', 'По рекомендации'], ['OTHER', 'Другое'],
]

export const CHANNEL_TITLE = Object.fromEntries(CHANNELS) as Record<LeadChannel, string>

export const STATUS_TITLE: Record<LeadStatus, string> = {
  NEW: 'Новое', NO_ANSWER: 'Не дозвонились', THINKING: 'Думает', BOOKED: 'Записан', REFUSED: 'Отказался',
}

export function useLeads(enabled = true) {
  return useQuery({ queryKey: [...LEADS, 'list'], queryFn: () => unwrap(api.GET('/api/leads')), enabled })
}

/**
 * Красное число у «Расписания» (2026-12-03): кому перезвонить сегодня — новые обращения без «перезвонить» и «перезвонить»
 * сегодня или раньше (те же, что в строке «📞 Перезвонить» внизу сегодняшнего дня; врачу — где он ответственный,
 * ассистенту — 0). Раз в минуту — время идёт само; изменили обращение — ключ LEADS обновит и его.
 */
export function useLeadAttention(enabled: boolean) {
  return useQuery({
    queryKey: [...LEADS, 'summary'],
    queryFn: () => unwrap(api.GET('/api/leads/summary')),
    enabled,
    refetchInterval: 60_000,
  })
}

export function useSaveLead() {
  const client = useQueryClient()
  return useMutation<Lead, ApiError, { id?: number; body: NewLead }>({
    mutationFn: ({ id, body }) => unwrap(id == null
      ? api.POST('/api/leads', { body })
      : api.PUT('/api/leads/{id}', { params: { path: { id } }, body })),
    onSettled: () => client.invalidateQueries({ queryKey: LEADS }),
  })
}

/** «Что хочет» у обращений, которые заводит Tish (LeadService бэкенда): по нему строка знает, какой текст предложить в «Написать». */
export const WHATSAPP_MISSED = 'Пропущенный звонок в WhatsApp'
export const WHATSAPP_HANDOFF = 'Написал(а) в WhatsApp, просит администратора'

/**
 * «📞 Пропущенный в WhatsApp»: номер → обращение «Перезвонить: сейчас» (карточку по номеру ищет сервер). Сегодня по номеру
 * уже есть открытое — сервер вернёт его же, дубля нет.
 */
export function useMissedWhatsApp() {
  const client = useQueryClient()
  return useMutation<Lead, ApiError, string>({
    mutationFn: (phone) => unwrap(api.POST('/api/leads/missed-whatsapp', { body: { phone } })),
    onSettled: () => client.invalidateQueries({ queryKey: LEADS }),
  })
}

export function useLeadStatus() {
  const client = useQueryClient()
  return useMutation<Lead, ApiError, { id: number; status: LeadStatus; callbackAt?: string; reason?: string }>({
    mutationFn: ({ id, ...body }) => unwrap(api.POST('/api/leads/{id}/status', { params: { path: { id } }, body })),
    onSettled: () => client.invalidateQueries({ queryKey: LEADS }),
  })
}

/** «Перезвонить» коротко: сегодня — «в 18:00», вчера и завтра — словом, иначе «21 нояб, 10:00». */
export function callbackText(at: string, now = new Date()): string {
  const today = todayIn(now)
  const day = dateOf(at)
  if (day === today) return `в ${timeOf(at)}`
  if (day === addDays(today, -1)) return `вчера, ${timeOf(at)}`
  if (day === addDays(today, 1)) return `завтра, ${timeOf(at)}`
  return shortDate(at, true)
}
