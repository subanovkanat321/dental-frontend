import type { ChangeEvent } from 'react'

import { usePhonePick } from '../lib/phonePick'

/**
 * Выбор фото — один на все места, где грузят фото (2026-12-09, владелец со скриншота iPhone: «системный поменяй» — голая
 * кнопка открывала меню iOS по-английски «Photo Library / Take Photo / Choose Files»).
 *
 * Телефон — две свои кнопки по-русски:
 * - «📷 Снять» — `capture="environment"`: Safari и Android сразу открывают заднюю камеру, без системного меню;
 * - «🖼 Из галереи / файлов» — обычный input: меню выбора (галерея, файлы) рисует сама система на языке телефона —
 *   перевести меню iOS сайт не может, атрибута «сразу галерея» в браузерах нет.
 * Компьютер — «📎 …» и подпись про перетаскивание (`dropHint`; само перетаскивание — у блока вокруг).
 *
 * Input скрыт (`sr-only`), но доступен по подписи — для экранного диктора и тестов (`getByLabelText`). Тот же файл можно
 * выбрать снова: значение сбрасываем сразу, список файлов уже скопирован.
 */
export function PhotoPick({ label, cameraLabel, accept, multiple = true, button, dropHint, onFiles }: {
  /** Подпись input «из галереи / файлов» (и единственного на компьютере) */
  label: string
  /** Подпись input камеры */
  cameraLabel: string
  /** Что принимает «из галереи / файлов» (камера — всегда `image/*`) */
  accept: string
  multiple?: boolean
  /** Кнопка на компьютере, без «📎» */
  button: string
  /** На компьютере рядом: «или перетащите … сюда» */
  dropHint?: string
  onFiles: (files: File[]) => void
}) {
  const phone = usePhonePick()
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length) onFiles(files)
  }
  if (phone) {
    return (
      <div className="upload-pick touch photo-pick">
        <label className="btn primary">
          📷 Снять
          <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label={cameraLabel} onChange={pick} />
        </label>
        <label className="btn">
          🖼 Из галереи / файлов
          <input type="file" accept={accept} multiple={multiple} className="sr-only" aria-label={label} onChange={pick} />
        </label>
      </div>
    )
  }
  return (
    <div className="upload-pick photo-pick">
      <label className="btn primary">
        📎 {button}
        <input type="file" accept={accept} multiple={multiple} className="sr-only" aria-label={label} onChange={pick} />
      </label>
      {dropHint && <span className="hint small">{dropHint}</span>}
    </div>
  )
}
