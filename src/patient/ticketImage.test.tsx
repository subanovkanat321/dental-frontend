import { layoutTicket, WIDTH, wrap, type TicketData } from './ticketImage'

// Раскладка талона без canvas: «ширина» строки — 8 точек на букву. Вымышленные клиника и врач.
const measure = (text: string) => text.length * 8
const data: TicketData = {
  clinic: 'Стоматология «Тест»', address: 'ул. Тестовая 1', phones: ['+996 555 000 111', '+996 555 000 222'],
  title: 'Талон на приём № 77', when: 'вт, 22 декабря, 15:00 – 15:30', doctorLabel: 'Врач', doctor: 'Айгерим Садыкова',
  serviceLabel: 'Услуга', service: 'Осмотр', memo: 'Придите за 10 минут до начала. Возьмите документ.',
  mapUrl: 'https://2gis.kg/x', routeCaption: 'Как добраться',
}

test('перенос слов: ничего не шире строки, длинное слово режется', () => {
  const lines = wrap('один два три четыре пять', 'x', 80, measure)
  expect(lines.every((l) => measure(l) <= 80)).toBe(true)
  expect(lines.join(' ')).toBe('один два три четыре пять')
  const cut = wrap('Электроэнцефалография', 'x', 80, measure)
  expect(cut.every((l) => measure(l) <= 80)).toBe(true)
  expect(cut.join('')).toBe('Электроэнцефалография')
})

test('талон: клиника, номер, когда, врач, услуга, памятка, QR; пустых строк нет, всё внутри листа', () => {
  const { ops, height } = layoutTicket(data, measure)
  const texts = ops.flatMap((o) => (o.kind === 'text' ? [o.text] : []))
  const all = texts.join(' ')
  for (const part of ['Стоматология', 'Талон на приём № 77', '15:00 – 15:30', 'Айгерим Садыкова', 'Осмотр', 'Придите за 10', 'Как добраться']) {
    expect(all).toContain(part)
  }
  expect(ops.filter((o) => o.kind === 'qr')).toHaveLength(1)
  expect(ops.filter((o) => o.kind === 'rule')).toHaveLength(2)
  expect(texts.every((t) => t.trim() !== '')).toBe(true)
  const ys = ops.map((o) => o.y)
  expect(ys).toEqual([...ys].sort((a, b) => a - b))
  expect(Math.max(...ys)).toBeLessThan(height)
  expect(WIDTH).toBe(360)
})

test('без карты клиники и врача — без QR и без пустых полей; высота меньше', () => {
  const full = layoutTicket(data, measure)
  const small = layoutTicket({ ...data, mapUrl: null, doctor: null, service: null, address: null, phones: [] }, measure)
  expect(small.ops.some((o) => o.kind === 'qr')).toBe(false)
  expect(small.ops.flatMap((o) => (o.kind === 'text' ? [o.text] : [])).join(' ')).not.toContain('Врач')
  expect(small.height).toBeLessThan(full.height)
})

test('запись ждёт подтверждения — пометка под заголовком', () => {
  const { ops } = layoutTicket({ ...data, pending: 'Клиника подтвердит запись' }, measure)
  expect(ops.some((o) => o.kind === 'text' && o.text.includes('подтвердит'))).toBe(true)
})
