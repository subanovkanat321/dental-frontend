import { useState } from 'react'

import { canalCount, canalPresets, draftError, endoByDone, type CanalDraft } from './canals'
import type { ToothEndo } from './toothStates'

const empty = (name: string): CanalDraft => ({ name, mm: '', file: '', ref: '' })

/**
 * «Каналы» в редакторе зуба (V332) — рабочая длина (РДЗ) каждого канала, идея врача клиники. Свёрнут в кнопку «＋ Каналы»,
 * пока каналы не записаны и не отмечено «Пульпа удалена» / «Каналы запломбированы»; нажали — сразу типичный набор для
 * этого зуба (26 — MB, DB, P; 36 — MB, ML, D), остальные названия — чипами, своё — «＋ Свой». Число каналов — число строк.
 * Ориентир — по «＋ ориентир» (заполненный виден сразу): строка канала на телефоне — один ряд.
 *
 * Телефон: поля высокие (44px), шрифт 16px — iPhone не приближает страницу; РДЗ — цифровая клавиатура с запятой
 * (inputmode=decimal), «20,5» и «20.5» — одно и то же.
 */
export function CanalsEditor({ number, value, onChange: onDrafts, endo, onEndo, expanded }: {
  number: number
  value: CanalDraft[]
  onChange: (drafts: CanalDraft[]) => void
  /** Отметка зуба: галочки «готов» её меняют — часть каналов ещё лечим, все — запломбированы */
  endo: ToothEndo
  onEndo: (endo: ToothEndo) => void
  /** Показать блок сразу: каналы уже есть или отмечена эндодонтия */
  expanded: boolean
}) {
  const [opened, setOpened] = useState(false)
  // Строки, где врач нажал «＋ ориентир» (по номеру строки)
  const [refOpen, setRefOpen] = useState<Set<number>>(() => new Set())
  const onChange = (next: CanalDraft[]) => {
    onDrafts(next)
    if (next.some((d) => d.done) || value.some((d) => d.done)) onEndo(endoByDone(next, endo))
  }
  // «Каналы запломбированы» без галочек (записали раньше) — готовы все
  const allReady = endo === 'CANALS_FILLED' && !value.some((d) => d.done)
  const ready = (d: CanalDraft) => Boolean(d.done) || allReady
  const toggle = (i: number) => {
    const next = value.map((d, k) => ({ ...d, done: k === i ? !ready(d) : ready(d) }))
    onDrafts(next)
    onEndo(endoByDone(next, endo))
  }
  const refShown = (i: number) => refOpen.has(i) || Boolean(value[i]?.ref.trim())
  const { names, start } = canalPresets(number)
  if (!expanded && !opened && value.length === 0) {
    return (
      <button type="button" className="btn small canals-open" onClick={() => { setOpened(true); onChange(start.map(empty)) }}>
        ＋ Каналы
      </button>
    )
  }
  const used = new Set(value.map((d) => d.name.trim().toLowerCase()))
  const free = names.filter((n) => !used.has(n.toLowerCase()))
  const named = value.filter((d) => d.name.trim()).length
  const set = (i: number, patch: Partial<CanalDraft>) => onChange(value.map((d, k) => (k === i ? { ...d, ...patch } : d)))
  return (
    <fieldset className="canals-editor">
      <legend className="field-label">Рабочая длина каналов{named ? <span className="hint"> · {canalCount(named)}</span> : null}</legend>
      <div className="canal-chips" role="group" aria-label="Добавить канал">
        {value.length === 0 && start.length > 1 && (
          <button type="button" className="chip" onClick={() => onChange(start.map(empty))}>＋ {start.join(', ')}</button>
        )}
        {free.map((n) => (
          <button key={n} type="button" className="chip" aria-label={`Добавить канал ${n}`} onClick={() => onChange([...value, empty(n)])}>＋ {n}</button>
        ))}
        <button type="button" className="chip" onClick={() => onChange([...value, empty('')])}>＋ Свой</button>
      </div>
      {named > 1 && (
        <div className="canal-ready" role="group" aria-label="Какие каналы готовы">
          <span className="hint small">Готовы {value.filter((d) => d.name.trim() && ready(d)).length} из {named}</span>
          {value.map((d, i) => d.name.trim() && (
            <button key={i} type="button" className="chip" aria-pressed={ready(d)} onClick={() => toggle(i)}>
              <span aria-hidden="true">{ready(d) ? '✓ ' : ''}</span>{d.name.trim()}
            </button>
          ))}
        </div>
      )}
      {value.map((d, i) => {
        const label = d.name.trim() || `канал ${i + 1}`
        const error = draftError(d)
        return (
          <div key={i} className="canal-row" role="group" aria-label={`Канал ${label}`}>
            <input className="canal-name" aria-label="Название канала" value={d.name} maxLength={12} placeholder="Канал"
              autoCapitalize="characters" onChange={(e) => set(i, { name: e.target.value })} />
            <label className="canal-mm">
              <input inputMode="decimal" enterKeyHint="next" aria-label={`РДЗ ${label}, мм`} value={d.mm} placeholder="РДЗ" maxLength={5}
                aria-invalid={error?.startsWith('РДЗ') || undefined}
                onChange={(e) => set(i, { mm: e.target.value.replace(/[^\d.,]/g, '') })} />
              <span aria-hidden="true">мм</span>
            </label>
            <label className="canal-file">
              <span aria-hidden="true">#</span>
              <input inputMode="numeric" aria-label={`Мастер-файл ${label}, ISO`} value={d.file} placeholder="ISO" maxLength={3}
                onChange={(e) => set(i, { file: e.target.value.replace(/\D/g, '') })} />
            </label>
            <button type="button" className="chip-x" aria-label={`Убрать канал ${label}`} onClick={() => onChange(value.filter((_, k) => k !== i))}>×</button>
            {/* Ориентир свёрнут (владелец 2026-12-06: три канала занимали полэкрана телефона): «＋ ориентир» раскрывает поле;
                заполнен — видно сразу. На широком экране поле всегда в той же строке (CSS) */}
            {!refShown(i) && (
              <button type="button" className="link small canal-ref-add" aria-label={`Добавить ориентир ${label}`}
                onClick={() => setRefOpen(new Set(refOpen).add(i))}>＋ ориентир</button>
            )}
            <input className={refShown(i) ? 'canal-ref' : 'canal-ref collapsed'} aria-label={`Ориентир ${label}`} value={d.ref} maxLength={40}
              placeholder="Ориентир, напр. щёчный бугор" autoFocus={refOpen.has(i) && !d.ref} onChange={(e) => set(i, { ref: e.target.value })} />
            {error && <p className="error small canal-error" role="alert">{error}</p>}
          </div>
        )
      })}
    </fieldset>
  )
}
