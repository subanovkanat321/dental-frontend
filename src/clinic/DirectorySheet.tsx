import { useState, type ReactNode } from 'react'

import { ask } from '../lib/confirm'
import { Loading } from '../layout/Loading'
import { Sheet } from '../lab/LabOrderDialog'
import { DirectoryEntryHint, type DirectoryEntry } from './DirectoryEntryForm'
import { CITY_BUTTON } from '../citydir/api'
import '../citydir/citydir.css'

/**
 * Лист справочника — «Лаборатории» и «Поставщики» одинаково: строка-подсказка вверху (всегда — зачем этот список),
 * записи «название / телефон · WhatsApp … · заметка» с «Изменить» и «Убрать», «＋ …»; закрыть — ✕ в шапке.
 * Список пуст — сразу форма (лишнее нажатие ни к чему), «Отмена» тогда закрывает лист.
 */
export function DirectorySheet<T extends DirectoryEntry>({ title, intro, items, pending, addText, archive, form, onClose, onCity, startNew, extra, note }: {
  title: string
  intro: string
  items: T[] | undefined
  pending: boolean
  /** «＋ Лаборатория» */
  addText: string
  /** «Убрать»: что останется (в вопросе) и действие; null — убирать нельзя (нет прав) */
  archive: { keeps: string; run: (id: number) => void; error: Error | null } | null
  /** Форма записи: entry — правка, без него — новая */
  form: (entry: T | undefined, done: () => void, cancel: () => void) => ReactNode
  onClose: () => void
  /** «🏙 Справочник города» (CityDirectory): пустой список — подсказка взять оттуда, иначе ссылка под списком */
  onCity?: () => void
  /** Открыть сразу с формой новой записи («Не нашли своего? Добавьте вручную») */
  startNew?: boolean
  /** Ещё одна кнопка у записи: «Ссылка на наряды» лаборатории */
  extra?: (entry: T) => ReactNode
  /** Строка под номером: «наряды приходят в Telegram» у лаборатории */
  note?: (entry: T) => ReactNode
}) {
  const [editing, setEditing] = useState<T | 'new' | null>(startNew ? 'new' : null)
  const empty = items?.length === 0
  const adding = editing === 'new' || (empty && editing == null)
  const done = () => setEditing(null)
  return (
    <Sheet title={title} onClose={onClose} onSubmit={(e) => e.preventDefault()} className="lab-directory">
      <p className="hint">{intro}</p>
      {pending && <Loading />}
      {onCity && empty && editing == null && (
        <p className="city-hint">Список пуст. <button type="button" className="city-link" onClick={onCity}>Возьмите из справочника города</button></p>
      )}
      {!empty && items && (
        <ul className="dir-list">
          {items.map((it) => (
            <li key={it.id} className={editing !== 'new' && editing?.id === it.id ? 'editing' : undefined}>
              {editing !== 'new' && editing?.id === it.id ? form(it, done, done) : (
                <>
                  <span className="dir-item">
                    <strong>{it.name}</strong>
                    <DirectoryEntryHint entry={it} />
                    {note?.(it)}
                  </span>
                  <span className="dir-item-actions">
                    {extra?.(it)}
                    <button type="button" className="btn ghost small" onClick={() => setEditing(it)}>Изменить</button>
                    {archive && (
                      <button type="button" className="btn ghost small" onClick={async () => {
                        if (await ask(`Убрать «${it.name}» из списка? ${archive.keeps}`, { ok: 'Убрать' })) archive.run(it.id)
                      }}>Убрать</button>
                    )}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding
        ? form(undefined, done, () => (empty && editing == null ? onClose() : done()))
        : items && editing == null && <button type="button" className="btn dir-add" onClick={() => setEditing('new')}>{addText}</button>}
      {onCity && !empty && items && editing == null && (
        <button type="button" className="btn ghost dir-add" onClick={onCity}>{CITY_BUTTON}</button>
      )}
      {archive?.error && <p className="error" role="alert">{archive.error.message}</p>}
    </Sheet>
  )
}
