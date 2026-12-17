/** Только то, что нужно нам от Web Speech API (в lib.dom его нет целиком, в Safari — с приставкой webkit). */
export type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
export type RecognitionClass = new () => Recognition

/** Распознавание речи браузера; нет (Firefox, часть Android WebView) — null: текст с клавиатуры. */
export function speechRecognition(): RecognitionClass | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
