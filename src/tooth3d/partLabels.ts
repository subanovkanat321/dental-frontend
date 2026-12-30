import type { ToothPartLabel } from './scene'

/**
 * Подписи частей зуба (каждый кадр, без React): точка на зубе, линия к краю экрана и текст у края — так влезает и на
 * узком телефоне, где сбоку от зуба места нет.
 */
export function drawLabels(layer: HTMLDivElement, labels: readonly ToothPartLabel[]) {
  const w = layer.clientWidth, h = layer.clientHeight
  const seen = new Set<string>()
  for (const l of labels) {
    seen.add(l.key)
    let el = layer.querySelector<HTMLDivElement>(`[data-part="${l.key}"]`)
    if (!el) {
      el = document.createElement('div')
      el.dataset.part = l.key
      el.className = 'tooth3d-label'
      el.append(document.createElement('i'), document.createElement('b'), document.createElement('span'))
      layer.append(el)
    }
    const [line, dot, text] = el.children as unknown as [HTMLElement, HTMLElement, HTMLElement]
    if (text.textContent !== l.text) text.textContent = l.text
    const x = l.x * w, y = l.y * h
    const right = l.side === 'right'
    text.style.maxWidth = `${Math.max(90, Math.min(180, w * 0.45))}px`
    const tw = text.offsetWidth
    // Текст у края; линия — от точки до текста. Точка у самого края (широкий зуб на узком экране) — текст над ней,
    // без линии: тёмные буквы не ложатся на кольцо точки
    const tx = right ? w - 6 - tw : 6
    const lineFrom = right ? x : tx + tw
    const lineTo = right ? tx : x
    const tight = lineTo - lineFrom < 10
    // Только visibility: у display:none ширина текста — 0, и подпись мигала бы кадр через кадр
    el.style.visibility = y < 8 || y > h - 8 ? 'hidden' : ''
    el.dataset.side = l.side
    dot.style.transform = `translate(${x}px, ${y}px)`
    line.style.transform = `translate(${lineFrom}px, ${y}px)`
    line.style.width = `${tight ? 0 : lineTo - lineFrom}px`
    text.style.transform = `translate(${tx}px, ${y}px) translateY(${tight ? '-135%' : '-50%'})`
  }
  for (const el of [...layer.children] as HTMLElement[]) if (!seen.has(el.dataset.part ?? '')) el.remove()
}
