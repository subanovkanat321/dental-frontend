import { notifyManager, useMutation, useQueryClient } from '@tanstack/react-query'
import { memo, useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { ask } from '../../lib/confirm'
import { isAssistant } from '../../lib/roles'
import { shortDate, somText } from '../../lib/time'
import { fetchSheet, LIST_KEY, MAX_ACTUAL, sheetKey, withSaved, type Line, type PostedNotice, type Sheet } from './api'
import { CountBar, TotalTiles } from './parts'
import { changedAfterStart, diffText, diffTone, ofPositions, parseFact, scopeTitle } from './text'
import { useAutosave } from './useAutosave'
import { useUnsaved } from '../../lib/unsaved'

type Me = Schemas['BookingViewsMe']
type Filter = 'all' | 'todo' | 'diff' | 'changed'
type Stat = { line: Line; text: string; fact: number | null | 'bad' }

const isDiff = (s: Stat) => typeof s.fact === 'number' && !s.line.gone && s.fact !== s.line.expected
const MATCH: Record<Filter, (s: Stat) => boolean> = {
  all: () => true,
  todo: (s) => s.fact === null,
  diff: isDiff,
  changed: (s) => changedAfterStart(s.line),
}
const EMPTY: Record<Filter, string> = {
  all: 'Ничего не нашли', todo: 'Все позиции посчитаны', diff: 'Расхождений нет', changed: 'Остатки с начала не менялись',
}

/**
 * После того как новый лист дошёл до экрана: React Query сообщает о нём отложенно (таймером), а setState рисует раньше.
 * Без этого набранное убиралось, пока на экране ещё прежний лист, — поле и счётчик на миг откатывались назад.
 */
const afterSheet = (run: () => void) => notifyManager.schedule(run)

/** Что перечитать после проведения — остатки изменились: склад, история позиций, «Заказ», «Расходы на склад». */
const STOCK_QUERIES = ['supplies', 'supply-history', 'purchases', 'spending'] as const

/**
 * Лист пересчёта — черновик инвентаризации: у позиции «в учёте» (остаток на начало) и поле «Факт». Сохраняется сам
 * (через паузу после ввода, при сворачивании и закрытии): черновик хранит сервер, продолжить можно с другого устройства.
 * Остатки не меняются, пока не нажата «Провести». Суммы расхождений считает сервер — здесь они только показаны.
 *
 * @param back кнопка «‹ Все инвентаризации»
 * @param onPosted документ стал проведённым: провели сами ('posted') или узнали, что его провели с другого устройства
 */
export function StocktakeSheet({ sheet, me, back, onClose, onPosted }: {
  sheet: Sheet
  me: Me
  back: ReactNode
  onClose: () => void
  onPosted: (how: PostedNotice) => void
}) {
  const client = useQueryClient()
  const { stocktake, lines } = sheet
  const id = stocktake.id
  const money = !isAssistant(me)
  // Что набрано в поле, но сервер ещё не подтвердил: строка → текст. Подтвердил — поле снова показывает ответ сервера
  const [typed, setTyped] = useState<Record<number, string>>({})
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  // Строки выбранного фильтра — снимком: посчитанная строка не исчезает из «Не посчитано» под пальцем
  const [pinned, setPinned] = useState<ReadonlySet<number> | null>(null)
  const [note, setNote] = useState('')
  const [checkError, setCheckError] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)

  /** Лист с сервера — в кэш; идущее в этот миг перечитывание отменяем: его ответ старее и затёр бы новое. */
  const setSheet = useCallback(async (next: Sheet) => {
    await client.cancelQueries({ queryKey: sheetKey(id) })
    client.setQueryData(sheetKey(id), next)
  }, [client, id])

  /**
   * Документ уже провели (409) или отменили (404) с другого устройства: править его некуда — перечитываем, и вместо
   * листа откроется проведённая инвентаризация или «не найдена».
   */
  const syncClosed = useCallback((e: unknown): boolean => {
    if (!(e instanceof ApiError) || (e.code !== 'stocktake-closed' && e.status !== 404)) return false
    if (e.code === 'stocktake-closed') onPosted('elsewhere')
    setTyped({})
    void client.invalidateQueries({ queryKey: sheetKey(id) })
    return true
  }, [client, id, onPosted])

  const saver = useAutosave<number | null>(async (items) => {
    let saved
    try {
      saved = await unwrap(api.PUT('/api/stocktakes/{id}/lines', {
        params: { path: { id } },
        // Без actual — «стереть»: строка снова «не посчитана»
        body: { items: [...items].map(([lineId, actual]) => (actual == null ? { lineId } : { lineId, actual })) },
      }))
    } catch (e) {
      if (syncClosed(e)) return
      throw e
    }
    await client.cancelQueries({ queryKey: sheetKey(id) })
    client.setQueryData<Sheet>(sheetKey(id), (old) => old && withSaved(old, saved))
    // Поле снова показывает то, что знает сервер, — если человек не успел набрать в нём другое
    afterSheet(() => setTyped((t) => {
      const next = { ...t }
      for (const [line, value] of items) if (parseFact(next[line], MAX_ACTUAL) === value) delete next[line]
      return next
    }))
  })
  const { put, flush } = saver
  // Обычно выход просто досылает последнюю цифру; без связи дослать нельзя — уйти можно только с вопросом
  useUnsaved(saver.state === 'error' || (!navigator.onLine && (saver.state === 'dirty' || saver.state === 'saving')))

  const stats: Stat[] = lines.map((line) => {
    const text = typed[line.id] ?? (line.actual != null ? String(line.actual) : '')
    return { line, text, fact: parseFact(text, MAX_ACTUAL) }
  })
  const counted = stats.filter((s) => typeof s.fact === 'number').length
  const todo = stats.filter(MATCH.todo).length
  const diffs = stats.filter(isDiff).length
  const changed = stats.filter(MATCH.changed).length
  const invalid = stats.some((s) => s.fact === 'bad')
  const pick = (next: Filter) => {
    setFilter(next)
    setPinned(next === 'all' ? null : new Set(stats.filter(MATCH[next]).map((s) => s.line.id)))
  }
  const text = query.trim().toLowerCase()
  const shown = stats.filter((s) => (!pinned || pinned.has(s.line.id)) && (!text || s.line.name.toLowerCase().includes(text)))

  const type = useCallback((line: number, value: string) => {
    const clean = value.replace(/\D/g, '').slice(0, 6)
    setTyped((t) => ({ ...t, [line]: clean }))
    const fact = parseFact(clean, MAX_ACTUAL)
    if (fact !== 'bad') put(line, fact)
  }, [put])
  // Enter (на телефоне — «Далее») — в поле следующей строки: считают подряд, не целясь пальцем
  const toNext = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const inputs = [...(list.current?.querySelectorAll<HTMLInputElement>('input[data-fact]:not(:disabled)') ?? [])]
    const next = inputs[inputs.indexOf(e.currentTarget) + 1]
    if (next) next.focus()
    else e.currentTarget.blur()
  }, [])

  /** Сначала — всё введённое на сервер: «как в учёте», сверка и проведение работают с тем, что сохранено. */
  const saved = async () => {
    if (!(await flush())) throw new ApiError(0, 'Сначала сохраните введённое — нет связи с сервером')
  }
  const fill = useMutation<Sheet, ApiError, void>({
    mutationFn: async () => {
      await saved()
      return unwrap(api.POST('/api/stocktakes/{id}/fill', { params: { path: { id } } }))
    },
    onSuccess: async (next) => {
      await setSheet(next)
      afterSheet(() => setTyped({}))
      setFilter('all')
      setPinned(null)
    },
    onError: syncClosed,
  })
  const rebase = useMutation<Sheet, ApiError, number[] | undefined>({
    mutationFn: async (lineIds) => {
      await saved()
      return unwrap(api.POST('/api/stocktakes/{id}/rebase', { params: { path: { id } }, body: { lineIds } }))
    },
    onSuccess: setSheet,
    onError: syncClosed,
  })
  const post = useMutation<Sheet, ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/stocktakes/{id}/post', { params: { path: { id } }, body: { note: note.trim() || undefined } })),
    onSuccess: async (next) => {
      onPosted('posted')
      await setSheet(next)
      void client.invalidateQueries({ queryKey: LIST_KEY })
      for (const key of STOCK_QUERIES) void client.invalidateQueries({ queryKey: [key] })
    },
    onError: syncClosed,
  })
  const cancel = useMutation<unknown, ApiError, void>({
    mutationFn: () => {
      // Несохранённое уже не нужно: документа не станет
      saver.drop()
      return unwrap(api.DELETE('/api/stocktakes/{id}', { params: { path: { id } } }))
    },
    onSuccess: () => {
      client.removeQueries({ queryKey: sheetKey(id) })
      void client.invalidateQueries({ queryKey: LIST_KEY })
      onClose()
    },
    onError: syncClosed,
  })
  const rebaseLines = rebase.mutate

  const confirmFill = () => void ask(`Не посчитано позиций: ${todo}. Поставить им «как в учёте»?\nЭто значит: вы их проверили и расхождений нет.`,
    { ok: 'Поставить' }).then((ok) => ok && fill.mutate())
  const rebaseOne = useCallback((line: Line) => void ask(`Сверить «${line.name}» с текущим остатком?\nВ учёте строки станет ${line.current} ${line.unit}. `
    + 'Делайте так, только если считали позицию уже после списания или поставки.', { ok: 'Сверить' })
    .then((ok) => ok && rebaseLines([line.id])), [rebaseLines])
  const confirmRebaseAll = () => void ask(`Позиций с изменившимся остатком: ${changed}. Сверить их с текущим остатком?\nВ учёте этих строк станет столько, `
    + 'сколько сейчас на складе. Делайте так, только если считали их уже после списания или поставки.', { ok: 'Сверить' })
    .then((ok) => ok && rebaseLines(undefined))
  const confirmPost = async () => {
    setCheckError(null)
    if (!(await flush())) return
    // В подтверждение — свежие итоги с сервера (и остатки на сейчас), а не то, что было на экране полминуты назад
    let fresh: Sheet
    try {
      fresh = await client.fetchQuery({ queryKey: sheetKey(id), queryFn: () => fetchSheet(id), staleTime: 0 })
    } catch (e) {
      setCheckError(e instanceof Error ? e.message : 'Не получилось проверить остатки — повторите')
      return
    }
    // Пока считали, её уже провели с другого устройства — на экране уже проведённая
    if (fresh.stocktake.status !== 'DRAFT') {
      onPosted('elsewhere')
      return
    }
    const t = fresh.stocktake.totals
    const parts = [
      `Провести инвентаризацию? Посчитано ${t.counted} из ${t.total}.`,
      t.diffs ? `Расхождений: ${t.diffs} — остатки этих позиций поправятся.` : 'Расхождений нет — остатки не изменятся.',
    ]
    if (t.total > t.counted) parts.push(`Не посчитано: ${t.total - t.counted} — их остатки не изменятся.`)
    if (t.changed) parts.push(`У ${t.changed} ${ofPositions(t.changed)} остаток менялся после начала: поправка будет «факт − учёт на начало».`)
    parts.push('После проведения изменить документ нельзя.')
    if (await ask(parts.join('\n'), { ok: 'Провести' })) post.mutate()
  }
  const confirmCancel = () => void ask('Отменить инвентаризацию?\nВсё, что вписали, удалится. Остатки на складе не изменятся.',
    { ok: 'Отменить инвентаризацию', cancel: 'Не отменять', danger: true }).then((ok) => ok && cancel.mutate())

  const failed = fill.error ?? rebase.error ?? post.error ?? cancel.error
  const saveText = saver.state === 'error' ? `Не сохранилось: ${saver.error?.fieldErrors.items ?? saver.error?.message ?? 'ошибка'}`
    : saver.state === 'dirty' || saver.state === 'saving' ? 'Сохраняем…'
      : saver.state === 'saved' ? 'Сохранено' : 'Черновик сохраняется сам'
  // Чей склад у позиции — только когда считают весь склад клиники, где у врачей свои склады
  const owner = stocktake.owner === 'ALL' && Boolean(me.clinic?.separateSupplies)

  return (
    <section className="card-block stocktake" aria-label="Лист пересчёта">
      <div className="stocktake-head">
        {back}
        <div className="stocktake-title">
          <h2>{scopeTitle(stocktake)}</h2>
          <p className="hint small">Инвентаризация № {id} · начал(а) {stocktake.startedBy} · {shortDate(stocktake.startedAt, true)}</p>
        </div>
        <button type="button" className="btn ghost small stocktake-cancel" disabled={cancel.isPending} onClick={confirmCancel}>Отменить инвентаризацию</button>
      </div>

      <TotalTiles totals={stocktake.totals} counted={counted} diffs={diffs} total={lines.length} money={money} />
      <CountBar counted={counted} total={lines.length} />

      {changed > 0 && (
        <div className="notice tone-wait stocktake-changed" role="status">
          <p>Пока считали, остаток изменился у {changed} {ofPositions(changed)}: списали или пришла поставка. Считали до
            этого — ничего не делайте. Считали после — нажмите «Сверить».</p>
          <div className="stocktake-changed-actions">
            <button type="button" className="btn small" onClick={() => pick(filter === 'changed' ? 'all' : 'changed')}>
              {filter === 'changed' ? 'Показать все' : 'Показать их'}</button>
            <button type="button" className="btn small" disabled={rebase.isPending} onClick={confirmRebaseAll}>Сверить все с текущим</button>
          </div>
        </div>
      )}

      <div className="stocktake-tools">
        <input type="search" className="search" aria-label="Поиск позиции" placeholder="Название" value={query}
          onChange={(e) => setQuery(e.target.value)} />
        <div className="segments" role="group" aria-label="Какие позиции показать">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => pick('all')}>Все · {lines.length}</button>
          <button type="button" aria-pressed={filter === 'todo'} onClick={() => pick('todo')}>Не посчитано · {todo}</button>
          <button type="button" aria-pressed={filter === 'diff'} onClick={() => pick('diff')}>С расхождением · {diffs}</button>
        </div>
        {todo > 0 && (
          <button type="button" className="btn" disabled={fill.isPending} onClick={confirmFill}
            title="Всем пустым строкам поставить столько, сколько в учёте, — когда проверили полку и расхождений нет">
            Непосчитанные — как в учёте</button>
        )}
      </div>
      <p className="hint small stocktake-how">Впишите, сколько насчитали. Сошлось с учётом — нажмите «✓» у строки.</p>

      {shown.length === 0 ? <EmptyState compact title={text ? 'Ничего не нашли' : EMPTY[filter]} /> : (
        <ul className="stocktake-lines" aria-label="Позиции" ref={list}>
          {shown.map((s) => (
            <Row key={s.line.id} line={s.line} text={s.text} money={money} owner={owner} busy={rebase.isPending}
              onType={type} onEnter={toNext} onRebase={rebaseOne} />
          ))}
        </ul>
      )}

      <label className="stocktake-field stocktake-note">
        <span>Комментарий к инвентаризации <span className="hint">(необязательно)</span></span>
        <input value={note} maxLength={300} placeholder="Например: плановая, конец квартала" onChange={(e) => setNote(e.target.value)} />
      </label>
      {failed && <p className="error" role="alert">{failed.fieldErrors.items ?? failed.fieldErrors.note ?? failed.message}</p>}
      {checkError && <p className="error" role="alert">{checkError}</p>}
      {invalid && <p className="error" role="alert">Количество — целое число от 0 до 100 000: поправьте выделенные строки</p>}
      {/* Полоса всегда на экране, поэтому «Сохранено» — спокойным текстом, а не зелёной полосой; красная — только ошибка */}
      <div className="save-bar stocktake-save" data-state={saver.state === 'error' ? 'error' : saver.state === 'dirty' || saver.state === 'saving' ? 'saving' : undefined}>
        <span className="save-bar-text" role="status">
          <span className={saver.state === 'saved' ? 'tone-ok' : undefined}>{saveText}</span>
          <span className="stocktake-save-count"> · посчитано {counted} из {lines.length}</span>
        </span>
        <span className="stocktake-save-actions">
          {saver.state === 'error' && <button type="button" className="btn" onClick={() => void flush()}>Повторить</button>}
          <button type="button" className="btn primary" disabled={counted === 0 || invalid || post.isPending}
            title={counted === 0 ? 'Сначала впишите, сколько насчитали, — хотя бы по одной позиции' : undefined}
            onClick={() => void confirmPost()}>Провести</button>
        </span>
      </div>
    </section>
  )
}

