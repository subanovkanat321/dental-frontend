import { badges, goalBasis, goalLeft, nextStep, rankText, weekdayName } from './myStats'

/** «Мои цифры» врача — чистые расчёты (2026-12-14). */

test('достижения: самая крупная пройденная веха по приёмам и пациентам, пятёрки и оценки', () => {
  expect(badges({ visits: 154, patients: 75, fiveStars: 1, reviews: 3 }).map((b) => b.title))
    .toEqual(['100 приёмов', '50 пациентов', 'Первая пятёрка'])
  expect(badges({ visits: 9, patients: 9, fiveStars: 0, reviews: 0 })).toEqual([])
  expect(badges({ visits: 10, patients: 10, fiveStars: 22, reviews: 31 }).map((b) => b.title))
    .toEqual(['10 приёмов', '10 пациентов', '22 пятёрки', '31 оценка'])
})

test('следующая веха — та, до которой ближе в процентах', () => {
  // 154 → 200: 54/100 пути = 54%; 75 пациентов → 100: (75-50)/50 = 50%
  expect(nextStep({ visits: 154, patients: 75 })).toEqual({ title: '200 приёмов', left: 46, percent: 54 })
  expect(nextStep({ visits: 0, patients: 0 })).toEqual({ title: '10 приёмов', left: 10, percent: 0 })
  expect(nextStep({ visits: 99999, patients: 99999 })).toBeNull()
})

test('откуда цель и сколько осталось', () => {
  expect(goalBasis('AVERAGE', 10, 'VISITS')).toBe('на 20% больше вашего среднего (10 в месяц)')
  expect(goalBasis('AVERAGE', 4, 'PATIENTS')).toBe('на 20% больше вашего среднего (4 новых в месяц)')
  expect(goalBasis('LAST_MONTH', 90, 'VISITS')).toBe('не меньше, чем в прошлом месяце')
  expect(goalBasis('STARTER', null, 'NEW_PATIENTS')).toBe('стартовая цель: истории пока мало')
  expect(goalLeft(140, 95, 2)).toBe('Осталось 45 · по 2 в день')
  expect(goalLeft(140, 95, null)).toBe('Осталось 45')
  expect(goalLeft(140, 150, null)).toBe('Цель выполнена 🎉')
})

test('место в клинике — только хорошее; день недели', () => {
  expect(rankText(null)).toBeNull()
  expect(rankText({ metric: 'VISITS', place: 1 })).toBe('🏆 1-е место в клинике по приёмам в этом месяце')
  expect(rankText({ metric: 'NEW_PATIENTS', place: 3 })).toBe('🥉 Вы в тройке лучших в клинике по новым пациентам в этом месяце')
  expect(weekdayName(2)).toBe('вторник')
  expect(weekdayName(null)).toBeNull()
})
