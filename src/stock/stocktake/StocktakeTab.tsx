import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { Loading } from '../../layout/Loading'
import { Select } from '../../layout/Select'
import { isAssistant } from '../../lib/roles'
import { rowOpen } from '../../lib/rowClick'
import { shortDate, somText } from '../../lib/time'
import { LIST_KEY, sheetKey, type Sheet, type Stocktake } from './api'
import { ownerChoices } from './owners'
import { CountBar } from './parts'
import { StocktakeDocument } from './StocktakeDocument'
import { ofPositions, scopeTitle } from './text'
import './stocktake.css'

type Me = Schemas['BookingViewsMe']
type Kind = '' | 'MATERIAL' | 'GOODS'

/**
 * «Склад → Инвентаризация» (V540): пересчёт склада документом. Сверху — незавершённые (продолжить можно с любого
 * устройства: черновик хранит сервер), форма «Новая инвентаризация» и история проведённых. Открытый документ — на месте
 * списка: лист пересчёта (черновик) или проведённая ведомость.
 */
export function StocktakeTab({ me }: { me: Me }) {
  const [open, setOpen] = useState<number | null>(null)
  if (open != null) return <StocktakeDocument key={open} id={open} me={me} onClose={() => setOpen(null)} />
  return <StocktakeList me={me} onOpen={setOpen} />
}

