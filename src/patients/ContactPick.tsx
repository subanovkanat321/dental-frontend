import { useState } from 'react'

import { HelpHint } from '../help/HelpHint'
import { matches } from '../lib/useMedia'
import { COPY_HINT, nameFromText } from '../schedule/contactText'
import { contactsSupported, selectContact } from './contactButton'

/**
 * Номер пациента — не набирать руками: «📇 Из контактов телефона» (Contact Picker API — Android Chrome и PWA)
 * или, где записной книжки нет (iPhone, Telegram, компьютер), «📋 Вставить номер» из буфера обмена с
 * подсказкой, как скопировать номер и как прислать контакт боту. Один компонент на все места, где заводят
 * пациента: поиск и «Новый пациент» в «Новой записи», форма «Пациенты → ＋ Новый».
 *
 * onContact получает имя (может быть пустым) и сырой текст с номером; разбирает номер сам (phoneFromText)
 * и возвращает false, если номера в тексте нет.
 */
export function ContactPick({ onContact, picker = true }: {
  onContact: (name: string, raw: string) => boolean | Promise<boolean>
  /** false — у поля номера уже есть круглая кнопка «Выбрать из контактов»: ссылку записной книжки не дублируем */
  picker?: boolean
}) {
  const [hint, setHint] = useState('')

  // На iPhone система сама покажет пузырёк «Вставить» — разрешение на один раз
  const pasteNumber = async () => {
    setHint('')
    let text: string
    try {
      if (!navigator.clipboard?.readText) throw new Error('no clipboard')
      text = await navigator.clipboard.readText()
    } catch {
      setHint(COPY_HINT)
      return
    }
    if (!(await onContact(nameFromText(text), text))) setHint(`В буфере нет номера. ${COPY_HINT}`)
  }

  if (contactsSupported()) {
    return picker ? <button type="button" className="link contact-pick" onClick={() => void selectContact(onContact)}>📇 Из контактов телефона</button> : null
  }
  return (
    <div className="paste-number">
      <button type="button" className="link" onClick={() => void pasteNumber()}>📋 Вставить номер</button>
      {/* Как скопировать номер — в «?», а не тремя строками под кнопкой (UX-аудит 2026-11-20) */}
      {!hint && matches('(pointer: coarse)') && (
        <HelpHint title="Как вставить номер">В Контактах удерживайте номер → «Скопировать». Ещё удобнее: Контакты → «Поделиться контактом» → бот Tish.</HelpHint>
      )}
      {hint && <p className="hint small" role="status">{hint}</p>}
    </div>
  )
}
