import { labPrice, labStage } from '../../test/lab'
import { nextStage, toTell, unfinished, type Work } from './labData'
import { orthoWorks } from './labOrtho'
import { chainsFor, chainText, priceBody, priceDraft, readyChains, stageDraft, techsCost } from './labStages'
import { spentText, stagesCount } from './labStageTexts'
import { perUnits } from './labUnits'

/** Этапы работы (V566 бэкенда): что считается на фронте — цепочка, сколько уйдёт техникам, следующий шаг, время. */
const work = (over: Partial<Work>): Work => ({ key: 'own-1', number: 1, clinicKey: 'own-3', clinic: 'Улыбка', clinicHref: '#', href: '#', work: 'Коронка', brief: 'Коронка', stage: 'IN_WORK', rework: false, unread: 0, ...over })
const steps = (done: number, total: number, ready?: 'FITTING' | 'DONE'): NonNullable<Work['steps']> => ({ done, total, now: [], ready })

test('Цена и ставка — за зуб, за работу или за челюсть', () => {
  expect(perUnits('UNIT', '35, 36, 37')).toBe(3)
  expect(perUnits('UNIT', 'верхняя челюсть')).toBe(1)
  expect(perUnits('WORK', '35, 36, 37')).toBe(1)
  expect(perUnits('JAW', '16, 26, 36')).toBe(2)
  expect(perUnits('JAW', 'обе челюсти')).toBe(2)
  expect(perUnits('JAW', '')).toBe(1)
})

test('Цепочка словами: по очереди — стрелкой, одновременно — плюсом', () => {
  expect(chainText([labStage('Модель'), labStage('Каркас', { withPrev: true }), labStage('Керамика')])).toBe('Модель + Каркас → Керамика')
  expect(readyChains('ru').map((c) => c.stages.length)).toEqual([5, 4, 6])
  expect(readyChains('ky').flatMap((c) => c.stages).filter((s) => s.kind === 'FITTING').map((s) => s.name)).toEqual(['Ченөө', 'Ченөө'])
  expect([1, 3, 5].map((n) => stagesCount('ru', n))).toEqual(['1 этап', '3 этапа', '5 этапов'])
})

test('Готовые этапы: аппарату ортодонта — свои, как бы его ни назвали; остальным — общие', () => {
  expect(chainsFor('ru', 'Пластинка с винтом').map((c) => [c.label, chainText(c.stages)])).toEqual([['Пластинка съёмная', 'Модель → Кламмеры и дуга → Пластмасса и винт → Полировка']])
  expect(chainsFor('ky', 'Зым ретейнер')[0]!.stages.map((s) => s.name)).toEqual(['Модель', 'Зымды ийүү', 'Бекитүү ачкычы'])
  expect(chainsFor('ru', 'Коронка циркониевая')).toEqual(readyChains('ru'))
  // Кыргызское название из готового списка узнаётся так же
  for (const [i, w] of orthoWorks('ky').entries()) expect(chainsFor('ru', w.name)[0]!.label).toBe(orthoWorks('ru')[i]!.name)
})

test('Черновик работы: у первого этапа нет «вместе с предыдущим», у примерки — ни ставки, ни техников', () => {
  const row = labPrice('Коронка', 9000, 5, undefined, { section: 'Коронки', stages: [labStage('Каркас', { rateSom: 400, withPrev: true, techs: [{ techId: 7, rateSom: 450 }] }), labStage('Примерка', { kind: 'FITTING', rateSom: 5, techs: [{ techId: 7 }] })] })
  expect(priceBody(priceDraft(row))).toEqual({
    name: 'Коронка', priceSom: 9000, per: 'UNIT', days: 5, section: 'Коронки',
    stages: [{ name: 'Каркас', kind: 'WORK', rateSom: 400, per: 'UNIT', withPrev: false, techs: [{ techId: 7, rateSom: 450 }] }, { name: 'Примерка', kind: 'FITTING', per: 'WORK', withPrev: false, techs: [] }], norms: [],
  })
  expect(priceBody(priceDraft(labPrice('Коронка', 9000, 5, undefined, { norms: [{ itemId: 4, qty: 1, works: 20 }] })))).toMatchObject({ norms: [{ itemId: 4, qty: 1, works: 20 }] })
})

test('Сколько уйдёт техникам: ставки этапов, своя ставка — когда техник один; ставок нет — не считаем', () => {
  const draft = (over: Parameters<typeof labStage>[1]) => stageDraft(1, labStage('Каркас', over))
  expect(techsCost([draft({ rateSom: 400 }), draft({ rateSom: 600, techs: [{ techId: 7, rateSom: 700 }] }), draft({ rateSom: 100, techs: [{ techId: 7, rateSom: 900 }, { techId: 8 }] })])).toBe(1200)
  expect(techsCost([draft({}), draft({ kind: 'FITTING' })])).toBeNull()
})

test('Следующий шаг подсказывают этапы: примерка — сообщить, прошла — снова в работу, делают — нажимать нечего', () => {
  expect(nextStage(work({}))).toBe('DONE')
  expect(nextStage(work({ steps: steps(1, 4) }))).toBeNull()
  expect(nextStage(work({ steps: steps(2, 4, 'FITTING') }))).toBe('FITTING_READY')
  expect(nextStage(work({ stage: 'FITTING_READY', steps: steps(2, 4, 'FITTING') }))).toBe('IN_WORK')
  expect(nextStage(work({ steps: steps(4, 4, 'DONE') }))).toBe('DONE')
  expect(nextStage(work({ stage: 'NEW', steps: steps(0, 4) }))).toBe('ACCEPTED')
  expect(nextStage(work({ stage: 'DONE', steps: steps(2, 4) }))).toBe('SHIPPED')
})

test('«Сообщите клинике» — только пока она не знает; закрывают заказ раньше этапов — спросим', () => {
  expect(toTell(work({ steps: steps(2, 4, 'FITTING') }))).toBe(true)
  expect(toTell(work({ steps: steps(4, 4, 'DONE') }))).toBe(true)
  expect(toTell(work({ stage: 'FITTING_READY', steps: steps(2, 4, 'FITTING') }))).toBe(false)
  expect(toTell(work({ stage: 'DONE', steps: steps(4, 4, 'DONE') }))).toBe(false)
  expect(toTell(work({ steps: steps(1, 4) }))).toBe(false)
  expect(unfinished(work({ steps: steps(1, 4) }), 'DONE')).toBe(true)
  expect(unfinished(work({ steps: steps(1, 4) }), 'FITTING_READY')).toBe(false)
  expect(unfinished(work({ steps: steps(4, 4, 'DONE') }), 'SHIPPED')).toBe(false)
  expect(unfinished(work({}), 'DONE')).toBe(false)
})

test('Время этапа — словами', () => {
  expect([0, 5, 60, 80].map((m) => spentText('ru', m))).toEqual(['меньше минуты', '5 мин', '1 ч', '1 ч 20 мин'])
  expect(spentText('ky', 125)).toBe('2 с 5 мүн')
})
