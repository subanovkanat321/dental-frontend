/** Снимки экранов для страниц-рассказов (/about, /labs, главы на главной): вымышленные клиника и лаборатория (public/about). */
export type Shot = { src: string; alt: string; w?: number; h?: number }

const IMG = `${import.meta.env.BASE_URL}about/`

/** Экран компьютера, 1600×1000. */
export const deskShot = (name: string, alt: string, h = 1000): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 1600, h })

/** Экран телефона, 600×1298. */
export const phoneShot = (name: string, alt: string): Shot => ({ src: `${IMG}${name}.webp`, alt, w: 600, h: 1298 })
