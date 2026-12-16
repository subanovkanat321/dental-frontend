import { afterEach, describe, expect, it } from 'vitest'

import { applyUi, isUiV2, isUiV3, setUiV3, UI_KEY, uiVersion } from './uiVersion'

describe('UI v3 по умолчанию, ?ui=v2 — классический вид, ?ui=v1 — старый', () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('ui-v2', 'ui-v3')
  })

  it('по умолчанию — новый дизайн (v3 поверх v2), ничего не запоминая', () => {
    expect(uiVersion('')).toBe('v3')
    applyUi('')
    expect(isUiV2()).toBe(true)
    expect(isUiV3()).toBe(true)
    expect(localStorage.getItem(UI_KEY)).toBeNull()
  })

  it('?ui=v1 — старый вид, запоминается; ?ui=v3 — забывает выбор', () => {
    applyUi('?ui=v1')
    expect(isUiV2()).toBe(false)
    expect(isUiV3()).toBe(false)
    expect(uiVersion('')).toBe('v1')
    applyUi('?ui=v3')
    expect(isUiV3()).toBe(true)
    expect(localStorage.getItem(UI_KEY)).toBeNull()
  })

  it('?ui=v2 — классический вид без стиля сайта, запоминается на устройстве', () => {
    applyUi('?ui=v2')
    expect(isUiV2()).toBe(true)
    expect(isUiV3()).toBe(false)
    expect(localStorage.getItem(UI_KEY)).toBe('v2-classic')
    expect(uiVersion('')).toBe('v2')
  })

  it('флаги пробы «v3» и превью «v2» стираются — дальше по умолчанию', () => {
    for (const old of ['v3', 'v2']) {
      localStorage.setItem(UI_KEY, old)
      expect(uiVersion('')).toBe('v3')
      expect(localStorage.getItem(UI_KEY)).toBeNull()
    }
  })

  it('чужие значения параметра не трогают выбор', () => {
    localStorage.setItem(UI_KEY, 'v1')
    expect(uiVersion('?ui=v9')).toBe('v1')
  })

  it('переключатель «Новый дизайн Tish» выключает и включает v3 сразу', () => {
    applyUi('')
    setUiV3(false)
    expect(isUiV3()).toBe(false)
    expect(isUiV2()).toBe(true)
    expect(uiVersion('')).toBe('v2')
    setUiV3(true)
    expect(isUiV3()).toBe(true)
    expect(uiVersion('')).toBe('v3')
  })

  it('без localStorage (приватный режим) — по адресу, иначе новый дизайн', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new Error('denied') } })
    try {
      expect(uiVersion('')).toBe('v3')
      expect(uiVersion('?ui=v1')).toBe('v1')
    } finally {
      Object.defineProperty(window, 'localStorage', real)
    }
  })
})
