import { useCountUp } from '../lib/useCountUp'
import { somText } from '../lib/time'

/** Сумма в сомах, которая плавно «набегает» до значения (крупные числа «Аналитики»). */
export function AnimatedSom({ som }: { som: number }) {
  return <>{somText(useCountUp(som))}</>
}
