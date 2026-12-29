import { useRef, useState, type FormEvent } from 'react'

import { ApiError } from '../api/client'
import { useMe } from '../api/me'
import { DateInput } from '../layout/DateInput'
import { PhotoPick } from '../layout/PhotoPick'
import { Select } from '../layout/Select'
import { Sheet } from '../layout/Sheet'
import { aiFilesError } from '../lib/aiFiles'
import { haptic } from '../lib/telegram'
import { addDays, todayIn } from '../lib/time'
import { dayText } from '../warranty/text'
import { useImplantActions, useReadLabels, type Implant, type PatientImplantsData } from './api'
import { applyLabels, detailsOf, draftOf, newDraft, problemsOf, withSize, type Draft } from './implantDraft'
import { ImplantFields } from './ImplantFields'
import { isUpper, termDate, TERMS, usualTerm, type Term } from './text'
import { ToothNumbers } from './ToothNumbers'

/** Откуда открыли запись: зубы, отмеченные имплантом, и приём, на котором их поставили. */
export type FormStart = { teeth?: number[]; appointmentId?: number; placedOn?: string; doctorId?: number }

type Jaw = 'upper' | 'lower'
/** Срок до коронки: кнопка, своя дата или «решим позже». */
type Healing = Term | { key: 'date'; date: string } | { key: 'none' }

const jawOf = (tooth: number): Jaw => (isUpper(tooth) ? 'upper' : 'lower')

/**
 * «Записать имплант»: один или несколько за раз. Наклейку с коробки можно сфотографировать — систему, размер и партию впишет
 * сервер; врач проверяет и записывает. Срок до коронки — обычный для этой клиники, меняется одной кнопкой: в этот день бот
 * напишет пациенту, а в «Пациенты → Импланты» имплант встанет в «Пора ставить коронку».
 *
 * @param edit правка записи: зуб не меняется, этапы отмечают отдельно
 */
