import { useEffect, useRef } from 'react'

import { useBack } from './back'
import { telegram } from './telegram'

/**
 * Главная кнопка экрана — своя, прилипшая к низу экрана, и в Telegram, и в браузере.
 * Раньше в Telegram была его MainButton, но её рисует сам Telegram: в части приложений она не
 * появлялась или пропадала (например, когда открывалась клавиатура) — и записаться было нечем.
 * Своя кнопка видна всегда; MainButton Telegram на всякий случай прячем.
 */
export function MainButton({ text, onClick, busy = false }: { text: string; onClick: () => void; busy?: boolean }) {
  const handler = useRef(onClick)
  useEffect(() => {
    handler.current = onClick
  })
  useEffect(() => {
    telegram()?.MainButton?.hide()
  }, [])
  return (
    <div className="main-button-bar">
      <button type="button" className="btn primary" disabled={busy} onClick={() => handler.current()}>{text}</button>
    </div>
  )
}

/**
 * Шаг назад экрана пациента — в общей стопке (lib/back): его делают стрелка Telegram, системная кнопка Android в Telegram и свайп
 * от края на iPhone; null — назад некуда. history — шаг внутри экрана, которого нет в адресе (мастер записи: 3-й шаг → 2-й): он
 * кладёт свою запись в историю, и «Назад» браузера и телефона тоже возвращает на шаг, а не бросает запись.
 */
export function BackButton({ onBack, history = false }: { onBack: (() => void) | null; history?: boolean }) {
  useBack(onBack, { url: !history })
  return null
}
