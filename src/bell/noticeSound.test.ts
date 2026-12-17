import { renderHook } from '@testing-library/react'

import { useNoticeSound } from './useNoticeSound'

const played = vi.hoisted(() => ({ n: 0 }))
vi.mock('../welcome/buzz', () => ({ playNotice: () => { played.n++ }, unlockSound: () => () => undefined }))

test('«вжж» — только когда непрочитанных стало больше; первая загрузка и «прочитали» — тишина', () => {
  played.n = 0
  const { rerender } = renderHook(({ unread }: { unread: number | undefined }) => useNoticeSound(unread), { initialProps: { unread: undefined as number | undefined } })
  rerender({ unread: 3 })
  expect(played.n).toBe(0)
  rerender({ unread: 4 })
  expect(played.n).toBe(1)
  rerender({ unread: 1 })
  rerender({ unread: 1 })
  expect(played.n).toBe(1)
  rerender({ unread: 2 })
  expect(played.n).toBe(2)
})
