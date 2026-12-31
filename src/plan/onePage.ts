import { useLayoutEffect, type RefObject } from 'react'

/** Плотность листа: кегль в пунктах, колонки этапов, ширина рисунка зубов, сколько вопросов и блоков «можно / нельзя», просветы. */
type Fit = { text: number; cols: 1 | 2; chart: number; faq: number; care: number; gap: number }

const fit = (text: number, cols: 1 | 2, chart: number, faq: number, care: number, gap: number): Fit => ({ text, cols, chart, faq, care, gap })

/** От просторной вёрстки к плотной — те же ступени, что у PDF на сервере (PlanSheetPdf.FITS). Мельче 8 пунктов не печатаем. */
export const FITS: readonly Fit[] = [
  fit(10, 1, 64, 4, 3, 11), fit(9.5, 1, 62, 4, 3, 9), fit(9.5, 1, 58, 4, 2, 8), fit(9, 1, 58, 4, 2, 8), fit(9, 2, 58, 4, 2, 8),
  fit(9, 2, 56, 3, 2, 7), fit(8.5, 2, 56, 3, 2, 7), fit(8.5, 2, 54, 3, 1, 6), fit(8.5, 2, 50, 2, 1, 5), fit(8, 2, 50, 2, 1, 5),
]

/** Лист на несколько страниц: места хватает — шрифт обычный, вопросы и памятки все. Второй — чтобы на последней не остались одни подписи. */
export const ROOMY: readonly [Fit, Fit] = [fit(9.5, 1, 58, 4, 3, 10), fit(9, 1, 54, 4, 3, 7)]

/** Место на листе A4 с полями 12 мм (186 × 273); запас по ширине — в картинке для мессенджера поля шире. */
export const PAGE = { width: 182, height: 272 }

const px = (mm: number) => (mm * 96) / 25.4

function apply(root: HTMLElement, f: Fit) {
  root.style.setProperty('--ps-text', `${f.text}pt`)
  root.style.setProperty('--ps-chart', `${f.chart}%`)
  root.style.setProperty('--ps-gap', `${f.gap}pt`)
  Object.assign(root.dataset, { cols: String(f.cols), faq: String(f.faq), care: String(f.care), change: f.chart >= 56 ? 'on' : 'off' })
}

/**
 * «Стараться в один лист укладываться», но «если прям не помещается, то не обязательно» (владелец, 2026-12-31): меряем лист в
 * размере бумаги — на телефоне тоже — и берём первую плотность, с которой он помещается. Не помог и самый плотный — лист
 * продолжится на второй странице обычным шрифтом, со всеми пояснениями.
 */
export function fitPage(root: HTMLElement) {
  const page = root.closest<HTMLElement>('.print-sheet') ?? root
  page.classList.add('measuring')
  const pages = (f: Fit) => {
    apply(root, f)
    return Math.ceil(page.offsetHeight / px(PAGE.height))
  }
  if (!FITS.some((f) => pages(f) <= 1)) apply(root, pages(ROOMY[0]) <= pages(ROOMY[1]) ? ROOMY[0] : ROOMY[1])
  page.classList.remove('measuring')
}

/** Подогнать лист после отрисовки и ещё раз, когда придут шрифты и логотип. `key` — от чего зависит содержимое. */
export function useOnePage(root: RefObject<HTMLElement | null>, key: unknown) {
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    let alive = true
    const again = () => { if (alive) fitPage(el) }
    again()
    void document.fonts?.ready.then(again)
    const page = el.closest('.print-sheet')
    page?.addEventListener('load', again, true)
    return () => {
      alive = false
      page?.removeEventListener('load', again, true)
    }
  }, [root, key])
}
