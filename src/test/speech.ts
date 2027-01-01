/**
 * Поддельные микрофон и голос браузера: тест «говорит» фразами — по одной на каждое включение микрофона — и видит, что
 * «Альтрон» произнёс вслух. Кончились фразы — тишина.
 */
class FakeRecognition {
  lang = ''
  continuous = true
  interimResults = false
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start() {
    const born = run
    speech.starts++
    window.setTimeout(() => {
      // Микрофон, включённый в конце прошлого теста, фразу нового не забирает
      if (born !== run) return
      const said = speech.phrases.shift()
      if (said) this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: said } }] })
      this.onend?.()
    }, 0)
  }
  stop() {}
}

class FakeUtterance {
  lang = ''
  voice: unknown = null
  rate = 1
  volume = 1
  onend: (() => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  constructor(readonly text: string) {}
}

let run = 0

export const speech = {
  /** Что скажет человек, по порядку. */
  phrases: [] as string[],
  /** Что произнёс «Альтрон». */
  spoken: [] as string[],
  /** Сколько раз включали микрофон. */
  starts: 0,
}

/** Звать в `beforeEach`; после теста — `vi.unstubAllGlobals()`. */
export function fakeSpeech(): void {
  run++
  speech.phrases = []
  speech.spoken = []
  speech.starts = 0
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('speechSynthesis', {
    speaking: false,
    getVoices: () => [{ lang: 'ru-RU', localService: true, default: true, name: 'Тестовый голос' }],
    speak(u: FakeUtterance) {
      if (u.text.trim()) speech.spoken.push(u.text)
      window.setTimeout(() => u.onend?.(), 0)
    },
    cancel() {},
  })
}
