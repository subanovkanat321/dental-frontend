import { createSilenceDetector, END_SILENCE_MS, NO_SPEECH_MS } from './voiceRecording'

/** Громкость по 100 мс: список уровней → что решил детектор на каждом шаге. */
function run(levels: number[]) {
  const decide = createSilenceDetector()
  return levels.map((level, i) => decide(level, 1000 + i * 100))
}

const quiet = 0.004
const speech = 0.12

test('сказал фразу и замолчал — после паузы запись останавливается', () => {
  const levels = [...Array(5).fill(quiet), ...Array(10).fill(speech), ...Array(END_SILENCE_MS / 100 + 2).fill(quiet)]
  const result = run(levels)
  expect(result.indexOf('done')).toBe(5 + 10 + END_SILENCE_MS / 100 - 1)
  expect(result.slice(0, 15).every((r) => r === 'continue')).toBe(true)
})

test('пауза внутри фразы короче конца — не останавливаем', () => {
  const levels = [...Array(5).fill(speech), ...Array(8).fill(quiet), ...Array(5).fill(speech), ...Array(4).fill(quiet)]
  expect(run(levels).includes('done')).toBe(false)
})

test('не заговорили — останавливаем и говорим, что речи не было', () => {
  const result = run(Array(NO_SPEECH_MS / 100 + 2).fill(quiet))
  expect(result.at(-1)).toBe('nothing')
  expect(result.slice(0, 10).every((r) => r === 'continue')).toBe(true)
})

test('щелчок или кашель короче четверти секунды речью не считается', () => {
  const result = run([quiet, quiet, speech, quiet, ...Array(20).fill(quiet)])
  expect(result.includes('done')).toBe(false)
})

test('шумный кабинет: фон громкий, но ровный — это тишина; речь заметно громче фона', () => {
  const noise = 0.03
  const loud = 0.2
  const levels = [...Array(6).fill(noise), ...Array(8).fill(loud), ...Array(END_SILENCE_MS / 100 + 2).fill(noise)]
  expect(run(levels).includes('done')).toBe(true)
})
