import { DEVICE_RATE, isMaleVoice, russianVoice, voicePitch, voiceScore } from './speaker'

type V = SpeechSynthesisVoice
const v = (name: string, extra: Partial<V> = {}): V => ({ name, lang: 'ru-RU', localService: true, default: false, voiceURI: name, ...extra })

test('голос устройства: из русских — встроенный, мужской и улучшенный; чужой язык не берём', () => {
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
  // Мужской обычный важнее женского улучшенного: «Альтрон» говорит мужским голосом
  expect(russianVoice([v('Katya (Enhanced)', { default: true }), v('Yuri')])?.name).toBe('Yuri')
  // Android: имя у вариантов одно, мужской виден по адресу голоса
  expect(russianVoice([v('русский Россия', { voiceURI: 'ru-ru-x-ruc-local' }), v('русский Россия', { voiceURI: 'ru-ru-x-rud-local' })])?.voiceURI)
    .toBe('ru-ru-x-rud-local')
  // При равных — тот, что устройство считает основным, затем порядок устройства
  expect(russianVoice([v('Алёна'), v('Милена', { default: true })])?.name).toBe('Милена')
  expect(russianVoice([v('Алёна'), v('Милена')])?.name).toBe('Алёна')
})

test('список голосов ещё пуст — undefined (говорим голосом по умолчанию); русского нет — null (молчим)', () => {
  expect(russianVoice([])).toBeUndefined()
  expect(russianVoice([v('Samantha', { lang: 'en-US' })])).toBeNull()
})

test('оценка голоса: встроенный важнее мужского, мужской — улучшенного; имя «Yuri» — слово целиком; тон — чуть ниже обычного', () => {
  expect(voiceScore(v('Milena'))).toBeGreaterThan(voiceScore(v('Yuri (Premium)', { localService: false })))
  expect(voiceScore(v('Yuri'))).toBeGreaterThan(voiceScore(v('Katya (Enhanced)')))
  expect(voiceScore(v('Юрий'))).toBeGreaterThan(voiceScore(v('Милена')))
  expect(voiceScore(v('Мужской голос'))).toBeGreaterThan(voiceScore(v('Женский голос')))
  // «Female» — не «male»
  expect(voiceScore(v('Russian Female'))).toBe(voiceScore(v('Milena')))
  expect(isMaleVoice(v('Russian Female'))).toBe(false)
  // Читаем без спешки, тон ниже обычного: мужской — едва, остальные (и голос по умолчанию) — заметнее, но не ниже 0,8
  expect(DEVICE_RATE).toBe(1)
  expect(voicePitch(v('Yuri'))).toBe(0.92)
  expect(voicePitch(v('Milena'))).toBe(0.84)
  expect(voicePitch(undefined)).toBe(0.84)
})
