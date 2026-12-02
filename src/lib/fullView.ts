import { useState } from 'react'

/**
 * «На весь экран» для карточки приёма и «Сводки дня» на компьютере. Выбор запоминается на этом
 * устройстве (удобство одного человека, не данные): развернули однажды — так и открывается. Нет
 * доступа к localStorage (приватное окно) — просто не запоминаем. `byDefault` — что показать, пока
 * человек ни разу не выбирал.
 */
export function useFullView(key: string, byDefault: () => boolean = () => false): [boolean, () => void] {
  const [full, setFull] = useState(() => {
    try {
      const saved = localStorage.getItem(`tish.full.${key}`)
      // Ещё не выбирали на этом устройстве — значение по умолчанию (меню: свёрнуто на узком ноутбуке)
      return saved == null ? byDefault() : saved === '1'
    }
    catch {
      return byDefault()
    }
  })
  const toggle = () => setFull((was) => {
    try {
      localStorage.setItem(`tish.full.${key}`, was ? '0' : '1')
    }
    catch {
      // не запомнили — не страшно
    }
    return !was
  })
  return [full, toggle]
}

/**
 * Карточка приёма на компьютере (2026-11-24, владелец: «сразу большая, а сейчас то маленькая, то большая — непонятно»):
 * открывается окном посередине, всегда. ⤡ сворачивает только эту открытую карточку в колонку справа (`.panel-side`:
 * расписание рядом, можно щёлкать другие приёмы) и не запоминается — следующая снова окном. Карточка пациента с
 * 2026-12-02 сворачиваться перестала (все карточки — модалкой, layout/PanelModal.tsx). Карточка монтируется заново на
 * каждый приём (key), поэтому обычного состояния достаточно.
 */
export function useBigByDefault(): [boolean, () => void] {
  const [full, setFull] = useState(true)
  return [full, () => setFull((was) => !was)]
}
