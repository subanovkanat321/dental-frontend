import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { formatPhone, shortDate } from '../lib/time'
import { plural } from '../lib/plural'
import { CalmRow } from './CalmList'
import { reasonText, useDismissedPairs, useDuplicatePairs, useDuplicates } from './duplicatesModel'
import { usePatientSearch } from './patientSearch'

type Me = Schemas['BookingViewsMe']
type Patient = Schemas['PatientView']
type Match = Schemas['PatientDuplicatesMatch']
type Pair = Schemas['PatientDuplicatesPair']
type Preview = Schemas['PatientMergesPreview']



/**
 * «Похожие карточки: 1» под именем в карточке пациента — только когда они есть. Нажать — окно: похожие карточки
 * («Открыть») и у руководителя — «Объединить…».
 */
export function DuplicatesLine({ patient, me, onOpenPatient }: { patient: Patient; me: Me; onOpenPatient?: (id: number) => void }) {
  const found = useDuplicates(patient.id)
  const [open, setOpen] = useState(false)
  const matches = found.data ?? []
  if (!matches.length) return null
  return (
    <>
      <button type="button" className="link patient-duplicates" onClick={() => setOpen(true)}>
        👥 Похожие карточки: <span className="num">{matches.length}</span>
      </button>
      {open && (
        <DuplicatesSheet patient={patient} matches={matches} me={me} onClose={() => setOpen(false)}
          onOpenPatient={onOpenPatient ? (id) => { setOpen(false); onOpenPatient(id) } : undefined} />
      )}
    </>
  )
}

function DuplicatesSheet({ patient, matches, me, keepOldest = false, onClose, onOpenPatient }: {
  /** сначала выбрано имя карточки, которую завели раньше */
  keepOldest?: boolean
  patient: Patient; matches: Match[]; me: Me; onClose: () => void; onOpenPatient?: (id: number) => void
}) {
  // Одна похожая — сразу предпросмотр объединения (руководителю); несколько — сначала выбрать
  const [other, setOther] = useState<Patient | null>(me.admin && matches.length === 1 ? matches[0]!.patient : null)
  if (other && me.admin) {
    return <MergeSheet a={patient} b={other} keep={keepOldest ? Math.min(patient.id, other.id) : undefined} onClose={onClose} onBack={matches.length > 1 ? () => setOther(null) : undefined}
      onMerged={(keep) => (onOpenPatient ? onOpenPatient(keep) : onClose())} />
  }
  return (
    <Sheet label="Похожие карточки" title="Похожие карточки" onClose={onClose}>
      <p className="hint">Возможно, это тот же человек, что и «{patient.fullName}».</p>
      <ul className="calm-list merge-matches">
        {matches.map((m) => (
          <CalmRow key={m.patient.id} open={onOpenPatient ? () => onOpenPatient(m.patient.id) : null} name={m.patient.fullName}
            sub={[m.patient.phone ? formatPhone(m.patient.phone) : null, reasonText(m.reason)].filter(Boolean).join(' · ')}
            action={me.admin ? <button type="button" className="btn small" onClick={() => setOther(m.patient)}>Объединить…</button> : undefined} />
        ))}
      </ul>
      {!me.admin && <p className="hint small">Объединить карточки может руководитель.</p>}
    </Sheet>
  )
}

/** Пометка системы к заявке с сайта (WebBookingService.flagged) — первой строкой, ниже — что написал пациент. */
const SITE_NOTE = /^((?:⚠️|👶 На этот номер)[^\n]*)\n?([\s\S]*)$/
const NEW_CARD = '⚠️ На этот номер уже есть карточка с другим именем'
const ALREADY_BOOKED = '⚠️ У этого номера уже есть запись'

/**
 * Комментарий записи. Пометка системы — отдельно от слов пациента (была под подписью «от пациента»), и если заявка завела
 * вторую карточку на тот же номер — кнопка «Объединить карточки» прямо здесь (владелец 2026-12-24: «пишет, что карточка
 * есть, а кнопки объединить нет»). Объединили или отметили «Это разные люди» — пометка про карточку пропадает.
 */
