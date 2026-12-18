import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { ABOUT_CHAPTERS, chapterInHash, clearChapterInHash, isChapter, loadOpen, saveOpen, type AboutChapterKey } from './aboutChapters'
import { ChaptersCtx, REVEAL, useChapters, type Chapters } from './chaptersContext'

/**
 * Главы «О клинике» (2026-12-18): заголовок строкой — значок, название, коротко справа («8 фото», «не заполнено»); нажали —
 * раскрылась, ещё раз — свернулась. Открыть можно несколько сразу; какие открыты — в sessionStorage (aboutChapters.ts).
 *
 * Содержимое свёрнутой главы не убираем со страницы, а прячем атрибутом hidden: недописанный текст, выбранное фото и
 * «Есть несохранённые изменения» остаются, пока глава закрыта (Fold из layout, наоборот, убирает содержимое).
 * Кнопка с aria-expanded / aria-controls — как раскрывашки в WAI-ARIA; <details> не взяли: открытым управляет адрес и
 * «Осталось заполнить», а состояние details держит браузер.
 */
export function ChaptersProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<AboutChapterKey[]>(() => {
    const base = loadOpen()
    const h = chapterInHash()
    return h && !base.includes(h) ? [...base, h] : base
  })
  const [jump, setJump] = useState<Chapters['jump']>(() => {
    const h = chapterInHash()
    return h ? { key: h, n: 0 } : null
  })
  useEffect(() => saveOpen(open), [open])
  const add = useCallback((k: AboutChapterKey) => setOpen((o) => (o.includes(k) ? o : [...o, k])), [])
  const reveal = useCallback((k: AboutChapterKey) => flushSync(() => add(k)), [add])
  useEffect(() => {
    // Перешли по ссылке, уже стоя на «О клинике» (поиск, «Добавить QR»): открыть и прокрутить
    const onHash = () => {
      const h = chapterInHash()
      if (!h) return
      add(h)
      setJump((j) => ({ key: h, n: (j?.n ?? 0) + 1 }))
    }
    const onReveal = (e: Event) => {
      const k = (e as CustomEvent<unknown>).detail
      if (isChapter(k)) reveal(k)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener(REVEAL, onReveal)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener(REVEAL, onReveal)
    }
  }, [add, reveal])
  const value = useMemo<Chapters>(() => ({
    isOpen: (k) => open.includes(k),
    toggle: (k) => setOpen((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k])),
    reveal,
    jump,
    jumped: () => {
      setJump(null)
      clearChapterInHash()
    },
  }), [open, reveal, jump])
  return <ChaptersCtx.Provider value={value}>{children}</ChaptersCtx.Provider>
}

export function Chapter({ id, summary, tone, single = false, children }: {
  id: AboutChapterKey
  /** Коротко справа в заголовке: «8 фото», «не заполнено» */
  summary?: ReactNode
  /** todo — не хватает обязательного (янтарный), done — всё готово (зелёный) */
  tone?: 'todo' | 'done'
  /** В главе одна карточка: её заголовок повторил бы название главы — прячем (подпись для диктора остаётся) */
  single?: boolean
  children: ReactNode
}) {
  const c = useChapters()
  const meta = ABOUT_CHAPTERS.find((x) => x.key === id)!
  const open = c.isOpen(id)
  const uid = useId()
  const head = useRef<HTMLHeadingElement>(null)
  const { jump, jumped } = c
  useEffect(() => {
    if (jump?.key !== id || !open) return
    head.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    head.current?.querySelector('button')?.focus({ preventScroll: true })
    jumped()
  }, [jump, id, open, jumped])
  return (
    <div className={`about-ch${open ? ' open' : ''}${single ? ' single' : ''}`} id={`about-ch-${id}`}>
      <h2 className="about-ch-h" ref={head}>
        <button type="button" className="about-ch-head" id={`${uid}-h`} aria-expanded={open} aria-controls={`${uid}-b`} onClick={() => c.toggle(id)}>
          <span className="about-ch-icon" aria-hidden="true">{meta.icon}</span>
          <span className="about-ch-title">{meta.title}</span>
          {summary != null && summary !== '' && <span className={`about-ch-sum${tone ? ` ${tone}` : ''}`}>{summary}</span>}
          <span className="about-ch-chev" aria-hidden="true" />
        </button>
      </h2>
      <div className="about-ch-body" id={`${uid}-b`} data-chapter={id} hidden={!open}>
        {children}
      </div>
    </div>
  )
}
