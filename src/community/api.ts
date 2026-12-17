import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'

export type Channel = Schemas['CommunityServiceChannelView']
export type Message = Schemas['CommunityServiceMessageView']
export type CommunityMe = Schemas['CommunityServiceMe']

/** Все запросы сообщества — под одним ключом: отправили сообщение — обновились лента, каналы и значок. */
export const COMMUNITY = ['community'] as const

/** Непрочитанное всего — число у раздела в меню. Раз в минуту: коллеги пишут без действий в приложении. */
export function useCommunityUnread(enabled = true) {
  return useQuery({
    queryKey: [...COMMUNITY, 'summary'],
    queryFn: () => unwrap(api.GET('/api/community/summary')),
    enabled,
    refetchInterval: 60_000,
  })
}

export function useCommunityMe() {
  return useQuery({
    queryKey: [...COMMUNITY, 'me'],
    queryFn: () => unwrap(api.GET('/api/community/me')),
    staleTime: 5 * 60_000,
  })
}

/** Каналы с непрочитанным и последним сообщением; пока раздел открыт — раз в 20 с. */
export function useChannels() {
  return useQuery({
    queryKey: [...COMMUNITY, 'channels'],
    queryFn: () => unwrap(api.GET('/api/community/channels')),
    refetchInterval: 20_000,
  })
}

/** Последние 50 сообщений канала. Открытый канал обновляется раз в 5 с (новые — запросом after). */
export function useMessages(channelId: number | null) {
  return useQuery({
    queryKey: [...COMMUNITY, 'messages', channelId],
    queryFn: () => unwrap(api.GET('/api/community/channels/{id}/messages', { params: { path: { id: channelId! }, query: {} } })),
    enabled: channelId != null,
    refetchInterval: 5_000,
  })
}

/** Сообщения постарше — «Показать раньше». */
export function loadEarlier(channelId: number, before: number) {
  return unwrap(api.GET('/api/community/channels/{id}/messages', { params: { path: { id: channelId }, query: { before } } }))
}

function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: COMMUNITY })
}

export function usePost(channelId: number) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { text: string; replyTo?: number }) =>
      unwrap(api.POST('/api/community/channels/{id}/messages', { params: { path: { id: channelId } }, body })),
    onSuccess: refresh,
  })
}

export function useEdit() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) =>
      unwrap(api.PUT('/api/community/messages/{id}', { params: { path: { id } }, body: { text } })),
    onSuccess: refresh,
  })
}

export function useDelete() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: number) => unwrap(api.DELETE('/api/community/messages/{id}', { params: { path: { id } } })),
    onSuccess: refresh,
  })
}

export function useReport() {
  return useMutation({
    mutationFn: (id: number) => unwrap(api.POST('/api/community/messages/{id}/report', { params: { path: { id } } })),
  })
}

export function useBan() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: number) => unwrap(api.POST('/api/community/messages/{id}/ban', { params: { path: { id } }, body: {} })),
    onSuccess: refresh,
  })
}

/** «Прочитано до» — счётчики каналов и раздела гаснут. */
export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ channelId, lastId }: { channelId: number; lastId: number }) =>
      unwrap(api.POST('/api/community/channels/{id}/read', { params: { path: { id: channelId } }, body: { lastId } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...COMMUNITY, 'channels'] })
      void qc.invalidateQueries({ queryKey: [...COMMUNITY, 'summary'] })
    },
  })
}

/**
 * Похоже на данные пациента: номер телефона (9+ цифр подряд, можно с пробелами и дефисами) — перед отправкой
 * переспрашиваем. Не запрет: номер клиники или поставщика в «Работе и объявлениях» — нормально.
 */
export function looksLikePhone(text: string): boolean {
  return /(?:\+?\d[\s-]?){9,}/.test(text)
}

export type Overview = Schemas['CommunityServiceOverview']
export type Poll = Schemas['CommunityServicePollView']

/** Шапка раздела: сколько коллег и клиник, кто писал сегодня, «Тема недели». Раз в минуту — голоса коллег подтягиваются. */
export function useOverview() {
  return useQuery({
    queryKey: [...COMMUNITY, 'overview'],
    queryFn: () => unwrap(api.GET('/api/community/overview')),
    refetchInterval: 60_000,
  })
}

/** Голос в «Теме недели»: ответ сервера — сразу в шапку (видны голоса коллег), без ожидания обновления. */
export function useVote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ pollId, option }: { pollId: number; option: number }) =>
      unwrap(api.PUT('/api/community/polls/{id}/vote', { params: { path: { id: pollId } }, body: { option } })),
    onSuccess: (poll) => qc.setQueryData<Overview>([...COMMUNITY, 'overview'], (o) => (o ? { ...o, poll } : o)),
  })
}

/** Команда Tish: новая «Тема недели» (прежняя закрывается, в канал обсуждения уходит сообщение). */
export function useCreatePoll() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { question: string; options: string[]; channel: string }) => unwrap(api.POST('/api/community/polls', { body })),
    onSuccess: refresh,
  })
}

export function useClosePoll() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: number) => unwrap(api.DELETE('/api/community/polls/{id}', { params: { path: { id } } })),
    onSuccess: refresh,
  })
}
