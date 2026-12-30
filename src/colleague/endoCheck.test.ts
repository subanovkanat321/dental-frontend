import { expect, test } from 'vitest'

import { ENDO_CHECK, verdict } from './endoCheck'
import { draftOf, noteFor, recordLine } from './letter'

test('проверка сложности: ничего не отмечено — вывода нет; одна трудность — подготовиться; явный признак или три трудности — направить', () => {
  expect(verdict({}).level).toBe('none')
  expect(verdict({ curve: 'prepare' })).toMatchObject({ level: 'prepare', reasons: ['изгиб корня: заметный, до 30°'] })
  expect(verdict({ curve: 'prepare', seen: 'refer' })).toMatchObject({ level: 'refer', reasons: ['каналы на снимке: не видны'] })
  expect(verdict({ curve: 'prepare', seen: 'prepare', open: 'prepare' }).level).toBe('refer')
  expect(new Set(ENDO_CHECK.map((r) => r.id)).size).toBe(ENDO_CHECK.length)
})

test('черновик: заметка этого приёма важнее новой чужой, диагноз — только выбранного зуба', () => {
  const mine = { appointmentId: 5, editable: true, startAt: '2026-11-01T05:00:00Z', sections: { treatment: 'Пройдены каналы', diagnosisCodes: [
    { code: 'K04.0', title: 'Пульпит', tooth: 36 }, { code: 'K02.1', title: 'Кариес дентина', tooth: 24 }] } }
  const newer = { appointmentId: 6, editable: false, startAt: '2026-11-05T05:00:00Z', sections: { diagnosis: 'другое' } }
  expect(noteFor([newer, mine], 5)).toBe(mine)
  expect(noteFor([mine, newer], 99)).toBe(newer)
  expect(draftOf(mine, [36])).toEqual({ diagnosis: 'K04.0 Пульпит', done: 'Пройдены каналы', tooth: '36' })
  expect(draftOf(mine, []).tooth).toBe('36, 24')
  expect(draftOf(undefined, [])).toEqual({ diagnosis: '', done: '', tooth: '' })
  expect(recordLine('Рентген, КТ', '36', 'КТ зуба')).toBe('Направление: рентген, кт, зуб 36 — КТ зуба')
})