export function CommentWithDuplicates({ comment, byPatient, patient, me }: { comment: string; byPatient: boolean; patient: Patient; me: Me }) {
  const [, note = '', words = comment] = SITE_NOTE.exec(comment) ?? []
  const newCard = note.startsWith(NEW_CARD)
  const found = useDuplicates(patient.id, newCard || note.startsWith(ALREADY_BOOKED))
  const [open, setOpen] = useState(false)
  const from = byPatient && words && <span className="comment-from">💬 от пациента:</span>
  if (!note) return <>{from}<span>{comment}</span></>
  const matches = found.data ?? []
  const settled = newCard && found.isSuccess
  return (
    <span className="comment-dup">
      {!settled ? <span>{note}</span> : matches.length > 0 ? <span>{NEW_CARD}</span> : !words && <span className="hint">Похожих карточек больше нет</span>}
      {matches.length > 0 && (
        <button type="button" className="btn small" onClick={() => setOpen(true)}>👥 {me.admin ? 'Объединить карточки' : 'Похожие карточки'}</button>
      )}
      {words && <span>{from}{words}</span>}
      {open && matches.length > 0 && (
        <DuplicatesSheet patient={patient} matches={matches} me={me} keepOldest onClose={() => setOpen(false)} />
      )}
    </span>
  )
}

/**
 * Окно объединения (руководитель). Для человека карточка просто становится одной (владелец 2026-12-24: «зачем архив, можно
 * же сделать мерж»): выбирают только, как записать пациента, — и лишь когда имя, номер или дата рождения разные. Заполненное
 * в обеих карточках (анкета, тот же зуб) — честно строкой. «Это разные люди» — ссылкой.
 */
