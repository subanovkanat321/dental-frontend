import { act, render } from '@testing-library/react'

import { ToothCorners, ToothGlyph } from './ToothGlyph'
import { stateText, visitToothText } from './toothStates'
import { setTeethStatusForTest } from './toothSprites'

// Вымышленный пациент: каналы (V296) рисуются по корням картинки, уголки клетки — план и записи

const canals = (c: HTMLElement, part: string) => c.querySelectorAll(`[data-part=${part}] path:not(.halo)`).length

test('каналы по корням: моляр верхний — 3, нижний — 2, верхний премоляр — 2, резец — 1; поверх коронки и пломбы', () => {
  const { container } = render(<>
    <div id="a"><ToothGlyph number={16} state="TREATING" endo="PULP_REMOVED" /></div>
    <div id="b"><ToothGlyph number={36} state="FILLING" endo="CANALS_FILLED" /></div>
    <div id="c"><ToothGlyph number={14} endo="CANALS_FILLED" /></div>
    <div id="d"><ToothGlyph number={11} state="CROWN" endo="PULP_REMOVED" /></div>
    <div id="e"><ToothGlyph number={26} state="MISSING" endo="CANALS_FILLED" /></div>
    <div id="f"><ToothGlyph number={46} state="IMPLANT" endo="PULP_REMOVED" /></div>
  </>)
  const el = (id: string) => container.querySelector<HTMLElement>(`#${id}`)!
  expect(canals(el('a'), 'pulp-removed')).toBe(3)
  expect(canals(el('b'), 'canals-filled')).toBe(2)
  expect(canals(el('c'), 'canals-filled')).toBe(2)
  expect(canals(el('d'), 'pulp-removed')).toBe(1)
  expect(el('d').querySelector('[data-part=crown-cap]')).not.toBeNull()
  // У удалённого и импланта каналов нет
  expect(el('e').querySelector('.tg-endo')).toBeNull()
  expect(el('f').querySelector('.tg-endo')).toBeNull()
})

test('картинки не загрузились — каналы на схеме, по её корням', () => {
  act(() => setTeethStatusForTest('failed'))
  try {
    const { container } = render(<ToothGlyph number={17} endo="CANALS_FILLED" />)
    expect(container.querySelector('svg.tooth-glyph.real')).toBeNull()
    expect(canals(container, 'canals-filled')).toBe(3)
  } finally {
    act(() => setTeethStatusForTest('loading'))
  }
})

test('текст: каналы после состояния; здоровый с каналами — только каналы', () => {
  expect(stateText(36, 'FILLING', ['O'], 'CANALS_FILLED')).toBe('Пломба (О), каналы запломбированы')
  expect(stateText(11, 'HEALTHY', [], 'PULP_REMOVED')).toBe('Пульпа удалена')
  expect(stateText(46, 'MISSING', [], 'CANALS_FILLED')).toBe('Удалён')
  expect(visitToothText({ number: 16, state: 'TREATING', surfaces: [], endo: 'PULP_REMOVED', note: 'временная' }))
    .toBe('16 · Лечится, пульпа удалена · временная')
})

test('уголки: точка «есть записи»', () => {
  const { container } = render(<div><ToothCorners plan="progress" records /></div>)
  expect(container.querySelector('[data-plan=progress]')).not.toBeNull()
  expect(container.querySelector('.tooth-corner-records')).not.toBeNull()
})
