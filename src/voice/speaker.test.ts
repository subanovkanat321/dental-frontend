import { DEVICE_RATE, russianVoice, voiceScore } from './speaker'

type V = SpeechSynthesisVoice
const v = (name: string, extra: Partial<V> = {}): V => ({ name, lang: 'ru-RU', localService: true, default: false, voiceURI: name, ...extra })

test('голос устройства: из русских — встроенный, улучшенный и мужской; чужой язык не берём', () => {
  // iPhone: «Милена» по умолчанию, «Юрий» — мужской, у него же есть улучшенная версия
  const iphone = [v('Samantha', { lang: 'en-US', default: true }), v('Milena', { default: true }), v('Yuri'), v('Yuri (Enhanced)'), v('Katya (Enhanced)')]
  expect(russianVoice(iphone)?.name).toBe('Yuri (Enhanced)')
  // Windows: «Павел» вместо «Ирины»
  expect(russianVoice([v('Microsoft Irina - Russian (Russia)', { default: true }), v('Microsoft Pavel - Russian (Russia)')])?.name)
    .toBe('Microsoft Pavel - Russian (Russia)')
  // Chrome: сетевой голос Google — только если встроенного нет (текст встроенного не уходит в сеть)
  const google = v('Google русский', { localService: false, lang: 'ru_RU' })
  expect(russianVoice([google, v('Milena')])?.name).toBe('Milena')
  expect(russianVoice([google])?.name).toBe('Google русский')
  // Мужского нет — улучшенный женский лучше обычного
  expect(russianVoice([v('Milena'), v('Katya (Enhanced)')])?.name).toBe('Katya (Enhanced)')
  // При равных — тот, что устройство считает основным, затем порядок устройства
  expect(russianVoice([v('Алёна'), v('Милена', { default: true })])?.name).toBe('Милена')
  expect(russianVoice([v('Алёна'), v('Милена')])?.name).toBe('Алёна')
})

test('список голосов ещё пуст — undefined (говорим голосом по умолчанию); русского нет — null (молчим)', () => {
  expect(russianVoice([])).toBeUndefined()
  expect(russianVoice([v('Samantha', { lang: 'en-US' })])).toBeNull()
})

test('оценка голоса: встроенный важнее улучшенного, улучшенный — мужского; имя «Yuri» — слово целиком', () => {
  expect(voiceScore(v('Milena'))).toBeGreaterThan(voiceScore(v('Yuri (Premium)', { localService: false })))
  expect(voiceScore(v('Katya (Enhanced)'))).toBeGreaterThan(voiceScore(v('Yuri')))
  expect(voiceScore(v('Юрий'))).toBeGreaterThan(voiceScore(v('Милена')))
  expect(voiceScore(v('Мужской голос'))).toBeGreaterThan(voiceScore(v('Женский голос')))
  // «Female» — не «male»
  expect(voiceScore(v('Russian Female'))).toBe(voiceScore(v('Milena')))
  // Читаем без спешки
  expect(DEVICE_RATE).toBe(1)
})
