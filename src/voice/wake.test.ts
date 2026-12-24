import { describe, expect, it } from 'vitest'

import { isWake, setWakeEnabled, wakeEnabled } from './wake'

describe('вызов «Альтрона» голосом', () => {
  it('будит только имя первым словом', () => {
    expect(isWake('аль трон')).toBe(true)
    expect(isWake('альт рон кто следующий')).toBe(true)
    expect(isWake('а трон')).toBe(false)
    expect(isWake('он говорил про аль трон')).toBe(false)
    expect(isWake('алый трон')).toBe(false)
    expect(isWake('трон')).toBe(false)
    expect(isWake('[unk]')).toBe(false)
  })

  it('по умолчанию выключен, включает сам человек', () => {
    setWakeEnabled(false)
    expect(wakeEnabled()).toBe(false)
    setWakeEnabled(true)
    expect(wakeEnabled()).toBe(true)
    setWakeEnabled(false)
  })
})