export function ImplantForm({ patientId, data, start = {}, edit, onClose }: {
  patientId: number
  data: PatientImplantsData
  start?: FormStart
  edit?: Implant
  onClose: () => void
}) {
  const me = useMe().data
  const today = todayIn()
  const { add, change } = useImplantActions(patientId)
  const saving = edit ? change : add
  const read = useReadLabels()
  const keys = useRef(1)
  const nextKey = () => keys.current++
  const usual = data.systems[0]
  const [drafts, setDrafts] = useState<Draft[]>(() => (edit ? [draftOf(edit)] : (start.teeth ?? []).map((t, i) => newDraft(-i - 1, t, usual?.system))))
  const [placedOn, setPlacedOn] = useState(edit ? edit.placedOn ?? '' : start.placedOn ?? today)
  const [elsewhere, setElsewhere] = useState(edit?.elsewhere ?? false)
  const doctors = (me?.doctors ?? []).filter((d) => d.active !== false || d.id === edit?.doctorId)
  const [doctorId, setDoctorId] = useState<number | null>(edit?.doctorId ?? start.doctorId ?? me?.doctorId ?? me?.assistantOf?.[0] ?? (doctors.length === 1 ? doctors[0]!.id : null))
  const [terms, setTerms] = useState<Record<Jaw, Healing>>(() => {
    if (edit) {
      const own: Healing = edit.crownFrom ? { key: 'date', date: edit.crownFrom } : { key: 'none' }
      return { upper: own, lower: own }
    }
    return { upper: usualTerm(data.healingUpperDays), lower: usualTerm(data.healingLowerDays) }
  })
  const [picking, setPicking] = useState(!edit && !start.teeth?.length)
  const [checked, setChecked] = useState(false)
  const [photo, setPhoto] = useState('')

  const patch = (key: number, p: Partial<Draft>) => setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...p } : d)))
  // Систему у нескольких имплантов обычно ставят одну: меняем у первого — меняется и у тех, где была та же
  const setSystem = (draft: Draft, system: string) => setDrafts((all) => all.map((d) => (
    d.key === draft.key || (all[0]!.key === draft.key && d.system === draft.system) ? withSize(d, { system }, data.systems) : d)))
  const taken = data.implants.filter((i) => i.stage !== 'REMOVED').map((i) => i.tooth)
  const teeth = drafts.map((d) => d.tooth).filter((t): t is number => t != null)
  const toggleTooth = (tooth: number) => setDrafts((all) => {
    if (all.some((d) => d.tooth === tooth)) return all.filter((d) => d.tooth !== tooth)
    // Есть имплант с наклейки, но без зуба, — этот зуб ему
    const waiting = all.findIndex((d) => d.tooth == null)
    if (waiting >= 0) return all.map((d, i) => (i === waiting ? { ...d, tooth } : d))
    return [...all, newDraft(nextKey(), tooth, all[0]?.system ?? usual?.system)]
  })
  const crownFrom = (tooth: number): string | undefined => {
    const h = terms[jawOf(tooth)]
    if (elsewhere || h.key === 'none' || !placedOn) return undefined
    return 'date' in h ? h.date : termDate(placedOn, h as Term)
  }
  const readLabels = (files: File[]) => {
    const error = aiFilesError(files)
    setPhoto(error)
    if (error) return
    read.mutate(files, {
      onSuccess: (labels) => {
        haptic('success')
        setDrafts((all) => {
          const filled = applyLabels(all, labels, nextKey)
          if (filled.some((d) => d.tooth == null)) setPicking(true)
          return filled
        })
      },
    })
  }

  const problems = drafts.map((d) => problemsOf(d, elsewhere))
  const noDoctor = !elsewhere && doctorId == null
  const noDate = !elsewhere && !placedOn
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setChecked(true)
    if (!drafts.length || noDoctor || noDate || problems.some((p) => Object.keys(p).length)) return
    const common = { elsewhere, placedOn: placedOn || undefined, doctorId: elsewhere ? undefined : doctorId ?? undefined }
    const onSuccess = () => { haptic('success'); onClose() }
    if (edit) {
      change.mutate({ id: edit.id, body: { ...common, crownFrom: crownFrom(edit.tooth), details: detailsOf(drafts[0]!) } }, { onSuccess })
      return
    }
    add.mutate({
      ...common,
      // Дату поправили — поставили не на этом приёме
      appointmentId: placedOn === start.placedOn ? start.appointmentId : undefined,
      implants: drafts.map((d) => ({ tooth: d.tooth!, crownFrom: crownFrom(d.tooth!), details: detailsOf(d) })),
    }, { onSuccess })
  }

  const jaws = [...new Set(teeth.map(jawOf))]
  const title = edit ? `Имплант ${edit.tooth}` : drafts.length > 1 ? `Записать импланты · ${drafts.length}` : 'Записать имплант'
  const serverError = saving.error ?? null
  return (
    <Sheet label={title} title={title} onClose={onClose} dirty={!saving.isSuccess && drafts.some((d) => d.lot || d.diameter)}>
      <form className="implant-form" onSubmit={submit}>
        {!edit && (
          <div className="implant-photo">
            <p><b>Сфотографируйте наклейку с коробки</b> <span className="hint">— система, размер и партия заполнятся сами. Наклеек может быть несколько.</span></p>
            <PhotoPick label="Фото наклейки" cameraLabel="Снять наклейку" accept="image/*,application/pdf" button="Выбрать фото наклейки" onFiles={readLabels} />
            {read.isPending && <p className="hint" role="status">Читаю наклейку…</p>}
            {read.isSuccess && <p className="implant-read" role="status">Заполнено с наклейки: {read.data.length}. Проверьте размер и партию.</p>}
            {(photo || read.error) && <p className="error" role="alert">{photo || errorText(read.error!)}</p>}
          </div>
        )}

        {!edit && (picking ? (
          <div className="implant-field">
            <p className="implant-label">На месте какого зуба</p>
            <ToothNumbers value={teeth} taken={taken} onToggle={toggleTooth} />
            {checked && !drafts.length && <p className="error">Выберите зуб</p>}
          </div>
        ) : <button type="button" className="link implant-more-teeth" onClick={() => setPicking(true)}>Выбрать другие зубы</button>)}

        {drafts.map((d, i) => (
          <fieldset key={d.key} className="implant-one" aria-label={d.tooth == null ? 'Имплант без зуба' : `Зуб ${d.tooth}`}>
            <legend>
              <span>{d.tooth == null ? 'Зуб не выбран' : <>Зуб <span className="num">{d.tooth}</span></>}</span>
              {!edit && drafts.length > 1 && <button type="button" className="link small" onClick={() => setDrafts((all) => all.filter((x) => x.key !== d.key))}>убрать</button>}
            </legend>
            {checked && problems[i]!.tooth && <p className="error">{problems[i]!.tooth} — нажмите его номер выше</p>}
            <ImplantFields draft={d} problems={checked ? problems[i]! : {}} systems={data.systems} placedOn={placedOn}
              onChange={(p) => patch(d.key, p)} onSystem={(system) => setSystem(d, system)} />
          </fieldset>
        ))}

        <div className="implant-when">
          <label className="field"><span>Когда поставили</span>
            <DateInput aria-label="Когда поставили" value={placedOn} max={today} required={!elsewhere} onChange={(e) => setPlacedOn(e.target.value)} /></label>
          {!elsewhere && doctors.length > 1 && (
            <label className="field"><span>Врач</span>
              <Select aria-label="Врач, который поставил" value={doctorId == null ? '' : String(doctorId)} onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Выберите</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </Select></label>
          )}
        </div>
        {checked && noDate && <p className="error">Укажите, когда поставили</p>}
        {checked && noDoctor && <p className="error">Выберите врача, который поставил имплант</p>}

        {!elsewhere && placedOn && jaws.map((jaw) => (
          <TermPick key={jaw} title={jaws.length > 1 ? `Когда ставить коронку: ${jaw === 'upper' ? 'верхняя челюсть' : 'нижняя челюсть'}` : 'Когда ставить коронку'}
            value={terms[jaw]} placedOn={placedOn} onChange={(h) => setTerms((all) => (edit ? { upper: h, lower: h } : { ...all, [jaw]: h }))} />
        ))}

        <label className="check">
          <input type="checkbox" checked={elsewhere} onChange={(e) => { setElsewhere(e.target.checked); if (!e.target.checked && !placedOn) setPlacedOn(today) }} />
          <span>Имплант поставили в другой клинике</span>
        </label>

        {serverError && <p className="error" role="alert">{errorText(serverError)}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn primary" disabled={saving.isPending || read.isPending}>{edit ? 'Сохранить' : 'Записать'}</button>
        </div>
      </form>
    </Sheet>
  )
}

