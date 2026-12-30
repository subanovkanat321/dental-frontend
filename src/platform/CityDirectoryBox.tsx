import { useState, type FormEvent } from 'react'

import {
  draftOf, KIND_LABEL, ratingText, usePlatformDirectory, useSaveDirectoryEntry,
  type CityDraft, type CityEntry, type CityKind,
} from '../citydir/api'
import { Fold } from '../layout/Fold'
import { Loading } from '../layout/Loading'
import '../citydir/citydir.css'
import '../switch.css'
import { DirectoryImportForm } from './DirectoryImportForm'

const KINDS: CityKind[] = ['SHOP', 'LAB', 'INSTRUMENTS', 'MATERIALS']

type Branch = { address: string; district: string; hours: string; phones: string; sourceUrl: string }
type Form = Omit<CityDraft, 'branches' | 'rating' | 'reviews'> & { rating: string; reviews: string; branches: Branch[] }

const EMPTY_BRANCH: Branch = { address: '', district: '', hours: '', phones: '', sourceUrl: '' }

function toForm(e?: CityEntry): Form {
  const d = e ? draftOf(e) : null
  return {
    city: d?.city ?? 'Бишкек', kinds: d?.kinds ?? [], name: d?.name ?? '', what: d?.what ?? '', site: d?.site ?? '',
    rating: d?.rating != null ? String(d.rating).replace('.', ',') : '', reviews: d?.reviews != null ? String(d.reviews) : '',
    delivery: d?.delivery ?? false, wholesale: d?.wholesale ?? false, clinicLab: d?.clinicLab ?? false, note: d?.note ?? '',
    active: d?.active ?? true, onSite: d?.onSite ?? false,
    branches: e?.branches.length
      ? e.branches.map((b) => ({ address: b.address, district: b.district ?? '', hours: b.hours ?? '', phones: b.phones.join(', '), sourceUrl: b.sourceUrl ?? '' }))
      : [{ ...EMPTY_BRANCH }],
  }
}

function toDraft(f: Form): CityDraft {
  return {
    ...f,
    rating: f.rating.trim() ? Number(f.rating.replace(',', '.')) : undefined,
    reviews: f.reviews.trim() ? Number(f.reviews) : undefined,
    branches: f.branches.map((b) => ({ ...b, phones: b.phones.split(/[,;]/).map((p) => p.trim()).filter(Boolean) })),
  }
}

/**
 * «Платформа → Настройки → Справочник»: команда Tish ведёт общий список складов и лабораторий по городам, который клиники
 * берут к себе («🏙 Справочник города» в «Складе» и «Лаборатории» — клиника видит свой город). Список, «Изменить»,
 * «Скрыть»/«Показать», «＋ Запись» и «Загрузить список» (таблица из 2ГИС). Грузится, только когда раскрыли.
 */
