import { describe, expect, it } from 'vitest'

import { defaultDoctorAbout, doctorAbout } from './doctorAbout'

const EXAM = 'Внимательно осмотрит и объяснит, что происходит с зубами. Расскажет о вариантах лечения и заранее назовёт стоимость — решение остаётся за вами.'

describe('«О враче» по умолчанию', () => {
  it('кого принимает — из профиля; ru, ky и en', () => {
    expect(defaultDoctorAbout({ childrenFrom: 3 })).toBe(`Принимает взрослых и детей с 3 лет. ${EXAM}`)
    expect(defaultDoctorAbout({ childrenFrom: 1 })).toContain('с 1 года.')
    expect(defaultDoctorAbout({ childrenFrom: 18 })).toBe(`Принимает взрослых. ${EXAM}`)
    expect(defaultDoctorAbout({ childrenFrom: 3 }, 'ky')).toMatch(/^Чоңдорду жана 3 жаштан баштап балдарды кабыл алат\. Тиштерди/)
    expect(defaultDoctorAbout({ childrenFrom: 0 }, 'en')).toMatch(/^Sees adults and children from the first months\. Examines/)
  })

  it('нет данных — общий текст без выдумок; специализация и языки не повторяются; «детский» — «Лечит детей»', () => {
    expect(defaultDoctorAbout({ specialty: 'Стоматолог' })).toBe(EXAM)
    expect(defaultDoctorAbout({ specialty: 'Детский стоматолог' })).toBe(`Лечит детей. ${EXAM}`)
    for (const lang of ['ru', 'ky', 'en'] as const) expect(defaultDoctorAbout({ childrenFrom: 12 }, lang).length).toBeLessThanOrEqual(300)
  })

  it('своё «Кратко о себе» главнее', () => {
    expect(doctorAbout('Брекеты и элайнеры', {})).toBe('Брекеты и элайнеры')
    expect(doctorAbout('  ', {})).toBe(EXAM)
  })
})