export function MergeSheet({ a, b, keep = a.id, onClose, onBack, onMerged }: {
  /** keep — чьё имя выбрано сначала */
  a: Patient; b: Patient; keep?: number; onClose: () => void; onBack?: () => void
  /** Объединили — номер основной карточки */
  onMerged: (keepId: number) => void
}) {
  const client = useQueryClient()
  const [keepId, setKeepId] = useState(keep)
  const otherId = keepId === a.id ? b.id : a.id
  const preview = useQuery<Preview, ApiError>({
    queryKey: ['merge-preview', keepId, otherId],
    queryFn: () => unwrap(api.GET('/api/patients/{id}/merge/{otherId}', { params: { path: { id: keepId, otherId } } })),
    retry: false,
  })
  const done = () => {
    void client.invalidateQueries({ queryKey: ['duplicates'] })
    void client.invalidateQueries({ queryKey: ['patients'] })
    void client.invalidateQueries({ queryKey: ['patient-card'] })
    void client.invalidateQueries({ queryKey: ['patient-timeline'] })
    void client.invalidateQueries({ queryKey: ['appointments'] })
    void client.invalidateQueries({ queryKey: ['appointment'] })
  }
  const merge = useMutation<Patient, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/merge/{otherId}', { params: { path: { id: keepId, otherId } } })),
    onSuccess: (keep) => { done(); onMerged(keep.id) },
  })
  const dismiss = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/not-duplicate/{otherId}', { params: { path: { id: keepId, otherId } } })),
    onSuccess: () => { done(); onClose() },
  })
  const p = preview.data
  const visits = p ? p.keepVisits + p.otherVisits : 0
  // Выбирать есть что, только если имя, номер или дата рождения разные; одинаковое в вариантах не повторяем
  const phones = a.phone !== b.phone
  const births = a.birthDate !== b.birthDate
  const differ = a.fullName !== b.fullName || (phones && a.phone && b.phone) || (births && a.birthDate && b.birthDate)
  const details = (x: Patient) => [phones && x.phone ? formatPhone(x.phone) : null,
    births && x.birthDate ? shortDate(`${x.birthDate}T12:00:00Z`) : null].filter(Boolean).join(' · ')
  return (
    <Sheet label="Объединить карточки" title="Объединить карточки" onClose={onClose} wide>
      {onBack && <button type="button" className="link merge-back" onClick={onBack}>‹ Другие похожие</button>}
      <p className="merge-lead">Соберём всё в одну карточку: записи, оплаты, снимки, план и карта зубов будут вместе.</p>
      {differ ? (
        <div className="merge-cards" role="radiogroup" aria-label="Как записать пациента">
          <p className="merge-name-hint hint small">Как записать пациента?</p>
          {[a, b].map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={keepId === x.id}
              className={`merge-card${keepId === x.id ? ' keep' : ''}`} onClick={() => setKeepId(x.id)}>
              <strong>{x.fullName}{keepId === x.id && <span aria-hidden="true"> ✓</span>}</strong>
              {details(x) && <span className="hint small">{details(x)}</span>}
            </button>
          ))}
        </div>
      ) : <p className="merge-one"><strong>{a.fullName}</strong>{a.phone && <span className="hint"> · {formatPhone(a.phone)}</span>}</p>}
      {preview.isPending && <Loading />}
      {preview.error && <p className="error" role="alert">{preview.error.message}</p>}
      {p && (
        <>
          <p className="merge-note">Всего {visits} {plural(visits, 'запись', 'записи', 'записей')} в карточке.
            {p.fills.length > 0 && <> Дополним: {p.fills.join(', ')}.</>}</p>
          {p.stays.length > 0 && (
            <p className="merge-note tone-wait" role="note">
              Заполнено в обеих карточках: {p.stays.map((s) => s.label.toLowerCase()).join(', ')}. Оставим то, что записано у «{p.keep.fullName}».
            </p>
          )}
          {p.moves.length > 0 && (
            <details className="merge-section">
              <summary>Что добавится к «{p.keep.fullName}»</summary>
              <ul className="merge-moves">
                {p.moves.map((m) => <li key={m.label}><span>{m.label}</span><span className="num">{m.count}</span></li>)}
              </ul>
            </details>
          )}
          {p.blocked && <p className="error merge-blocked" role="alert">{p.blocked}</p>}
          {merge.error && <p className="error" role="alert">{merge.error.message}</p>}
          {dismiss.error && <p className="error" role="alert">{dismiss.error.message}</p>}
          <div className="merge-actions">
            <button type="button" className="btn primary" disabled={Boolean(p.blocked) || merge.isPending} onClick={() => merge.mutate()}>
              {merge.isPending ? 'Объединяем…' : 'Объединить'}</button>
            <button type="button" className="link" disabled={dismiss.isPending} onClick={() => dismiss.mutate()}>Это разные люди</button>
          </div>
          {!p.blocked && <p className="hint small">Проверьте, что это один человек: разъединить карточки потом нельзя.</p>}
        </>
      )}
    </Sheet>
  )
}

/** «Пациенты → Похожие карточки» (руководитель): пары клиники и «Объединить…» в строке. */
export function DuplicatePairs({ onOpen }: { onOpen: (id: number) => void }) {
  const pairs = useDuplicatePairs(true)
  const [merging, setMerging] = useState<Pair | null>(null)
  if (pairs.isPending) return <Loading />
  if (pairs.error) return <p className="error">{pairs.error.message}</p>
  if (!pairs.data.length) return (
    <>
      <EmptyState title="Похожих карточек нет">Если пациента завели дважды, он появится здесь.</EmptyState>
      <NotDuplicates />
    </>
  )
  return (
    <>
    <section className="card-block" aria-label="Похожие карточки">
      <p className="hint small">Возможно, один и тот же пациент заведён дважды. Объединить — перенести всё в одну карточку.</p>
      <ul className="calm-list" aria-label="Пары похожих карточек">
        {pairs.data.map((p) => (
          <CalmRow key={`${p.a.id}-${p.b.id}`} open={() => onOpen(p.a.id)} name={`${p.a.fullName} · ${p.b.fullName}`}
            sub={[p.a.phone ? formatPhone(p.a.phone) : null, reasonText(p.reason)].filter(Boolean).join(' · ')}
            action={<button type="button" className="btn small" onClick={() => setMerging(p)}>Объединить…</button>} />
        ))}
      </ul>
      {merging && <MergeSheet a={merging.a} b={merging.b} onClose={() => setMerging(null)} onMerged={(keep) => { setMerging(null); onOpen(keep) }} />}
    </section>
    <NotDuplicates />
    </>
  )
}

