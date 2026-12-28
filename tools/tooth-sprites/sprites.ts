/**
 * Картинки зубов карты и листа плана: рисует three.js, забирает scripts/tooth-sprites.mjs (window.sprites). На экраны с зубами
 * three.js не грузится — там готовые картинки. ?only=side или ?only=top — одна половина (быстрее, когда подбираешь вид).
 */
import { studio } from './look'
import { drawSide } from './side'
import { drawTop } from './top'

/** Во сколько раз рисуем крупнее клетки: скрипт уменьшит со сглаживанием. */
const SS = 3

async function main() {
  const look = studio(document.getElementById('gl') as HTMLCanvasElement)
  const only = new URLSearchParams(location.search).get('only')
  window.sprites = {
    side: only === 'top' ? null : await drawSide(look, SS),
    top: only === 'side' ? null : drawTop(look, SS),
  }
}

declare global {
  interface Window {
    sprites?: { side: Awaited<ReturnType<typeof drawSide>> | null; top: ReturnType<typeof drawTop> | null }
    spritesError?: string
  }
}

main().catch((e) => { window.spritesError = String(e instanceof Error ? e.stack : e) })