function StocktakeList({ me, onOpen }: { me: Me; onOpen: (id: number) => void }) {
  const client = useQueryClient()
  const money = !isAssistant(me)
  const owners = ownerChoices(me)
  const [kind, setKind] = useState<Kind>('')
  const [owner, setOwner] = useState(owners[0]?.value ?? '')
  const list = useQuery({ queryKey: LIST_KEY, queryFn: () => unwrap(api.GET('/api/stocktakes')) })
  const start = useMutation<Sheet, ApiError, void>({
    mutationFn: () => {
      const choice = owners.find((o) => o.value === owner)
      return unwrap(api.POST('/api/stocktakes', { body: { owner: choice?.owner ?? 'ALL', doctorId: choice?.doctorId, kind: kind || undefined } }))
    },
    onSuccess: (sheet) => {
      // Лист уже в ответе — открываем без второго запроса
      client.setQueryData(sheetKey(sheet.stocktake.id), sheet)
      void client.invalidateQueries({ queryKey: LIST_KEY })
      onOpen(sheet.stocktake.id)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    start.mutate()
  }
  const all = list.data ?? []
  const drafts = all.filter((s) => s.status === 'DRAFT')
  const done = all.filter((s) => s.status === 'DONE')
  // 409: позиции уже считают в другой инвентаризации — если она видна сотруднику, сервер называет её номер
  const busyId = start.error?.code === 'stocktake-busy' && typeof start.error.problem.stocktakeId === 'number' ? start.error.problem.stocktakeId : null
  const startError = start.error && (start.error.fieldErrors.kind ?? start.error.fieldErrors.owner ?? start.error.fieldErrors.doctorId ?? start.error.message)

  return (
    <section className="card-block stocktake" aria-label="Инвентаризация">
      <h2>Инвентаризация склада</h2>
      <p className="hint stocktake-lead">Tish запомнит остатки на начало, вы впишете, сколько насчитали на полках, — и после
        «Провести» расхождения станут поправками остатков. Черновик сохраняется сам: считать можно частями и с телефона.</p>

      {drafts.length > 0 && (
        <ul className="stocktake-drafts" aria-label="Незавершённые инвентаризации">
          {drafts.map((d) => <DraftRow key={d.id} draft={d} onOpen={onOpen} />)}
        </ul>
      )}

      <form className="stocktake-start" aria-label="Новая инвентаризация" onSubmit={submit}>
        <h3>Новая инвентаризация</h3>
        <div className="stocktake-start-fields">
          <div className="segments" role="group" aria-label="Что считаем">
            <button type="button" aria-pressed={kind === ''} onClick={() => setKind('')}>Всё</button>
            <button type="button" aria-pressed={kind === 'MATERIAL'} onClick={() => setKind('MATERIAL')}>Материалы</button>
            <button type="button" aria-pressed={kind === 'GOODS'} onClick={() => setKind('GOODS')}>Товары</button>
          </div>
          {owners.length > 1 && (
            <label className="stocktake-field">
              <span>Чей склад</span>
              <Select aria-label="Чей склад" value={owner} onChange={(e) => setOwner(e.target.value)}>
                {owners.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </label>
          )}
          {/* Главная кнопка экрана — «Продолжить» у черновика; нет черновиков — «Начать» */}
          <button type="submit" className={drafts.length ? 'btn' : 'btn primary'} disabled={start.isPending}>Начать</button>
        </div>
        {startError && (
          <div className="error" role="alert">
            <p>{startError}</p>
            {busyId != null && <button type="button" className="btn small" onClick={() => onOpen(busyId)}>Открыть её</button>}
          </div>
        )}
      </form>

      <h3>История</h3>
      {list.isPending ? <Loading />
        : list.error ? <p className="error" role="alert">{list.error.message}</p>
          : !done.length ? (
            <EmptyState compact title={drafts.length ? 'Проведённых инвентаризаций пока нет' : 'Инвентаризаций пока не было'}>
              Проведённые инвентаризации появятся здесь: дата, кто провёл, сколько позиций и расхождение в сомах.
            </EmptyState>
          ) : (
            <table className="table stocktake-history" aria-label="Проведённые инвентаризации">
              <thead>
                <tr>
                  <th>Проведена</th><th>Что считали</th><th>Кто провёл</th><th className="r">Позиций</th><th className="r">Расхождений</th>
                  {money && <th className="r">Недостача</th>}{money && <th className="r">Излишек</th>}
                </tr>
              </thead>
              <tbody>
                {done.map((s) => (
                  <tr key={s.id} {...rowOpen(() => onOpen(s.id))}>
                    <td className="nowrap">
                      <button type="button" className="row-link" aria-label={`Открыть инвентаризацию от ${shortDate(s.postedAt ?? s.startedAt)}`}
                        onClick={() => onOpen(s.id)}>{shortDate(s.postedAt ?? s.startedAt)}</button>
                    </td>
                    <td>{scopeTitle(s)}</td>
                    <td className="hint">{s.postedBy ?? ''}</td>
                    <td className="r nowrap num">{s.totals.counted === s.totals.total ? s.totals.total : `${s.totals.counted} из ${s.totals.total}`}</td>
                    <td className="r nowrap num">{s.totals.diffs || <span className="hint">нет</span>}</td>
                    {money && <td className={`r nowrap num ${s.totals.shortageSom ? 'tone-bad' : 'hint'}`}>{s.totals.shortageSom ? somText(s.totals.shortageSom) : '—'}</td>}
                    {money && <td className={`r nowrap num ${s.totals.surplusSom ? 'tone-ok' : 'hint'}`}>{s.totals.surplusSom ? somText(s.totals.surplusSom) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </section>
  )
}

/** Незавершённая инвентаризация: что считают, кто начал, сколько посчитано — и «Продолжить». */
function DraftRow({ draft: d, onOpen }: { draft: Stocktake; onOpen: (id: number) => void }) {
  const t = d.totals
  return (
    <li className="stocktake-draft">
      <div className="stocktake-draft-text">
        <b>Идёт: {scopeTitle(d)}</b>
        <span className="hint small">начал(а) {d.startedBy} · {shortDate(d.startedAt, true)}</span>
      </div>
      <button type="button" className="btn primary" aria-label={`Продолжить: ${scopeTitle(d)}`} onClick={() => onOpen(d.id)}>Продолжить</button>
      <CountBar counted={t.counted} total={t.total} />
      <span className="small stocktake-draft-count">
        Посчитано <span className="num">{t.counted} из {t.total}</span>
        {t.diffs > 0 && ` · расхождений: ${t.diffs}`}
        {t.changed > 0 && <span className="tone-wait"> · остаток изменился у {t.changed} {ofPositions(t.changed)}</span>}
      </span>
    </li>
  )
}
