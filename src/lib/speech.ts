/** Одна распознанная часть фразы: варианты по убыванию уверенности, первый — главный. */
export type RecognitionResult = { isFinal: boolean; length?: number; 0: { transcript: string }; [index: number]: { transcript: string } | undefined }

/** Только то, что нужно нам от Web Speech API (в lib.dom его нет целиком, в Safari — с приставкой webkit). */
export type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  /** Сколько вариантов одной фразы вернуть (по убыванию уверенности); браузер может дать меньше — Safari даёт один */
  maxAlternatives: number
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  /** @param track слушать эту дорожку микрофона, а не микрофон по умолчанию (Chrome 139+; старые браузеры её не замечают) */
  start: (track?: MediaStreamTrack) => void
  stop: () => void
  /** Бросить без результата */
  abort?: () => void
}
export type RecognitionClass = new () => Recognition

/** Распознавание речи браузера; нет (Firefox, часть Android WebView) — null: текст с клавиатуры. */
export function speechRecognition(): RecognitionClass | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
