import { useState } from 'react'

import { ask } from '../lib/confirm'
import { usePin, usePinned } from './api'
import { MessageBody } from './RichText'
import { pinTitle } from './text'

/**
 * Закреплённое сверху канала (2026-12-22, владелец: «в группу отправим и закрепим с названиями» — обучающие видео):
 * одна строка «📌 Закреплено», по нажатию — список названий (первая строка каждого сообщения); нажали название —
 * сообщение раскрывается тут же, ролик играет на месте. Искать его в ленте не нужно: закреплённое может быть далеко
 * в истории. Закрепляет и открепляет команда Tish («⋯» у сообщения; здесь — «Открепить»).
 */
export function PinnedBar({ channelId, moderator, startOpen = false }: {
  channelId: number; moderator: boolean
  /** Сразу списком названий: пришли из «Помощь» → «Обучающие видео» */
  startOpen?: boolean
}) {
  const pinned = usePinned(channelId).data ?? []
  const pin = usePin()
  const [open, setOpen] = useState(startOpen)
  const [shown, setShown] = useState<number | null>(null)
  const first = pinned[0]
  if (!first) return null
  const only = pinned.length === 1
  if (!open) {
    return (
      <div className="community-pin">
        <button type="button" className="community-pin-line" aria-expanded="false"
          aria-label={`Закреплено: ${pinTitle(first)}${only ? '' : ` и ещё ${pinned.length - 1}`} — открыть`}
          onClick={() => { setOpen(true); setShown(only ? first.id : null) }}>
          <span aria-hidden="true">📌</span>
          <span className="community-pin-text"><b>Закреплено{only ? ':' : ` · ${pinned.length}:`}</b> {pinTitle(first)}</span>
          <span className="community-pin-go">{only ? 'Открыть' : 'Все'} ›</span>
        </button>
      </div>
    )
  }
  return (
    <section className="community-poll community-pinned" aria-label="Закреплённые сообщения">
      <div className="community-poll-foot">
        <p className="community-poll-label">📌 Закреплено · {pinned.length}</p>
        <button type="button" className="link" onClick={() => setOpen(false)}>Свернуть</button>
      </div>
      <ul className="community-pinned-list">
        {pinned.map((m) => {
          const on = shown === m.id
          return (
            <li key={m.id} className={on ? 'on' : undefined}>
              <button type="button" className="community-pinned-title" aria-expanded={on} onClick={() => setShown(on ? null : m.id)}>
                <span className="community-pin-text">{pinTitle(m)}</span>
                <span className="community-pinned-caret" aria-hidden="true">{on ? '▴' : '▾'}</span>
              </button>
              {on && (
                <div className="community-pinned-body">
                  <MessageBody text={m.text ?? ''} />
                  {moderator && (
                    <button type="button" className="link danger" disabled={pin.isPending}
                      onClick={() => {
                        void ask(`Открепить «${pinTitle(m)}»? Само сообщение останется в канале.`, { ok: 'Открепить' })
                          .then((ok) => ok && pin.mutate({ id: m.id, on: false }))
                      }}>Открепить</button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
