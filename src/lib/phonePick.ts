import { useMedia } from './useMedia'

/**
 * Телефон или узкое окно: палец, а не мышь (`pointer: coarse`), или ширина телефона. Перетаскивать там нечего — ни подписей
 * «перетащите сюда», ни одной кнопки на всё: две понятные кнопки (layout/PhotoPick).
 */
const PHONE_PICK = '(pointer: coarse), (max-width: 600px)'

/** Телефон ли сейчас (PhotoPick и подписи «перетащите…» рядом с ним). */
export function usePhonePick(): boolean {
  return useMedia(PHONE_PICK)
}