/** Ошибка сервера словами: у полей она уже с номером зуба («Зуб 36: диаметр — от 1 до 10 мм»). */
function errorText(e: ApiError): string {
  return Object.values(e.fieldErrors)[0] ?? e.message
}

/** Срок до коронки: частые — кнопками, другой — датой; под ними — что будет в этот день. */
function TermPick({ title, value, placedOn, onChange }: { title: string; value: Healing; placedOn: string; onChange: (h: Healing) => void }) {
  const date = value.key === 'none' ? undefined : 'date' in value ? value.date : termDate(placedOn, value as Term)
  // Правка: дата совпала с кнопкой — показываем её нажатой
  const same = (t: Term) => value.key === t.key || (value.key === 'date' && date === termDate(placedOn, t))
  const custom = value.key === 'date' && !TERMS.some(same)
  return (
    <div className="implant-field">
      <p className="implant-label">{title}</p>
      <div className="chips-pick" role="group" aria-label={title}>
        {TERMS.map((t) => <button key={t.key} type="button" className="chip" aria-pressed={same(t)} onClick={() => onChange(t)}>{t.label}</button>)}
        <button type="button" className="chip" aria-pressed={custom} onClick={() => onChange({ key: 'date', date: date ?? addDays(placedOn, 90) })}>Другая дата</button>
        <button type="button" className="chip" aria-pressed={value.key === 'none'} onClick={() => onChange({ key: 'none' })}>Решим позже</button>
      </div>
      {custom && <DateInput aria-label="Коронку можно ставить с" value={date!} min={placedOn} onChange={(e) => e.target.value && onChange({ key: 'date', date: e.target.value })} />}
      <p className="hint small">{date == null ? 'Срока нет: напомнить пациенту будет не о чём.'
        : date === placedOn ? 'Коронку ставят сразу — напоминания не будет.'
          : `С ${dayText(date)} имплант встанет в «Пора ставить коронку», а бот напишет пациенту, что пора записаться.`}</p>
    </div>
  )
}
