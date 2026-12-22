import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'

import { createQueryClient } from '../api/queryClient'
import { server } from '../test/server'
import { FULL_REFRESH_MS, useMessages, type Message } from './api'

/** Обновление открытого канала (2026-12-18): новые — по `after`, раз в 30 с — последние 50 целиком (правки и удаления). */

const msg = (id: number, text: string, extra: Partial<Message> = {}): Message => ({
  id, channelId: 7, authorName: 'Тест Нурлан', authorRole: 'врач', authorClinic: 'Клиника «Тест»', platform: false, mine: false,
  text, deleted: false, createdAt: '2026-12-18T05:00:00Z', reports: 0, reactions: [], ...extra,
})

afterEach(() => vi.restoreAllMocks())

test('новые — запросом after (id последнего), правки и удаления — полным запросом раз в 30 с; пришедшее раньше 50 последних не теряется', async () => {
  // Сервер как настоящий: after — только новее id, без after — последние 2 (вместо 50, чтобы проверить склейку)
  let all = [msg(1, 'Привет'), msg(2, 'Кто на конференции?')]
  const calls: string[] = []
  server.use(http.get('*/api/community/channels/:id/messages', ({ request }) => {
    const after = new URL(request.url).searchParams.get('after')
    calls.push(after ? `after=${after}` : 'full')
    return HttpResponse.json(after ? all.filter((m) => m.id > Number(after)) : all.slice(-2))
  }))
  let now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const client = createQueryClient({ queries: { retry: false } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => useMessages(7), { wrapper })
  await waitFor(() => expect(result.current.data?.map((m) => m.id)).toEqual([1, 2]))

  // Через 5 с: два новых — только они, запросом after=2
  all = [...all, msg(3, 'Я буду'), msg(4, 'И я')]
  now += 5_000
  await result.current.refetch()
  await waitFor(() => expect(result.current.data?.map((m) => m.id)).toEqual([1, 2, 3, 4]))
  // Ничего нового — тот же список
  now += 5_000
  await result.current.refetch()
  expect(calls).toEqual(['full', 'after=2', 'after=4'])

  // Сообщение 4 исправили, 3 удалили: по after их не видно…
  all = [all[0]!, all[1]!, msg(3, '', { deleted: true, text: undefined }), msg(4, 'И я, с коллегой', { editedAt: '2026-12-18T05:01:00Z' })]
  now += 5_000
  await result.current.refetch()
  expect(result.current.data?.find((m) => m.id === 4)?.text).toBe('И я')
  // …а через 30 с после полного — целиком: правка и удаление видны, 1 и 2 (старше последних двух) на месте
  now += FULL_REFRESH_MS
  await result.current.refetch()
  expect(calls.at(-1)).toBe('full')
  await waitFor(() => expect(result.current.data?.find((m) => m.id === 4)?.text).toBe('И я, с коллегой'))
  expect(result.current.data?.map((m) => m.id)).toEqual([1, 2, 3, 4])
  expect(result.current.data?.find((m) => m.id === 3)?.deleted).toBe(true)
})
