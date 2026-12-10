import type { ReactNode } from 'react'

/**
 * Один слайд истории: заголовок, текст, по желанию картинка (снимок из руководства, public/guide) и кнопка «Открыть»
 * в нужное место приложения. Данных пациентов в историях нет — только тексты Tish и вымышленные снимки руководства.
 */
export type StorySlide = {
  /** Ключ слайда внутри набора (для React) */
  key: string
  title: string
  text?: string
  /** Мелко над заголовком: дата новости, «Шаг 2 из 4» */
  meta?: string
  /** Адрес картинки целиком (`guideImage('kassa.webp')`) */
  image?: string
  imageAlt?: string
  /** Снимок телефона — узкая картинка во всю высоту, компьютера — по ширине */
  phoneImage?: boolean
  /** Кнопка внизу: просмотр закрывается, затем `run` (переход по адресу, открытие раздела) */
  action?: { label: string; run: () => void }
}

/**
 * Набор историй — кружок в ряду (как в Instagram): подпись, значок в кружке и слайды. `version` — когда набор
 * считается «новым» снова: поменялась версия (пришла свежая новость) — кольцо снова цветное. Нет — по числу слайдов.
 */
export type StorySet = {
  id: string
  title: string
  /** Значок в кружке: эмодзи или svg */
  icon: ReactNode
  slides: StorySlide[]
  version?: string
  /** Оттенок кольца и фона кружка (CSS-цвет, обычно var(--ico-…)) */
  tone?: string
}

/** Картинка руководства: public/guide/<файл>. */
export function guideImage(file: string): string {
  return `${import.meta.env.BASE_URL}guide/${file}`
}
