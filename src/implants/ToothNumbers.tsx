import { LOWER_ARCH, UPPER_ARCH } from '../medical/implants'

/**
 * Зубы номерами, как их видит врач: сверху 18…28, снизу 48…38; на телефоне — по восемь в ряд, под палец. Только постоянные: имплант
 * ставят на их место. Где имплант уже записан — номер серый.
 */
export function ToothNumbers({ value, taken, onToggle }: { value: readonly number[]; taken: readonly number[]; onToggle: (tooth: number) => void }) {
  const jaw = (label: string, teeth: number[]) => (
    <div className="implant-jaw" role="group" aria-label={label}>
      {teeth.map((n) => (
        <button key={n} type="button" className="num" aria-pressed={value.includes(n)} disabled={taken.includes(n) && !value.includes(n)}
          aria-label={`Зуб ${n}`} title={taken.includes(n) ? 'Имплант уже записан' : undefined} onClick={() => onToggle(n)}>{n}</button>
      ))}
    </div>
  )
  return (
    <div className="implant-teeth" role="group" aria-label="Зубы">
      {jaw('Верхняя челюсть', UPPER_ARCH)}
      {jaw('Нижняя челюсть', LOWER_ARCH)}
    </div>
  )
}
