/** Языки приёма врача (профиль врача, V282 бэкенда): названия кодов на языке страницы — для страницы и карточек врачей. */
const NAMES: Record<'ru' | 'ky' | 'en', Record<string, string>> = {
  ru: { ru: 'русский', ky: 'кыргызский', en: 'английский' },
  ky: { ru: 'орусча', ky: 'кыргызча', en: 'англисче' },
  en: { ru: 'Russian', ky: 'Kyrgyz', en: 'English' },
}

/** Название языка приёма на языке страницы; неизвестный код — как есть. */
export const languageName = (code: string, lang: 'ru' | 'ky' | 'en') => NAMES[lang][code] ?? code

/** «русский, кыргызский» — языки по порядку; пусто — ''. */
export const languagesText = (codes: readonly string[] | null | undefined, lang: 'ru' | 'ky' | 'en') =>
  (codes ?? []).map((c) => languageName(c, lang)).join(', ')

/** Есть что показать: врач указал не только русский (на нём принимают все). */
export const speaksMore = (codes: readonly string[] | null | undefined) => (codes ?? []).some((c) => c !== 'ru')
