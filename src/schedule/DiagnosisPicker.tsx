import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { useDebounced } from '../lib/useDebounced'
import { dxLabel, joinText, mergeCodes, type Dx } from './noteSections'
import { ProtocolSheet } from '../medical/ProtocolSheet'
import { isVerified, useProtocolCodes } from '../medical/protocols'

type Formulation = Schemas['DiagnosesFormulation']

/** Зуб по FDI — как на сервере (Teeth.valid): постоянные 11–48, молочные 51–85. */
function validTooth(n: number): boolean {
  const q = Math.floor(n / 10)
  const t = n % 10
  return (q >= 1 && q <= 4 && t >= 1 && t <= 8) || (q >= 5 && q <= 8 && t >= 1 && t <= 5)
}

/**
 * Раздел «Диагноз» (шаг 3, опыт Dentist Plus): чипы диагнозов МКБ-10 («K02.1 Кариес дентина · 36», зуб — в чипе,
 * «предв.» — предварительный диагноз до снимка, нажали ещё раз — окончательный, ✕ — убрать), поиск с подсказками — МКБ-10 из списка сервера (K00–K14) и свои формулировки клиники (что врачи уже
 * писали, частые сверху) — и текст своими словами. Подсказки — с сервера (/api/diagnoses/suggest): код проверяет он.
 * Медданные в URL не попадают: в запросе только то, что врач ищет («пульп»), без пациента.
 */
