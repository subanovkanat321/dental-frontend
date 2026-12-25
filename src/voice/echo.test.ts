import { overheard, spokenWords, wordsFrom } from './echo'

const ANSWER = spokenWords('Завтра, Терапевтова Айжан. 9:00, Лечение кариеса, П. А., подтвердил. 9:30, Консультация, П. А., не подтвердил. '
  + '10:00, Профчистка, Т. Б., подтвердил. И ещё 7. Читать дальше?')

describe('чьи слова: человека или самого «Альтрона»', () => {
  test('собственный ответ, как его слышит микрофон, человеку не приписываем', () => {
    // Распознавание пишет числа словами, окончания путает, инициалы склеивает
    const echo = 'завтра терапевтова айжан девять ноль ноль лечение кариеса подтвердил 9:30 консультации не подтвердил десять профчистка подтвердил и еще семь читать дальше'
    expect(overheard(echo, ANSWER)).toEqual({ foreign: 0, control: false, from: -1 })
  })

  test('ослышка в одном слове — ещё не человек', () => {
    expect(overheard('завтра терапевтова айжан лечение кариеса тебе подтвердил', ANSWER)).toEqual({ foreign: 1, control: false, from: 5 })
  })

  test('новый вопрос поверх ответа: слова человека считаем с первого', () => {
    const heard = 'завтра терапевтова айжан 9:00 лечение а кто сегодня первый'
    const o = overheard(heard, ANSWER)
    // «9:00» — два слова («9» и «00»), «а» — связка: речь человека начинается с «кто»
    expect(o).toEqual({ foreign: 3, control: false, from: 7 })
    expect(wordsFrom(heard, o.from)).toBe('кто сегодня первый')
  })

  test('слово, которым перебивают, — одно, и этого достаточно; имя — тоже', () => {
    expect(overheard('завтра терапевтова айжан стоп', ANSWER)).toEqual({ foreign: 1, control: true, from: 3 })
    expect(overheard('лечение кариеса подожди', ANSWER).control).toBe(true)
    expect(overheard('лечение кариеса ультрон', ANSWER).control).toBe(true)
    expect(overheard('лечение кариеса погромче', ANSWER).control).toBe(true)
  })

  test('«спасибо», «понятно», «ясно» говорят и не «Альтрону»: одно такое слово — за два (тише), а не «стоп»', () => {
    // Пациент у стойки благодарит регистратора; слушатель поддакивает — ответ не обрываем
    expect(overheard('лечение кариеса спасибо', ANSWER)).toEqual({ foreign: 2, control: false, from: 2 })
    expect(overheard('лечение кариеса ага понятно', ANSWER)).toEqual({ foreign: 2, control: false, from: 3 })
    expect(overheard('лечение кариеса ясно', ANSWER).control).toBe(false)
    // С продолжением — уже перебили: «понял, спасибо», «спасибо большое»
    expect(overheard('лечение кариеса понял спасибо', ANSWER).foreign).toBe(4)
    expect(overheard('лечение кариеса спасибо большое', ANSWER).foreign).toBe(3)
    // …а со словом, которым перебивают, — сразу
    expect(overheard('лечение кариеса спасибо хватит', ANSWER).control).toBe(true)
  })

  test('слово из самого ответа перебивающим не считаем: «Читать дальше?» — это он сам', () => {
    expect(overheard('подтвердил и еще 7 читать дальше', ANSWER)).toEqual({ foreign: 0, control: false, from: -1 })
  })

  test('«да», связки и числа — ни за кого: по ним голос не отличить', () => {
    expect(overheard('да и вот так пятнадцать 15:00 ну', ANSWER).foreign).toBe(0)
    // В ответе без чисел число — слово человека
    expect(overheard('в пятнадцать ноль ноль', spokenWords('Сегодня больше никого не ждём.')).foreign).toBe(3)
  })

  test('отброшенные ослышки второй раз не считаем', () => {
    const heard = 'завтра тебе айжан лечение диск кариеса'
    expect(overheard(heard, ANSWER).foreign).toBe(2)
    expect(overheard(heard, ANSWER, 2)).toEqual({ foreign: 1, control: false, from: 4 })
  })

  test('услышанное с такого-то слова — как его написало распознавание', () => {
    expect(wordsFrom('лечение кариеса, запиши Тестова на 15:00', 2)).toBe('запиши Тестова на 15:00')
    expect(wordsFrom('лечение', 5)).toBe('')
  })
})
