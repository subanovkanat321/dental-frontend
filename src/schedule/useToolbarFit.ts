import { useLayoutEffect, type RefObject } from 'react'

/** Ступени сжатия шапки: 1 — «Сводка дня» только значком; 2 — заголовок дня мельче; 3 — плотнее кнопки вида;
 *  4 — без «показано 2 из 3», заголовок ещё мельче. */
const MAX_LEVEL = 4
/** Ступени строки над расписанием (врачи и полоса «Сегодня»): 1 — на чипах врачей только имя; 2 — плотнее чипы и плашки;
 *  3 — «Выходной: …» мелкой строкой под врачами (последняя: дальше полоса уходит строкой ниже). */
const BAR_MAX_LEVEL = 3

/**
 * Шапка «Расписания» на компьютере — одной строкой при любом тексте: обычный или крупный «Размер
 * текста», зум браузера 125%, ноутбук 1366. Порогов в пикселях нет — они разные при каждом масштабе;
 * вместо них меряем: группа действий (.toolbar-actions) встала на первую строку? Нет — следующая
 * ступень (data-fit на шапке, стили в crm.css). Ступени кончились — группа целиком уходит строкой
 * ниже, но не делится (внутри nowrap).
 *
 * Меряем до отрисовки (useLayoutEffect) — без мигания; при смене ширины шапки (окно, зум, панель
 * справа) — ResizeObserver. key — содержимое шапки (дата, число записей…): поменялось — перемерить.
 */
export function useToolbarFit(ref: RefObject<HTMLElement | null>, key: string) {
  useFitSteps(ref, key, MAX_LEVEL, (el) => {
    const group = el.querySelector<HTMLElement>('.toolbar-actions')
    const first = el.firstElementChild as HTMLElement | null
    if (!group || !first) return true
    const head = first.getBoundingClientRect()
    // Без раскладки (тесты в jsdom) размеров нет — оставляем полный вид
    if (head.height === 0) return null
    return group.getBoundingClientRect().top < head.bottom
  })
}

/**
 * Строка над расписанием (2026-12-11, владелец: «сколько места заняли верхние кнопки — компактно»): чипы врачей,
 * «Выходной: …» и полоса «Сегодня» — одной строкой. Не влезает — сначала на чипах только имя (полное — в подсказке
 * и для экранного диктора), потом плотнее; ступени кончились — полоса уходит строкой ниже, как раньше.
 */
export function useBarFit(ref: RefObject<HTMLElement | null>, key: string) {
  useFitSteps(ref, key, BAR_MAX_LEVEL, (el) => {
    // «Отменено: N» — display: contents, меряем саму ссылку; раскрытый список отменённых — всегда своей строкой
    const items = [...el.querySelectorAll<HTMLElement>(':scope > :not(.cancelled), :scope > .cancelled > .cancelled-toggle')]
      .map((x) => x.getBoundingClientRect()).filter((r) => r.height > 0)
    if (!items.length) return null
    const top = Math.min(...items.map((r) => r.bottom))
    return items.every((r) => r.top < top)
  })
}

/** Подбирает ступень data-fit (0…max): первая, на которой fits() — да; null — размеров нет (jsdom), полный вид. */
function useFitSteps(ref: RefObject<HTMLElement | null>, key: string, max: number, fits: (el: HTMLElement) => boolean | null) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      for (let level = 0; level <= max; level++) {
        el.dataset.fit = String(level)
        const ok = fits(el)
        if (ok === null) { el.dataset.fit = '0'; return }
        if (ok) return
      }
    }
    fit()
    if (typeof ResizeObserver !== 'function') return
    // Только ширина: высота меняется от нашей же ступени — без лишних кругов
    let width = el.getBoundingClientRect().width
    const observer = new ResizeObserver(() => {
      const next = el.getBoundingClientRect().width
      if (next === width) return
      width = next
      fit()
    })
    observer.observe(el)
    return () => observer.disconnect()
    // fits — новая функция на каждый рендер; перемеряем по key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key, max])
}
