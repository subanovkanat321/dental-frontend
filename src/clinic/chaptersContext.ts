import { createContext, useContext } from 'react'

import { isChapter, type AboutChapterKey } from './aboutChapters'

/** Состояние глав «О клинике» (clinic/Chapters.tsx) — отдельным файлом: компоненты и помощники в одном файле ломают fast refresh. */
export type Chapters = {
  isOpen: (k: AboutChapterKey) => boolean
  toggle: (k: AboutChapterKey) => void
  /** Открыть главу сразу (поле с ошибкой, «Осталось заполнить») — DOM обновлён к возврату */
  reveal: (k: AboutChapterKey) => void
  /** Глава из адреса — к ней прокрутить, когда появится на странице */
  jump: { key: AboutChapterKey; n: number } | null
  jumped: () => void
}

export const ChaptersCtx = createContext<Chapters | null>(null)

/** Открыть главу по событию — для помощников вне React (focusField): `revealChapterOf(поле)`. */
export const REVEAL = 'tish:about-chapter'

/** Главы этой страницы; вне ChaptersProvider (на всякий случай) — всё открыто, ничего не помним. */
export function useChapters(): Chapters {
  return useContext(ChaptersCtx) ?? FALLBACK
}

const FALLBACK: Chapters = { isOpen: () => true, toggle: () => {}, reveal: () => {}, jump: null, jumped: () => {} }

/**
 * Открыть главу, в которой лежит элемент (поле из «Осталось заполнить», «Сайт заполнен на N%»): после вызова поле уже на
 * виду — можно прокрутить к нему и поставить курсор.
 */
export function revealChapterOf(el: Element | null | undefined): void {
  const key = el?.closest<HTMLElement>('[data-chapter]')?.dataset.chapter
  if (isChapter(key)) window.dispatchEvent(new CustomEvent(REVEAL, { detail: key }))
}