export function CityDirectoryBox() {
  const [open, setOpen] = useState(false)
  const list = usePlatformDirectory(open)
  const save = useSaveDirectoryEntry()
  const [editing, setEditing] = useState<CityEntry | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const hidden = (list.data ?? []).filter((e) => !e.active).length
  const byCity = new Map<string, number>()
  for (const e of list.data ?? []) byCity.set(e.city, (byCity.get(e.city) ?? 0) + 1)
  const meta = list.data
    ? `${[...byCity].map(([c, n]) => `${c} ${n}`).join(' · ') || '0'}${hidden ? ` · скрыто ${hidden}` : ''}`
    : undefined
  return (
    <section className="card-block city-admin">
      <Fold title="Справочник" label="Справочник" onToggle={setOpen} meta={meta}>
        <p className="hint">Склады и лаборатории для клиник по городам: клиника видит свой город в «Склад → Заказ» и «Лаборатории» и добавляет к себе копией. Пациентам на tish.kg/clinics видны только места с отметкой «на сайте».</p>
        {list.isPending && <Loading />}
        {list.error && <p className="error" role="alert">{list.error.message}</p>}
        {editing === 'new' && <EntryForm onDone={() => setEditing(null)} />}
        {importing && <DirectoryImportForm onClose={() => setImporting(false)} />}
        {editing !== 'new' && !importing && (
          <div className="row">
            <button type="button" className="btn" onClick={() => setEditing('new')}>＋ Запись</button>
            <button type="button" className="btn" onClick={() => setImporting(true)}>Загрузить список</button>
          </div>
        )}
        {list.data && (
          <ul className="dir-list" aria-label="Записи справочника">
            {list.data.map((e) => (
              <li key={e.id} className={editing !== 'new' && editing?.id === e.id ? 'editing' : undefined}>
                {editing !== 'new' && editing?.id === e.id ? <EntryForm entry={e} onDone={() => setEditing(null)} /> : (
                  <>
                    <span className="dir-item">
                      <strong>{e.name}</strong>{!e.active && <span className="chip small"> скрыта</span>}
                      {e.active && e.onSite && <span className="chip small"> на сайте</span>}
                      {e.active && !e.onSite && e.kinds.includes('SHOP') && <span className="chip small"> не на сайте</span>}
                      <span className="hint small">
                        {[e.city, e.kinds.map((k) => KIND_LABEL[k]).join(', '), e.branches[0]?.district, ratingText(e), e.branches.length > 1 ? `точек: ${e.branches.length}` : null]
                          .filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="dir-item-actions">
                      <button type="button" className="btn ghost small" onClick={() => setEditing(e)}>Изменить</button>
                      <button type="button" className="btn ghost small" disabled={save.isPending}
                        onClick={() => save.mutate({ id: e.id, draft: { ...draftOf(e), active: !e.active } })}>{e.active ? 'Скрыть' : 'Показать'}</button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {save.error && editing == null && <p className="error" role="alert">{save.error.message}</p>}
      </Fold>
    </section>
  )
}

function EntryForm({ entry, onDone }: { entry?: CityEntry; onDone: () => void }) {
  const [f, setF] = useState<Form>(() => toForm(entry))
  const save = useSaveDirectoryEntry()
  const set = (patch: Partial<Form>) => setF((old) => ({ ...old, ...patch }))
  const setBranch = (i: number, patch: Partial<Branch>) => set({ branches: f.branches.map((b, j) => (j === i ? { ...b, ...patch } : b)) })
  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    save.mutate({ id: entry?.id, draft: toDraft(f) }, { onSuccess: onDone })
  }
  const err = save.error?.fieldErrors ?? {}
  return (
    <form className="form city-entry-form" aria-label={entry ? `Изменить «${entry.name}»` : 'Новая запись справочника'} onSubmit={submit}>
      <label className="field"><span>Название</span><input value={f.name} required maxLength={80} onChange={(e) => set({ name: e.target.value })} /></label>
      {err.name && <p className="error">{err.name}</p>}
      <div className="field">
        <span>Что это</span>
        <div className="chips-pick" role="group" aria-label="Что это">
          {KINDS.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={f.kinds?.includes(k)}
              onClick={() => set({ kinds: f.kinds?.includes(k) ? f.kinds.filter((x) => x !== k) : [...(f.kinds ?? []), k] })}>{KIND_LABEL[k]}</button>
          ))}
        </div>
        {err.kinds && <p className="error">{err.kinds}</p>}
      </div>
      <label className="toggle-row">
        <span className="toggle-row-text">
          <strong>Показывать на tish.kg/clinics</strong>
          <span className="hint">Если название, адрес и телефон взяты у самого места: с его сайта, из Instagram или с его согласия. Из 2ГИС нельзя — их правила запрещают.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" aria-label="Показывать на tish.kg/clinics" checked={Boolean(f.onSite)} onChange={(e) => set({ onSite: e.target.checked })} />
      </label>
      <label className="field"><span>Что продают</span><input value={f.what ?? ''} maxLength={300} onChange={(e) => set({ what: e.target.value })} /></label>
      <label className="field"><span>Сайт и Instagram</span><input value={f.site ?? ''} maxLength={200} placeholder="site.kg, instagram.com/…" onChange={(e) => set({ site: e.target.value })} /></label>
      <div className="row">
        <label className="field"><span>Рейтинг 2ГИС</span><input inputMode="decimal" value={f.rating} placeholder="4,8" onChange={(e) => set({ rating: e.target.value })} /></label>
        <label className="field"><span>Отзывов</span><input inputMode="numeric" value={f.reviews} onChange={(e) => set({ reviews: e.target.value })} /></label>
      </div>
      {(err.rating || err.reviews) && <p className="error">{err.rating ?? err.reviews}</p>}
      <div className="row">
        <label className="check"><input type="checkbox" checked={Boolean(f.delivery)} onChange={(e) => set({ delivery: e.target.checked })} /> доставка</label>
        <label className="check"><input type="checkbox" checked={Boolean(f.wholesale)} onChange={(e) => set({ wholesale: e.target.checked })} /> опт</label>
        <label className="check"><input type="checkbox" checked={Boolean(f.clinicLab)} onChange={(e) => set({ clinicLab: e.target.checked })} /> клиника со своей лабораторией</label>
      </div>
      <label className="field"><span>Заметка</span><input value={f.note ?? ''} maxLength={300} placeholder="Нейтрально, без жалоб на продавцов" onChange={(e) => set({ note: e.target.value })} /></label>
      {f.branches.map((b, i) => (
        <fieldset key={i} className="city-branch-form">
          <legend>{f.branches.length > 1 ? `Точка ${i + 1}` : 'Адрес'}</legend>
          <label className="field"><span>Адрес</span><input value={b.address} required maxLength={200} onChange={(e) => setBranch(i, { address: e.target.value })} /></label>
          <div className="row">
            <label className="field"><span>Район</span><input value={b.district} maxLength={80} onChange={(e) => setBranch(i, { district: e.target.value })} /></label>
            <label className="field"><span>Часы</span><input value={b.hours} maxLength={100} placeholder="Пн–Пт 9–18" onChange={(e) => setBranch(i, { hours: e.target.value })} /></label>
          </div>
          <label className="field"><span>Телефоны через запятую</span><input value={b.phones} inputMode="tel" onChange={(e) => setBranch(i, { phones: e.target.value })} /></label>
          <label className="field"><span>Ссылка на 2ГИС</span><input value={b.sourceUrl} type="url" maxLength={300} onChange={(e) => setBranch(i, { sourceUrl: e.target.value })} /></label>
          {f.branches.length > 1 && (
            <button type="button" className="btn ghost small" onClick={() => set({ branches: f.branches.filter((_, j) => j !== i) })}>Убрать точку</button>
          )}
        </fieldset>
      ))}
      {err.branches && <p className="error">{err.branches}</p>}
      <button type="button" className="btn ghost small" onClick={() => set({ branches: [...f.branches, { ...EMPTY_BRANCH }] })}>＋ Точка</button>
      {save.error && !Object.keys(err).length && <p className="error" role="alert">{save.error.message}</p>}
      <div className="row">
        <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить</button>
        <button type="button" className="btn" onClick={onDone}>Отмена</button>
      </div>
    </form>
  )
}