/**
 * Строка листа. memo: при вводе в одном поле перерисовывается одна строка, а не все триста — на слабом телефоне это
 * разница между «печатаю» и «жду».
 */
const Row = memo(function Row({ line, text, money, owner, busy, onType, onEnter, onRebase }: {
  line: Line
  text: string
  money: boolean
  owner: boolean
  busy: boolean
  onType: (line: number, value: string) => void
  onEnter: (e: KeyboardEvent<HTMLInputElement>) => void
  onRebase: (line: Line) => void
}) {
  const fact = parseFact(text, MAX_ACTUAL)
  const diff = typeof fact === 'number' && !line.gone ? fact - line.expected : null
  // Сумму считает сервер: показываем её, пока в поле то же число, что сохранено
  const som = money && fact === line.actual && line.diffSom ? line.diffSom : null
  return (
    <li className="stocktake-line">
      <span className="st-name">{line.name}{owner && <span className="hint small"> · {line.ownerName ?? 'общий'}</span>}</span>
      <span className="st-book"><span className="hint small">в учёте </span><span className="num">{line.expected} {line.unit}</span></span>
      <span className="st-fact">
        <input type="text" inputMode="numeric" enterKeyHint="next" autoComplete="off" data-fact aria-label={`Факт: ${line.name}`} placeholder="—"
          value={text} aria-invalid={fact === 'bad' || undefined} disabled={line.gone}
          onChange={(e) => onType(line.id, e.target.value)} onKeyDown={onEnter} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn st-same" aria-label={`Как в учёте: ${line.name}`} title="Как в учёте" aria-pressed={diff === 0}
          disabled={line.gone} onClick={() => onType(line.id, String(line.expected))}>✓</button>
      </span>
      <span className={`st-diff ${diffTone(diff)}`}>
        {diff != null && diffText(diff, line.unit)}
        {som != null && <span className="st-som"> · ≈ {somText(Math.abs(som))}</span>}
      </span>
      {line.gone && <span className="st-note hint small">Позиции уже нет на складе — поправки по ней не будет.</span>}
      {changedAfterStart(line) && (
        <span className="st-note small stocktake-line-changed">
          Сейчас в учёте <span className="num">{line.current} {line.unit}</span> — остаток менялся после начала.{' '}
          <button type="button" className="link" disabled={busy} aria-label={`Сверить с текущим остатком: ${line.name}`}
            onClick={() => onRebase(line)}>Сверить с текущим</button>
        </span>
      )}
    </li>
  )
})
