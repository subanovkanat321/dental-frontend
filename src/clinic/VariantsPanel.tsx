import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { SaveBar } from '../layout/SaveBar'
import { useDirty } from '../lib/unsaved'
import { useClose } from '../lib/useClose'
import { durationError } from './services'
import { useRefreshServices } from './useRefreshServices'
import './variants.css'

type Service = Schemas['ServiceTypeView']
type Row = { key: string; id?: number; label: string; minutes: string; price: string }

const MAX = 12

/** Готовые подписи: самые частые «от чего зависит цена». */
const PRESETS: [string, string[]][] = [
  ['По числу каналов', ['1 канал', '2 канала', '3 канала', '4 канала']],
  ['По сложности', ['простой', 'средний', 'сложный']],
]

const rowOf = (s: Service, label: string): Row => ({
  key: String(s.id), id: s.id, label, minutes: String(s.durationMinutes), price: s.priceSom == null ? '' : String(s.priceSom),
})

/**
 * «Варианты услуги» (владелец 2026-12-23): одна услуга, а разной сложности или количества — «Лечение каналов»: 1 канал,
 * 2 канала… Подпись варианта — любая, у каждого своя цена и время. В прайсе и при выборе — одна строка. Сохранили —
 * сервер складывает полные названия сам; прошлые приёмы и планы не меняются. Остался один вариант — обычная услуга.
 *
 * @param labels подписи для первого сбора («Лечение каналов (1)» → «1 канал»); нет — свои подписи вариантов
 */
export function VariantsPanel({ base, items, labels, onClose, onService }: {
  base: string
  items: Service[]
  labels?: string[]
  onClose: () => void
  /** Карточка отдельного варианта: материалы, памятка, гарантия */
  onService: (id: number) => void
}) {
  const close = useClose(onClose)
  const refresh = useRefreshServices()
  const [form, setForm] = useState(() => ({ name: base, rows: items.map((s, i) => rowOf(s, labels?.[i] ?? s.variant ?? '')) }))
  const { dirty, commit } = useDirty(form)
  const fresh = useRef(0)
  const save = useMutation<Service[], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/service-types/variants', {
      body: {
        name: form.name.trim(),
        items: form.rows.map((r) => ({
          id: r.id, label: r.label.trim(), durationMinutes: Number(r.minutes), priceSom: r.price === '' ? undefined : Number(r.price),
        })),
        removed: items.filter((s) => !form.rows.some((r) => r.id === s.id)).map((s) => s.id),
      },
    })),
    onSuccess: () => { commit(); refresh(); onClose() },
  })
  const change = (next: Partial<typeof form>) => { save.reset(); setForm((f) => ({ ...f, ...next })) }
  const set = (key: string, part: Partial<Row>) => change({ rows: form.rows.map((r) => (r.key === key ? { ...r, ...part } : r)) })
  const blank = (label = ''): Row => {
    const last = form.rows.at(-1)
    fresh.current += 1
    return { key: `new${fresh.current}`, label, minutes: last?.minutes ?? '60', price: '' }
  }
  const preset = (names: string[]) => change({ rows: names.map((label, i) => (form.rows[i] ? { ...form.rows[i], label } : blank(label))) })
  const removed = items.filter((s) => !form.rows.some((r) => r.id === s.id))
  const saved = form.rows.filter((r) => r.id != null)
  const minutesProblem = form.rows.map((r) => durationError(r.minutes)).find(Boolean)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!minutesProblem) save.mutate()
  }

  return (
    <aside className="panel" aria-label="Варианты услуги">
      <header className="panel-head">
        <div>
          <h2>{base}</h2>
          <span className="hint">Одна услуга, а цена и время — у каждого варианта свои</span>
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>Название</span>
          <input value={form.name} required maxLength={90} onChange={(e) => change({ name: e.target.value })} />
        </label>
        {form.rows.length < 2 && removed.length === 0 && (
          <div className="service-chips" role="group" aria-label="Готовые варианты">
            {PRESETS.map(([title, names]) => <button key={title} type="button" className="chip" onClick={() => preset(names)}>{title}</button>)}
          </div>
        )}
        <ul className="variant-rows" aria-label="Варианты">
          {form.rows.map((r, i) => (
            <li key={r.key}>
              <label className="field variant-label"><span>Вариант</span>
                <input value={r.label} required={form.rows.length > 1} maxLength={40} placeholder={i ? 'Например: сложный' : 'Например: простой'}
                  onChange={(e) => set(r.key, { label: e.target.value })} />
              </label>
              <label className="field"><span>Минут</span>
                <input type="number" min={15} max={240} step={5} required inputMode="numeric" value={r.minutes}
                  onChange={(e) => set(r.key, { minutes: e.target.value })} />
              </label>
              <label className="field"><span>Цена «от», сом</span>
                <input type="number" min={0} inputMode="numeric" placeholder="Нет" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} />
              </label>
              <button type="button" className="btn ghost" aria-label={`Убрать вариант: ${r.label || i + 1}`}
                disabled={form.rows.length === 1 || (r.id != null && saved.length === 1)}
                onClick={() => change({ rows: form.rows.filter((x) => x.key !== r.key) })}>✕</button>
            </li>
          ))}
        </ul>
        {form.rows.length < MAX && (
          <div><button type="button" className="btn" onClick={() => change({ rows: [...form.rows, blank()] })}>＋ Добавить вариант</button></div>
        )}
        {removed.length > 0 && (
          <p className="hint small" role="note">Уйдут из прайса: {removed.map((s) => s.variant ?? s.name).join(', ')}. Прошлые приёмы останутся как были.</p>
        )}
        {form.rows.length === 1 && removed.length > 0 && <p className="hint small" role="note">Остался один вариант — это снова обычная услуга.</p>}
        {minutesProblem && <p className="error" role="alert">{minutesProblem}</p>}
        <SaveBar dirty={dirty || Boolean(labels)} saving={save.isPending} saved={save.isSuccess} savedText="Варианты сохранены"
          error={save.error && (Object.values(save.error.fieldErrors)[0] ?? save.error.message)} />
      </form>
      {items.some((s) => s.variantOf) && (
        <section className="variant-more" aria-label="Подробнее о варианте">
          <p className="hint small">Материалы, памятка, гарантия и профосмотр — в карточке варианта:</p>
          <div className="variant-links">
            {items.map((s) => <button key={s.id} type="button" className="link" onClick={() => onService(s.id)}>{s.variant ?? s.name}</button>)}
          </div>
        </section>
      )}
    </aside>
  )
}
