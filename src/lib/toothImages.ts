const FILES = import.meta.glob<string>('../assets/teeth/[ul][1-8].webp', { eager: true, import: 'default' })

/** Сколько пустого места в картинке за жевательным краем, доля высоты: по нему зубы встают на одну линию, как во рту. */
const EDGE = {
  u: [.016, .063, .035, .083, .102, .125, .139, .16],
  l: [.076, .063, .023, .083, .104, .125, .146, .16],
}

/**
 * Настоящий зуб по номеру FDI: картинка, пустое место за краем и зеркало. Нарисованы для правой стороны пациента
 * (18…11, 48…41), левая — отражением. Общее для «Зуб по номеру» атласа и формулы заказа в лабораторию.
 */
export function toothImage(code: number) {
  const quadrant = Math.floor(code / 10)
  const jaw = quadrant <= 2 ? 'u' as const : 'l' as const
  return { src: FILES[`../assets/teeth/${jaw}${code % 10}.webp`], edge: EDGE[jaw][code % 10 - 1], upper: jaw === 'u', mirror: quadrant === 2 || quadrant === 3 }
}
