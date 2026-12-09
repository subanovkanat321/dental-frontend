import { inlineStages } from './stageText'

test('этапы внутри фразы: строчная первая буква, кроме сокращений и латиницы', () => {
  expect(inlineStages(['КТ или снимок', 'Коронка'], ' + ')).toBe('КТ или снимок + коронка')
  expect(inlineStages(['All-on-4 или All-on-6 на челюсть'], ', ')).toBe('All-on-4 или All-on-6 на челюсть')
})
