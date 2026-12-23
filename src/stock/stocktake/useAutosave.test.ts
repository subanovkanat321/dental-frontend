import { act, renderHook } from '@testing-library/react'

import { useAutosave } from './useAutosave'

test('нет связи — правка ждёт; связь вернулась — уходит сама', async () => {
  let offline = true
  const sent: [number, string][][] = []
  const { result } = renderHook(() => useAutosave<string>((items) => {
    if (offline) return Promise.reject(new Error('нет связи'))
    sent.push([...items])
    return Promise.resolve()
  }))
  act(() => result.current.put(71, '7'))
  await act(async () => { expect(await result.current.flush()).toBe(false) })
  expect(result.current.state).toBe('error')

  offline = false
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(sent).toEqual([[[71, '7']]])
  expect(result.current.state).toBe('saved')
})
