import { matchConcern } from './concern'

/** «Опишите, что беспокоит»: слова пациента → тема страницы цен, без ИИ. Жалобы — вымышленные. */
test.each([
  ['Болит зуб ночью', 'lechenie-kanalov', true, false],
  ['ребёнку 5 лет пломба', 'lechenie-kariesa', false, true],
  ['Хочу брекеты', 'brekety', false, false],
  ['кривые зубы, хочу ровные', 'brekety', false, false],
  ['удалить зуб мудрости', 'udalenie-zuba-mudrosti', false, false],
  ['шатается зуб, надо вырвать', 'udalenie-zuba', false, false],
  ['хочу удалить налёт', 'chistka-zubov', false, false],
  ['кровоточат дёсны', 'chistka-zubov', false, false],
  ['нет зуба сбоку, вставить', 'implantaciya', false, false],
  ['дырка в зубе, реагирует на холодное', 'lechenie-kariesa', false, false],
  ['сыну 7 лет, посмотреть зубы', 'detskiy-stomatolog', false, true],
  ['опухла щека', 'konsultaciya-stomatologa', true, false],
  ['хочу белые зубы', 'otbelivanie-zubov', false, false],
  // По-кыргызски
  ['Түнү тиш ооруйт', 'lechenie-kanalov', true, false],
  ['Балама пломба керек', 'lechenie-kariesa', false, true],
  ['тиш жулдуруу', 'udalenie-zuba', false, false],
  ['Брекет койдургум келет', 'brekety', false, false],
  ['тиш ооруйт', 'konsultaciya-stomatologa', true, false],
  // English (сайт с ?lang=en): примеры под полем и частые слова
  ['Toothache at night', 'lechenie-kanalov', true, false],
  ['Filling for my 5 year old', 'lechenie-kariesa', false, true],
  ['I want braces', 'brekety', false, false],
  ['Bleeding gums', 'chistka-zubov', false, false],
  ['my tooth hurts', 'konsultaciya-stomatologa', true, false],
  ['wisdom tooth removal', 'udalenie-zuba-mudrosti', false, false],
])('«%s» → %s', (text, topic, urgent, kids) => {
  expect(matchConcern(text)).toEqual({ topic, urgent, kids })
})

test('не про зубы или слишком коротко — не поняли (тогда «выберите услугу» или ИИ по кнопке)', () => {
  expect(matchConcern('привет')).toBeNull()
  expect(matchConcern('ок')).toBeNull()
  expect(matchConcern('')).toBeNull()
  // Взрослый возраст — не ребёнок
  expect(matchConcern('мне 35 лет, пломба выпала')?.kids).toBe(false)
})
