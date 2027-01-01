import { useState } from 'react'

/**
 * Поле, которое само повторяет посчитанное значение, пока его не поправили руками: форма оплаты открыта, а услугу
 * приёма поменяли с 4 000 на 8 000 — сумма в форме меняется вместе с ней (2027-01-01). Ввели своё — больше не трогаем.
 */
export function useFollowing(auto: string): [string, (value: string) => void] {
  const [value, setValue] = useState(auto)
  const [seen, setSeen] = useState(auto)
  if (auto !== seen) {
    // Посчитанное сменилось — правим состояние прямо в рендере (React перерисует сразу), без лишнего прохода эффекта
    setSeen(auto)
    if (value === seen) setValue(auto)
  }
  return [value, setValue]
}