export function DiagnosisPicker({ codes, text, onCodes, onText, autoFocus, noTooth, patientId, wordsLink }: {
  codes: Dx[]
  text: string
  onCodes: (codes: Dx[]) => void
  onText: (text: string) => void
  autoFocus?: boolean
  /** Шаблон приёма: зуба у диагноза нет — он ляжет на зубы, выбранные при применении */
  noTooth?: boolean
  /** Пациент приёма — для «📋 Протокол → Сделать планом»; нет (шаблон приёма) — протоколов нет */
  patientId?: number | null
  /**
   * Заметка о приёме (2026-12-11, владелец: «можно же… в двух: заметки и диагноз, чтобы не путать»): поле «своими
   * словами» — по тихой ссылке «＋ своими словами»; текст уже есть (сохранён, своя формулировка) — полем сразу.
   */
  wordsLink?: boolean
}) {
  const [query, setQuery] = useState('')
  const [wordsOpen, setWordsOpen] = useState(false)
  const showWords = !wordsLink || wordsOpen || text.trim() !== ''
  // «📋 Протокол» (бэклог 2026-12-07): у диагноза, для которого есть протокол; непроверенный — с пометкой «не проверен»
  const protocols = useProtocolCodes(!noTooth && patientId != null)
  const [protocol, setProtocol] = useState<{ id: string; tooth?: number } | null>(null)
  const [open, setOpen] = useState(false)
  const q = useDebounced(query.trim(), 200)
  const listId = useId()
  const suggest = useQuery({
    queryKey: ['diagnoses', q],
    queryFn: () => unwrap(api.GET('/api/diagnoses/suggest', { params: { query: { q } } })),
    enabled: open,
    staleTime: 60_000,
    retry: false,
  })
  const icd = (suggest.data?.codes ?? []).filter((c) => !codes.some((d) => d.code === c.code && d.tooth == null))
  const own = suggest.data?.own ?? []

  const close = () => { setOpen(false); setQuery('') }
  const addCode = (c: Dx) => { onCodes(mergeCodes(codes, [c])); close() }
  const pickOwn = (f: Formulation) => {
    onText(joinText(text, f.text))
    if (f.code) onCodes(mergeCodes(codes, [{ code: f.code, title: f.title }]))
    close()
  }
  const setTooth = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2)
    const n = Number(digits)
    onCodes(codes.map((d, j) => (j === i ? { ...d, tooth: digits.length === 2 && validTooth(n) ? n : undefined } : d)))
  }
  const togglePreliminary = (i: number) =>
    onCodes(codes.map((d, j) => (j === i ? { ...d, preliminary: d.preliminary ? undefined : true } : d)))
  const shown = open && (icd.length > 0 || own.length > 0)

  return (
    <div className="dx">
      {codes.length > 0 && (
        <ul className="dx-chips" aria-label="Диагнозы МКБ-10">
          {codes.map((d, i) => (
            <li key={`${d.code}-${i}`} className={`chip dx-chip${d.preliminary ? ' dx-prelim' : ''}`}>
              <span className="dx-code num">{d.code}</span>
              <span className="dx-title">{d.title}</span>
              {!noTooth && <ToothInput value={d.tooth} label={`Зуб к диагнозу ${d.code}`} onChange={(v) => setTooth(i, v)} />}
              {protocols.get(d.code) && (
                <button type="button" className="dx-protocol" title={`Протокол лечения: ${protocols.get(d.code)!.title}`}
                  aria-label={`Протокол лечения ${d.code}`}
                  onClick={() => setProtocol({ id: protocols.get(d.code)!.id, tooth: d.tooth })}>
                  {isVerified(protocols.get(d.code)!) ? '📋 Протокол' : '📋 Протокол · не проверен'}
                </button>
              )}
              <button type="button" className="dx-prelim-toggle" aria-pressed={!!d.preliminary}
                aria-label={`Предварительный диагноз ${d.code}`}
                title={d.preliminary ? 'Предварительный — нажмите, когда подтвердится' : 'Отметить как предварительный (до снимка или осмотра)'}
                onClick={() => togglePreliminary(i)}>предв.</button>
              <button type="button" className="dx-remove" aria-label={`Убрать диагноз ${dxLabel(d)}`}
                onClick={() => onCodes(codes.filter((_, j) => j !== i))}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="dx-search">
        <input type="search" role="combobox" aria-label="Диагноз по МКБ-10" aria-expanded={shown} aria-controls={listId}
          aria-autocomplete="list" placeholder="МКБ-10: код или слово — K02, пульпит" value={query} autoFocus={autoFocus}
          autoComplete="off" enterKeyHint="search"
          onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) setOpen(false) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              // Закрыть подсказки, а не карточку приёма (у неё Esc на window)
              e.preventDefault()
              e.stopPropagation()
              close()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              // Пустой поиск + Enter не добавляет «частый код» наугад: диагноз врач выбирает сам
              if (!query.trim()) return
              if (icd[0]) addCode(icd[0])
              else if (own[0]) pickOwn(own[0])
            }
          }} />
        {shown && (
          <div className="dx-list" id={listId} role="listbox" aria-label="Подсказки диагноза">
            {icd.length > 0 && <div className="dx-group" role="presentation">{q ? 'МКБ-10' : 'Частые коды клиники'}</div>}
            {icd.map((c) => (
              <button key={c.code} type="button" role="option" aria-selected={false} className="dx-option"
                onMouseDown={(e) => e.preventDefault()} onClick={() => addCode(c)}>
                <span className="dx-code num">{c.code}</span>{' '}<span className="dx-opt-text">{c.title}</span>
              </button>
            ))}
            {own.length > 0 && <div className="dx-group" role="presentation">Свои формулировки</div>}
            {own.map((f) => (
              <button key={f.text} type="button" role="option" aria-selected={false} className="dx-option"
                onMouseDown={(e) => e.preventDefault()} onClick={() => pickOwn(f)}>
                <span className="dx-opt-text">{f.text}</span>
                <span className="hint small">{[f.code, f.uses > 1 ? `${f.uses}×` : null].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {protocol && <ProtocolSheet id={protocol.id} patientId={patientId} tooth={protocol.tooth} onClose={() => setProtocol(null)} />}
      {showWords ? (
        <textarea aria-label="Диагноз своими словами" rows={text.length > 60 ? 2 : 1} maxLength={2000} value={text}
          autoFocus={wordsLink && wordsOpen && !text} placeholder="Своими словами (необязательно)" onChange={(e) => onText(e.target.value)} />
      ) : (
        <button type="button" className="link small dx-words-link" onClick={() => setWordsOpen(true)}>＋ своими словами</button>
      )}
    </div>
  )
}

/** Номер зуба в чипе: пока печатают — как ввели, в диагноз — только верный номер FDI. */
function ToothInput({ value, label, onChange }: { value?: number; label: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value != null ? String(value) : '')
  // Номер поменялся снаружи (убрали соседний чип с тем же кодом) — показать его; неполный ввод не трогаем
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (value != null || draft.length !== 1) setDraft(value != null ? String(value) : '')
  }
  return (
    <input className="dx-tooth num" aria-label={label} inputMode="numeric" maxLength={2} placeholder="зуб" value={draft}
      onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setDraft(v); onChange(v) }} />
  )
}
