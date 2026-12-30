import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Dictation, type DictationHandle } from './Dictation'
import { ProposalReview } from './ProposalReview'
import { asSections, cleanSections, hasText, joinText, mergeSections, renderSections, sameSections, SECTION_TITLE, SECTIONS, type SectionKey, type Sections } from './noteSections'
import { reviewOf, type Review } from './review'
import { PreviousSheet, SaveTemplateSheet, TemplateSheet } from './VisitNoteSheets'
import { DiagnosisPicker } from './DiagnosisPicker'
import { LOCKED_HINT, lockedForMe } from './lineLabel'
import { useNoteInsert } from './noteInsert'
import { useWorkSave } from '../lib/workSave'
import { useUnsaved } from '../lib/unsaved'
import { VOICE_NAME_TO } from '../voice/persona'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']
type NoteView = Schemas['ChartControllerNoteView']

/**
 * Карточка приёма по шагам (2026-12-09): какую часть заметки показать на шаге. Экземпляр заметки один на карточку —
 * черновик общий, шаги лишь прячут разделы (два экземпляра перезаписали бы друг другу разделы при сохранении).
 */
export type NotePart = 'anamnesis' | 'exam' | 'summary'

const PART_KEYS: Record<NotePart, SectionKey[]> = {
  anamnesis: ['complaints'],
  exam: ['objective', 'diagnosis', 'treatment'],
  summary: ['recommendations'],
}

function errorText(e: ApiError | null): string | null {
  if (!e) return null
  return Object.values(e.fieldErrors)[0] ?? e.message
}

