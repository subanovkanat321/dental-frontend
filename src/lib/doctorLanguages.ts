/**
 * Языки приёма врача (профиль врача, V282 и V299 бэкенда): коды по порядку и их названия на языке страницы — для страницы
 * врача, карточек врачей (сайт клиники, каталог, Mini App). Русский — тоже язык приёма, но фильтром не служит.
 */
export const DOCTOR_LANGUAGES = ['ru', 'ky', 'en', 'uz', 'kk', 'tr'] as const

const NAMES: Record<'ru' | 'ky' | 'en', Record<string, string>> = {
  ru: { ru: 'русский', ky: 'кыргызский', en: 'английский', uz: 'узбекский', kk: 'казахский', tr: 'турецкий' },
  ky: { ru: 'орусча', ky: 'кыргызча', en: 'англисче', uz: 'өзбекче', kk: 'казакча', tr: 'түркчө' },
  en: { ru: 'Russian', ky: 'Kyrgyz', en: 'English', uz: 'Uzbek', kk: 'Kazakh', tr: 'Turkish' },
}

/** Название языка приёма на языке страницы; неизвестный код — как есть. */
export const languageName = (code: string, lang: 'ru' | 'ky' | 'en') => NAMES[lang][code] ?? code

/** «русский, кыргызский» — языки по порядку; пусто — ''. */
export const languagesText = (codes: readonly string[] | null | undefined, lang: 'ru' | 'ky' | 'en') =>
  (codes ?? []).map((c) => languageName(c, lang)).join(', ')

/** Есть что показать: врач указал не только русский (на нём принимают все). */
export const speaksMore = (codes: readonly string[] | null | undefined) => (codes ?? []).some((c) => c !== 'ru')