/**
 * «Отмечены как разные люди» — свёрнуто под списком: отметили по ошибке (владелец 2026-12-02: «нажали случайно, теперь не
 * можем объединить») — «Вернуть», и пара снова в «Похожих карточках», там «Объединить…».
 */
function NotDuplicates() {
  const client = useQueryClient()
  const list = useDismissedPairs(true)
  const undo = useMutation({
    mutationFn: (p: Schemas['PatientDuplicatesDismissed']) =>
      unwrap(api.DELETE('/api/patients/{id}/not-duplicate/{otherId}', { params: { path: { id: p.a.id, otherId: p.b.id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['duplicates'] }),
  })
  if (!list.data?.length) return null
  return (
    <details className="card-block fold">
      <summary>Отмечены как разные люди: {list.data.length}</summary>
      <p className="hint small">Отметили по ошибке — «Вернуть», и пара снова появится в похожих карточках: там её можно объединить.</p>
      <ul className="plain-list" aria-label="Отмечены как разные люди">
        {list.data.map((p) => (
          <li key={`${p.a.id}-${p.b.id}`} className="not-dup-row">
            <span>{p.a.fullName} · {p.b.fullName}</span>
            <button type="button" className="btn small" disabled={undo.isPending} onClick={() => undo.mutate(p)}>Вернуть</button>
          </li>
        ))}
      </ul>
      {undo.error && <p className="error">{(undo.error as ApiError).message}</p>}
    </details>
  )
}


/**
 * «⋯ → Объединить с другой карточкой…» (руководитель, владелец 2026-12-02): когда дубль не попал в «Похожие карточки» —
 * имя и номер совсем разные. Найти вторую карточку по имени или номеру → то же окно объединения с предпросмотром.
 */
export function MergeWithOther({ patient, onClose, onMerged }: {
  patient: Patient; onClose: () => void; onMerged: (keepId: number) => void
}) {
  const [other, setOther] = useState<Patient | null>(null)
  const [query, setQuery] = useState('')
  const { search, found } = usePatientSearch(query)
  if (other) return <MergeSheet a={patient} b={other} onClose={onClose} onBack={() => setOther(null)} onMerged={onMerged} />
  const list = (found.data ?? []).filter((p) => p.id !== patient.id).slice(0, 8)
  return (
    <Sheet label="Объединить с другой карточкой" title="Объединить с другой карточкой" onClose={onClose}>
      <p className="hint">Найдите вторую карточку «{patient.fullName}» — по имени или номеру. Дальше покажем, что куда перейдёт.</p>
      <input type="search" autoFocus aria-label="Найти вторую карточку" placeholder="Имя или номер телефона" value={query}
        onChange={(e) => setQuery(e.target.value)} />
      {list.length > 0 && (
        <ul className="calm-list merge-matches" aria-label="Найденные карточки">
          {list.map((p) => (
            <CalmRow key={p.id} open={null} name={p.fullName} sub={p.phone ? formatPhone(p.phone) : 'без номера'}
              action={<button type="button" className="btn small" onClick={() => setOther(p)}>Объединить…</button>} />
          ))}
        </ul>
      )}
      {search.length >= 2 && found.isSuccess && !list.length && <p className="hint">Не нашли такой карточки.</p>}
      {found.error && <p className="error" role="alert">{found.error.message}</p>}
    </Sheet>
  )
}
