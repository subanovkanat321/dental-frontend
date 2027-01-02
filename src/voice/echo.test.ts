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

  test('«хорошо», «понятно», «спасибо», «всё» — тоже «хватит читать»: одного слова достаточно', () => {
    // Владелец, 2027-01-02: «сделай так, чтобы Альтрона можно было остановить: хорошо, стоп, дальше и т. д.»
    expect(overheard('лечение кариеса спасибо', ANSWER)).toEqual({ foreign: 1, control: true, from: 2 })
    // «Ага» — связка: речь человека начинается со слова, которое что-то значит
    expect(overheard('лечение кариеса ага понятно', ANSWER)).toEqual({ foreign: 1, control: true, from: 3 })
    for (const word of ['хорошо', 'ладно', 'окей', 'ок', 'ясно', 'понял', 'все', 'достаточно', 'пропусти', 'далее']) {
      expect(overheard(`лечение кариеса ${word}`, ANSWER).control, word).toBe(true)
    }
    // С продолжением — реплика целиком: «понял, спасибо», «хорошо, а кто первый»
    expect(overheard('лечение кариеса понял спасибо', ANSWER)).toEqual({ foreign: 2, control: true, from: 2 })
  })

  test('«не надо», «не читай» — два слова, смысл тот же; реплика начинается с «не»', () => {
    // «Не» есть и в самом ответе («не подтвердил») — фраза человека всё равно начинается с него
    const o = overheard('лечение кариеса не надо', ANSWER)
    expect(o).toEqual({ foreign: 1, control: true, from: 2 })
    expect(wordsFrom('лечение кариеса не надо', o.from)).toBe('не надо')
    expect(overheard('консультация не читай дальше', spokenWords('Консультация в 9:30.'))).toEqual({ foreign: 3, control: true, from: 1 })
    // Само «надо» — обычное слово
    expect(overheard('лечение кариеса надо', ANSWER)).toEqual({ foreign: 1, control: false, from: 2 })
  })

  test('слово остановки — начало слова из ответа: это он сам, распознавание пишет слово по частям', () => {
    const debts = spokenWords('Два пациента должны всего 7 500 сом. Стойка свободна, окно в 15:00.')
    expect(overheard('два пациента должны все', debts)).toEqual({ foreign: 0, control: false, from: -1 })
    expect(overheard('стой', debts).control).toBe(false)
    expect(overheard('ок', debts).control).toBe(false)
    // …а другое слово остановки поверх того же ответа — человек
    expect(overheard('два пациента должны хорошо', debts).control).toBe(true)
    // Обычное короткое слово началом чужого слова не считаем: «как записать» — вопрос, хотя в ответе есть «какой»
    expect(overheard('как записать пациента', spokenWords('Какой врач нужен?')).foreign).toBe(3)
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