/** Прошлые заметки пациента — до этого приёма, новые сверху (тот же запрос, что «Заметки о визитах» медкарты). */
function usePreviousNotes(a: Appointment, enabled: boolean) {
  const patientId = a.patient.id
  const notes = useQuery({
    queryKey: ['notes', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/notes', { params: { path: { patientId: patientId! } } })),
    enabled: enabled && patientId != null,
    retry: false,
  })
  const at = a.startAt ? Date.parse(a.startAt) : Infinity
  return (notes.data ?? []).filter((n) => n.appointmentId !== a.id && (!n.startAt || Date.parse(n.startAt) < at))
}

/**
 * «Заметка о приёме»: что сделали, что дальше — медданные. Пишут врач приёма и админ; ассистент и
 * другие врачи пациента только читают (`editable: false` — без поля и диктовки, с «Врач: …»);
 * регистратуре сервер не отдаёт (403 — нет блока). В медкарте пациента — в «Заметках о визитах».
 *
 * Шаг 2 (опыт Dentist Plus): разделы заметки (Жалобы · Объективно · Диагноз · Лечение · Рекомендации) — если клиника
 * их включила или заметка уже с разделами; пустые разделы не занимают места — «＋ Жалобы» чипом, кроме «Диагноза»: он
 * всегда полем (идёт в выписку и историю зуба). Под подписью — строка «🎤 Дополнить голосом · 📄 Шаблон · ↩ Прошлый»,
 * под полем — «Сохранить как шаблон». Прошлые визиты — в «Продолжении лечения» (UX-аудит 2026-11-20).
 *
 * Пустая заметка в карточке (2026-12-11) — не форма, а одна крупная «🎤 Сказать Альтрону» и тихая ссылка «или заполнить
 * вручную»: она открывает форму — «Диагноз» (МКБ-10, «＋ своими словами» — ссылкой) и «Заметка», чипы «＋ Жалобы», «＋ Объективно»…,
 * шаблон и прошлый визит; без разделов — одно поле.
 */
export function VisitNote({ appointment: a, me, part }: { appointment: Appointment; me?: Me; part?: NotePart }) {
  const client = useQueryClient()
  const note = useQuery({
    queryKey: ['note', a.id],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/note', { params: { path: { id: a.id } } })),
    retry: false,
  })
  const [text, setText] = useState<string | null>(null)
  const [draft, setDraft] = useState<Sections | null>(null)
  const [opened, setOpened] = useState<SectionKey[]>([])
  // «＋ Заметка» — свободный текст вне разделов (2026-12-10, владелец: «заметка добавляется только из шаблонов?»)
  const [otherOpen, setOtherOpen] = useState(false)
  const [sheet, setSheet] = useState<'template' | 'previous' | 'save' | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [done, setDone] = useState('')
  // Пока идёт диктовка, поле заметки прячем: заметка — в экране «Проверьте», чтобы не было двух полей
  const [dictating, setDictating] = useState(false)
  // «или заполнить вручную» нажали — форма вместо крупной «🎤 Сказать Альтрону» (2026-12-11), пока карточка открыта
  const [manual, setManual] = useState(false)
  const dictation = useRef<DictationHandle>(null)
  const editable = note.data?.editable !== false && note.isSuccess
  const previous = usePreviousNotes(a, editable)

  const sectionsMode = !!note.data && (note.data.sectionsOn === true || !!note.data.sections)
  const base = asSections(note.data?.note, note.data?.sections)
  const sections = draft ?? base
  const plain = text ?? note.data?.note ?? ''
  const changed = sectionsMode ? draft != null && !sameSections(draft, base) : text != null && text.trim() !== (note.data?.note ?? '')

  const save = useMutation<NoteView, ApiError>({
    mutationFn: () => {
      const clean = cleanSections(sections)
      const body = sectionsMode
        ? (hasText(clean) ? { note: renderSections(clean), sections: clean } : { note: '' })
        : { note: plain.trim() }
      return unwrap(api.PUT('/api/appointments/{id}/note', { params: { path: { id: a.id } }, body }))
    },
    onSuccess: (saved) => {
      client.setQueryData(['note', a.id], saved)
      void client.invalidateQueries({ queryKey: ['notes'] })
      setText(null)
      setDraft(null)
      setOpened([])
      setOtherOpen(false)
    },
  })
  // «Дальше ›» (по шагам) — тот же PUT, что «Сохранить заметку»
  useWorkSave('note', changed && note.data?.editable !== false ? save.mutateAsync : null)
  // Набранная и не сохранённая заметка: Esc, ✕, «назад» и переход в медкарту спросят, а не сотрут её молча
  useUnsaved(changed && note.data?.editable !== false)
  // Строка из «Показать пациенту» и «Направить к коллеге» — в черновик этой заметки
  useNoteInsert(a.id, editable ? (line) => {
    setDone('')
    if (sectionsMode) setDraft(mergeSections(sections, { other: line }))
    else setText(joinText(plain, line))
  } : null)

  if (note.isPending || note.error) return null
  if (note.data.editable === false) {
    // Чужой приём: только прочитать — менять заметку может врач приёма или админ (сервер ответит 403)
    if (!note.data.note) return me && lockedForMe(a, me) ? <p className="hint small service-lock">Заметки нет · {LOCKED_HINT}</p> : null
    return (
      <section className="form" aria-label="Заметка о приёме">
        <span className="hint">Заметка о приёме{note.data.doctorName ? ` · Врач: ${note.data.doctorName}` : ''}
          {me && lockedForMe(a, me) ? <span className="service-lock"> · {LOCKED_HINT}</span> : null}</span>
        <p className="continue-note">{note.data.note}</p>
      </section>
    )
  }

  const current = { note: plain, sections: sectionsMode ? sections : null, sectionsMode }
  const insert = (parts: Sections) => {
    setDone('')
    if (sectionsMode) setDraft(mergeSections(sections, parts))
    else setText(joinText(plain, renderSections(parts)))
  }
  const hasNote = sectionsMode ? hasText(sections) : plain.trim() !== ''
  const canTemplate = a.patient.id != null

  if (review) {
    return (
      <ProposalReview appointment={a} initial={review}
        onSaved={(t) => { setReview(null); setText(null); setDraft(null); setDone(t) }} onCancel={() => setReview(null)} />
    )
  }

  // Карточка приёма (2026-12-11, владелец: «зачем вручную отметить кнопка и там жалобы? надиктовать мы же для отметки зуба
  // делаем — оставь только это»; «диагноз, заметка и т. д. — в эту маленькую ссылку»): пустая заметка — одна крупная
  // «🎤 Сказать Альтрону» (зубы, план и заметка голосом) и тихая ссылка «или заполнить вручную» — обычная форма: «Диагноз»,
  // «Заметка», «＋» разделы (и «＋ Жалобы»), шаблон и прошлый визит. Есть текст — сразу форма. «По шагам» — без изменений
  const simple = !part
  const savedHas = sectionsMode ? hasText(base) : (note.data.note ?? '').trim() !== ''
  const voiceFirst = canTemplate && simple && !manual && !savedHas && !changed
  const startManual = () => {
    setManual(true)
    // Два поля — «Диагноз» (МКБ-10) и «Заметка» (в ней курсор); «Жалобы» — чипом рядом с «Объективно» (2026-12-11,
    // владелец: «можно же всё в одном инпуте или хотя бы в двух: заметки и диагноз, чтобы не путать»)
    if (sectionsMode) setOtherOpen(true)
  }
  const hasCodes = (sections.diagnosisCodes ?? []).length > 0
  // По шагам: разделы своего шага, жалобы и рекомендации — сразу полем (на шаге они главное)
  const partKeys = part ? PART_KEYS[part] : null
  const inPart = (k: SectionKey) => !partKeys || partKeys.includes(k)
  const always = (k: SectionKey) => part === 'anamnesis' || part === 'summary' ? inPart(k) : false
  // «Диагноз» — полем и пустой, если заметка с разделами (2026-12-10, владелец: «где ставится диагноз?»): он один идёт в
  // выписку, историю зуба и отчёты. Остальные пустые разделы — чипами; диагноз не обязателен
  const shownKeys = SECTIONS.map(([k]) => k).filter(inPart)
    .filter((k) => (sections[k] ?? '').trim() || opened.includes(k) || k === 'diagnosis' || always(k))
  // Работа по зубам без диагноза — одна строка подсказки под полем, без окон и запретов
  const dxHint = !hasCodes && !(sections.diagnosis ?? '').trim() && (a.services ?? []).some((s) => s.teeth.length > 0)
  const hiddenKeys = SECTIONS.filter(([k]) => inPart(k) && !shownKeys.includes(k))
  // По шагам: инструменты — на «Осмотре», крупная «🎤 Сказать Альтрону» — на «Анамнезе»
  const showTools = !part || part === 'exam'
  const showVoice = part === 'anamnesis'
  const showOther = !part || part === 'exam'
  // Шаг с одним разделом: подпись — заголовок блока, у поля её не повторяем
  const single = part === 'anamnesis' || part === 'summary'
  // Шаг без своей части заметки (без разделов — «Анамнез» без диктовки не бывает, «Итог») — формы нет, черновик живёт
  const showForm = !part || sectionsMode || part !== 'summary'
  const showFields = !part || sectionsMode || part === 'exam'
  const setPart = (k: SectionKey | 'other', v: string) => setDraft((d) => ({ ...(d ?? base), [k]: v }))
  const canSaveTemplate = hasNote && !changed && canTemplate && (me?.admin || me?.doctorId != null || !me)
  const otherEmpty = !(sections.other ?? '').trim()
  // Подпись кнопки диктовки (2026-12-23, владелец: «сказать Альтрону, чтобы он сделал, но короче»): раньше — «Надиктовать»
  const SAY = `Сказать ${VOICE_NAME_TO}`
  const voiceTitle = 'Зубы, план и заметка голосом: сначала короткая подсказка, запись — по «Начать запись».'

  return (
    <>
    {/* Диктовка: врач говорит, ИИ раскладывает по зубам, плану и заметке (и по её разделам) */}
    {a.patient.id != null && <Dictation ref={dictation} appointment={a} current={current} onActive={setDictating} />}
    {!dictating && voiceFirst && (
      <section className="form visit-note note-voice-first" aria-label="Заметка о приёме">
        <div className="note-head"><span className="note-head-title">Заметка о приёме</span></div>
        <button type="button" className="btn voice-btn voice-main" title={voiceTitle} onClick={() => dictation.current?.start()}>
          <span aria-hidden="true" className="voice-ico">🎤</span>{SAY}</button>
        <span className="hint small">зубы, план и заметка — голосом</span>
        <button type="button" className="link small note-text-link" onClick={startManual}>или заполнить вручную</button>
      </section>
    )}
    {!dictating && !voiceFirst && showForm && <form className="form visit-note" aria-label="Заметка о приёме" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div className="note-head">
        <span className="note-head-title" id={`note-${a.id}`}>{part === 'anamnesis' ? 'Жалобы' : part === 'summary' ? 'Рекомендации' : 'Заметка о приёме'}</span>
      </div>
      {/* Строка инструментов: голос — дополнить, шаблон и прошлый визит — вставить (карточка и шаг «Осмотр») */}
      {canTemplate && showTools && (
        <div className="note-toolbar" role="group" aria-label="Инструменты заметки">
          <button type="button" className="btn small voice-btn" title={voiceTitle}
            onClick={() => dictation.current?.start()}><span aria-hidden="true" className="voice-ico">🎤 </span>{hasNote ? 'Дополнить голосом' : SAY}</button>
          <button type="button" className="btn small ghost" aria-label="Шаблон" title="Вставить шаблон приёма" onClick={() => setSheet('template')}>
            <span aria-hidden="true">📄 </span>Шаблон</button>
          {previous.length > 0 && (
            <button type="button" className="btn small ghost" aria-label="Из прошлого визита" title="Взять из прошлого визита" onClick={() => setSheet('previous')}>
              <span aria-hidden="true">↩ </span>Прошлый</button>
          )}
        </div>
      )}
      {/* «🎤 Сказать Альтрону» на шаге «Анамнез» — крупной кнопкой с подписью своей строкой: голосом отмечают зубы, план и заметку */}
      {canTemplate && showVoice && (
        <div className="note-voice">
          <button type="button" className="btn voice-btn" title={voiceTitle}
            onClick={() => dictation.current?.start()}><span aria-hidden="true" className="voice-ico">🎤</span>{SAY}</button>
          <span className="hint small">зубы, план и заметка — голосом</span>
        </div>
      )}
      {!showFields ? null : sectionsMode ? (
        <div className="note-sections">
          {shownKeys.map((k) => k === 'diagnosis' ? (
            // «Диагноз» (шаг 3): МКБ-10 и свои формулировки подсказками, зуб — в чипе, и текст своими словами
            <div key={k} className="field note-section" role="group" aria-label="Диагноз"><span>{SECTION_TITLE[k]}</span>
              <DiagnosisPicker wordsLink={!part} codes={sections.diagnosisCodes ?? []} text={sections.diagnosis ?? ''} patientId={a.patient.id}
                autoFocus={opened.includes(k) && !(sections.diagnosis ?? '') && !hasCodes}
                onCodes={(codes) => setDraft((d) => ({ ...(d ?? base), diagnosisCodes: codes }))} onText={(v) => setPart('diagnosis', v)} />
              {dxHint && <span className="hint small">Диагноз попадёт в выписку и историю зуба</span>}
            </div>
          ) : (
            <label key={k} className="field note-section">{single ? null : <span>{SECTION_TITLE[k]}</span>}
              <textarea aria-label={single ? SECTION_TITLE[k] : undefined} rows={single ? Math.max(3, rowsFor(sections[k])) : rowsFor(sections[k])} maxLength={2000} value={sections[k] ?? ''} autoFocus={opened.includes(k) && !(sections[k] ?? '')}
                onChange={(e) => setPart(k, e.target.value)} />
            </label>
          ))}
          {showOther && (!otherEmpty || otherOpen) && (
            <label className="field note-section"><span>Заметка</span>
              <textarea rows={Math.max(2, rowsFor(sections.other))} maxLength={2000} value={sections.other ?? ''} autoFocus={otherOpen && otherEmpty && !(opened.includes('complaints') && !(sections.complaints ?? ''))}
                placeholder="Что сделали, что дальше — своими словами" onChange={(e) => setPart('other', e.target.value)} />
            </label>
          )}
          {(hiddenKeys.length > 0 || (showOther && !otherOpen && otherEmpty)) && (
            <div className="note-add" role="group" aria-label="Добавить раздел заметки">
              {showOther && !otherOpen && otherEmpty && (
                <button type="button" className="chip" onClick={() => setOtherOpen(true)}>＋ Заметка</button>
              )}
              {hiddenKeys.map(([k, t]) => (
                <button key={k} type="button" className="chip" onClick={() => setOpened([...opened, k])}>＋ {t}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <textarea aria-labelledby={`note-${a.id}`} rows={3} maxLength={2000} value={plain} autoFocus={manual && !plain}
          placeholder="Что сделали, что дальше — видят врач и руководитель" onChange={(e) => setText(e.target.value)} />
      )}
      <div className="note-foot">
        {changed && !part && <button type="submit" className="btn" disabled={save.isPending}>Сохранить заметку</button>}
        {save.isSuccess && !changed && !part && <span className="tone-ok small" role="status">Сохранено</span>}
        {done && !changed && !save.isSuccess && <span className="tone-ok small" role="status">{done}</span>}
        {/* «Сохранить как шаблон» — из сохранённой заметки: что сохранили, то и станет шаблоном */}
        {canSaveTemplate && showTools && (
          <button type="button" className="link small" onClick={() => setSheet('save')}>Сохранить как шаблон</button>
        )}
      </div>
      {save.error && <p className="error" role="alert">{errorText(save.error)}</p>}
    </form>}
    {sheet === 'template' && (
      <TemplateSheet appointment={a} onClose={() => setSheet(null)}
        onProposal={(p, title) => { setSheet(null); setDone(''); setReview(reviewOf(p, current, false, `Шаблон «${title}»`)) }} />
    )}
    {sheet === 'previous' && <PreviousSheet notes={previous} onClose={() => setSheet(null)} onInsert={(parts) => { setSheet(null); insert(parts) }} />}
    {sheet === 'save' && (
      <SaveTemplateSheet appointment={a} me={me} note={sectionsMode ? null : plain} sections={sectionsMode ? cleanSections(sections) : null}
        onClose={() => setSheet(null)} onSaved={(title) => { setSheet(null); setDone(`Шаблон «${title}» сохранён`) }} />
    )}
    </>
  )
}

/** Высота поля раздела по тексту: короткий — одна строка, длинный — до пяти (карточка не растёт зря). */
function rowsFor(text: string | undefined): number {
  const t = text ?? ''
  const lines = t.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0)
  return Math.min(5, Math.max(1, lines))
}
