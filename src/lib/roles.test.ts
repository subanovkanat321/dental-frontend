import { expect, test } from 'vitest'

import { me } from '../test/fixtures'
import { canEditDoctor, seesAllMoney } from './roles'

test('деньги всех врачей: админ — пока не «независимо»; владелец (платформа, админ без приёма) — всегда', () => {
  const independent = { ...me.clinic!, independentDoctors: true }
  expect(seesAllMoney({ ...me, admin: true, doctorId: 1 })).toBe(true)
  // «Врачи работают независимо»: админ со своим приёмом видит только своё
  expect(seesAllMoney({ ...me, admin: true, doctorId: 1, platform: false, clinic: independent })).toBe(false)
  // …а хозяин кабинета без своего приёма и владелец платформы — всё
  expect(seesAllMoney({ ...me, admin: true, doctorId: undefined, platform: false, clinic: independent })).toBe(true)
  expect(seesAllMoney({ ...me, admin: false, doctorId: 1, platform: true, clinic: independent })).toBe(true)
  expect(seesAllMoney({ ...me, admin: false, doctorId: 1, platform: false })).toBe(false)
})

test('менять приём врача (и «Смелый пациент» в карточке приёма): свой, ассистент этого врача, админ и регистратура — да; коллега и ассистент другого — нет', () => {
  const staff = { ...me, admin: false, reception: false, platform: false }
  expect(canEditDoctor({ ...staff, doctorId: 1 }, 1)).toBe(true)
  expect(canEditDoctor({ ...staff, doctorId: 2 }, 1)).toBe(false)
  expect(canEditDoctor({ ...staff, doctorId: undefined, assistantOf: [1] }, 1)).toBe(true)
  expect(canEditDoctor({ ...staff, doctorId: undefined, assistantOf: [2] }, 1)).toBe(false)
  expect(canEditDoctor({ ...staff, admin: true }, 1)).toBe(true)
  expect(canEditDoctor({ ...staff, reception: true }, 1)).toBe(true)
  expect(canEditDoctor({ ...staff, admin: true }, null)).toBe(false)
})
