import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { DateInput } from '../layout/DateInput'
import { isPdfView } from '../medical/pdf'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { DoctorFilter } from '../layout/DoctorFilter'
import { doctorOptions } from '../layout/doctorOptions'
import { EmptyState } from '../layout/EmptyState'
import { Loading, Spinner } from '../layout/Loading'
import { PhotoPick } from '../layout/PhotoPick'
import { usePhonePick } from '../lib/phonePick'
import { isAssistant, myDoctorDefault } from '../lib/roles'
import { shortDate, shortDayTitle, timeOf, todayIn } from '../lib/time'
import { PublicationBlock } from '../medical/BeforeAfter'
import { isComposite } from '../medical/composite'
import { PostTextCopy } from '../medical/PatientFiles'
import { Thumb } from '../medical/Thumb'
import { uploadPatientPhoto } from '../medical/uploadPhoto'
import { usePatientSearch } from '../patients/patientSearch'
import { readShotTime } from './exif'
import { dayOf, groupShots, isPhoto, isRaw, RAW_TEXT, visitsFor, type Group, type Shot } from './sorting'
import './beforeAfterTab.css'

type Me = Schemas['BookingViewsMe']
type Picked = { id: number; fullName: string }
type Part = 'sort' | 'new' | 'works'

const PARTS: [Part, string][] = [['sort', 'Разложить фото'], ['new', 'Новая работа'], ['works', 'Работы']]

/**
 * «Клиника → До и после» (2026-12-07; до 2026-12-09 — «Пациенты → До и после»): фото с фотоаппарата за день — по пациентам (по времени съёмки и приёмам врача),
 * «Новая работа» — тот же конструктор «до / после», что в медкарте (PublicationBlock), и «Работы» — готовые картинки
 * клиники. Права — как у медкарты: сервер отдаёт только тех пациентов, чью медкарту сотрудник видит.
 */
export function BeforeAfterTab({ me }: { me: Me }) {
  const [part, setPart] = useState<Part>('sort')
  const [patient, setPatient] = useState<Picked | null>(null)
  return (
    <div className="ba-tab">
      <div className="segments tabs" role="group" aria-label="До и после">
        {PARTS.map(([key, title]) => <button key={key} type="button" aria-pressed={part === key} onClick={() => setPart(key)}>{title}</button>)}
      </div>
      {part === 'sort' && <PhotoSorter me={me} />}
      {part === 'new' && <NewWork me={me} patient={patient} onPatient={setPatient} />}
      {part === 'works' && <Works me={me} onNew={() => setPart('new')} />}
    </div>
  )
}

/** Врачи, чьи приёмы можно взять для раскладки: свой; ассистенту — его врачи; руководителю — все. */
function doctorsOf(me: Me) {
  const active = (me.doctors ?? []).filter((d) => d.active !== false)
  if (me.admin) return active
  if (isAssistant(me)) return active.filter((d) => me.assistantOf!.includes(d.id))
  return active.filter((d) => d.id === me.doctorId)
}

/** Свой выбор группы: другой пациент или «не загружать». Нет записи — как подобрали по приёму. */
type Choice = { patient?: Picked | null; skip?: boolean }

/**
 * «Разложить фото»: перетащили пачку JPEG → время съёмки из EXIF → приём врача в это время ± запас → группы
 * «14:00 · пациент — 6 фото». Одна кнопка загружает всё в «Снимки и фото» пациентов — тем же способом, что медкарта.
 */
function PhotoSorter({ me }: { me: Me }) {
  const client = useQueryClient()
  const doctors = useMemo(() => doctorsOf(me), [me])
  const [doctorId, setDoctorId] = useState<number | null>(() => myDoctorDefault(me, doctors.map((d) => d.id)) ?? doctors[0]?.id ?? null)
  const [shots, setShots] = useState<Shot[]>([])
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [skipped, setSkipped] = useState<{ raw: number; other: number }>({ raw: 0, other: 0 })
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)

  const days = useMemo(() => [...new Set(shots.flatMap((s) => (s.local ? [dayOf(s.local)] : [])))].sort(), [shots])
  const visits = useQueries({
    queries: days.map((date) => ({
      queryKey: ['before-after', 'visits', doctorId, date],
      queryFn: () => unwrap(api.GET('/api/appointments', { params: { query: { date, doctorId: doctorId! } } })),
      enabled: doctorId != null,
    })),
  })
  const loading = doctorId != null && visits.some((q) => q.isPending)
  const visitsError = visits.find((q) => q.error)?.error
  const allVisits = useMemo(() => visitsFor(visits.flatMap((q) => q.data ?? [])), [visits])
  const groups = useMemo(() => (loading ? [] : groupShots(shots, allVisits)), [loading, shots, allVisits])
  const patientOf = (g: Group): Picked | null => {
    const c = choices[g.key]
    if (c?.patient !== undefined) return c.patient
    return g.visit?.patient ? { id: g.visit.patient.id, fullName: g.visit.patient.fullName ?? '' } : null
  }
  const ready = groups.filter((g) => !choices[g.key]?.skip && patientOf(g))
  const count = ready.reduce((n, g) => n + g.shots.length, 0)

  const add = async (files: File[]) => {
    setStatus('')
    const raw = files.filter(isRaw)
    const photos = files.filter((f) => !isRaw(f) && isPhoto(f))
    setSkipped({ raw: raw.length, other: files.length - raw.length - photos.length })
    const known = new Set(shots.map((s) => `${s.file.name}/${s.file.size}/${s.file.lastModified}`))
    const fresh = photos.filter((f) => !known.has(`${f.name}/${f.size}/${f.lastModified}`))
    const read = await Promise.all(fresh.map(async (file) => ({ file, local: await readShotTime(file) })))
    setShots((all) => [...all, ...read])
  }
  const phone = usePhonePick()
  const withFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const dragOver = (e: DragEvent) => {
    if (!withFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }
  const drop = (e: DragEvent) => {
    if (!withFiles(e)) return
    e.preventDefault()
    setDragging(false)
    void add([...e.dataTransfer.files])
  }

  const send = async () => {
    const queue = ready.flatMap((g) => g.shots.map((shot) => ({ shot, patient: patientOf(g)! })))
    const sent = new Set<Shot>()
    setBusy(true)
    try {
      for (const { shot, patient } of queue) {
        setStatus(`Загружаем ${sent.size + 1} из ${queue.length}…`)
        await uploadPatientPhoto(patient.id, shot.file, { kind: 'PHOTO', takenOn: shot.local ? dayOf(shot.local) : todayIn() })
        sent.add(shot)
        void client.invalidateQueries({ queryKey: ['files', patient.id] })
      }
      setStatus(`Загружено: ${sent.size} фото — в «Снимках и фото» пациентов`)
    }
    catch (e) {
      const why = e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : 'фото не открылось'
      setStatus(`Загружено ${sent.size} из ${queue.length}. Остановились: ${why}`)
    }
    finally {
      setBusy(false)
      setShots((all) => all.filter((s) => !sent.has(s)))
    }
  }

  const choose = (key: string, patch: Choice) => setChoices((all) => ({ ...all, [key]: { ...all[key], ...patch } }))
  const manyDays = days.length > 1

  return (
    <section className={`card-block ba-drop${dragging ? ' drop-over' : ''}`} aria-label="Разложить фото по пациентам"
      onDragOver={dragOver} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }} onDrop={drop}>
      <div className="ba-drop-head">
        <div>
          <h2>Разложить фото по пациентам</h2>
          <p className="hint small">{phone ? 'Выберите фото за день (JPEG) или снимите сейчас.' : 'Перетащите сюда фото с фотоаппарата за день (JPEG).'} По
            времени съёмки Tish найдёт, кто был у врача, и разложит фото по пациентам.</p>
        </div>
        {doctors.length > 1 && (
          <DoctorFilter label="Чьи приёмы" value={doctorId} all={false} onChange={setDoctorId} options={doctorOptions(doctors, { me })} />
        )}
      </div>
      <PhotoPick label="Фото с фотоаппарата" cameraLabel="Снять фото камерой" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        button="Выбрать фото" dropHint="или перетащите всю пачку сюда" onFiles={(files) => void add(files)} />
      {skipped.raw > 0 && <p className="ba-warning" role="alert">{RAW_TEXT}. Пропущено: {skipped.raw}</p>}
      {skipped.other > 0 && <p className="hint">Пропущено не фото: {skipped.other}</p>}
      {doctorId == null && shots.length > 0 && <p className="error">Нет врача для подбора приёмов — выберите пациентов вручную.</p>}
      {visitsError && <p className="error" role="alert">{visitsError.message}</p>}
      {loading && <Loading />}
      {groups.length > 0 && (
        <ul className="ba-groups" aria-label="Группы фото">
          {groups.map((g) => {
            const chosen = choices[g.key]
            const patient = patientOf(g)
            const title = g.visit
              ? `${manyDays ? `${shortDayTitle(dayOf(g.shots[0]!.local!))}, ` : ''}${timeOf(g.visit.startAt)} · ${g.visit.patient?.fullName ?? ''}`
              : 'Без приёма'
            return (
              <li key={g.key} className={chosen?.skip ? 'ba-group skipped' : 'ba-group'} aria-label={title}>
                <div className="ba-group-head">
                  <strong>{title}</strong>
                  <span className="hint">— {g.shots.length} фото</span>
                </div>
                {!g.visit && <p className="hint small">Нет времени съёмки или приёма в это время — выберите пациента.</p>}
                <ShotStrip shots={g.shots} />
                <div className="ba-group-actions">
                  {patient && (chosen?.patient !== undefined || !g.visit) && <span className="chip">В карточку: {patient.fullName}</span>}
                  {!chosen?.skip && <PatientSearch label={patient ? 'Сменить пациента' : 'Найти пациента'} onPick={(p) => choose(g.key, { patient: p })} />}
                  <label className="check">
                    <input type="checkbox" checked={Boolean(chosen?.skip)} onChange={(e) => choose(g.key, { skip: e.target.checked })} />
                    <span>Не загружать</span>
                  </label>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {shots.length > 0 && !loading && (
        <div className="ba-send">
          <button type="button" className="btn primary" disabled={busy || count === 0} onClick={() => void send()}>
            {busy && <Spinner />}Загрузить {count} фото
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => { setShots([]); setChoices({}); setStatus('') }}>Очистить</button>
        </div>
      )}
      {status && <p role="status" className={status.startsWith('Загружено:') ? 'tone-ok' : 'hint'}>{status}</p>}
    </section>
  )
}

/** Первые фото группы маленькими картинками — проверить, тот ли пациент; остальные — «+N». */
function ShotStrip({ shots }: { shots: Shot[] }) {
  const shown = shots.slice(0, 6)
  return (
    <div className="ba-strip">
      {shown.map((s) => <LocalImage key={`${s.file.name}/${s.file.lastModified}`} file={s.file} />)}
      {shots.length > shown.length && <span className="ba-strip-more">+{shots.length - shown.length}</span>}
    </div>
  )
}

/** Фото с компьютера, ещё не загруженное: временный адрес в памяти браузера, убираем, когда картинка ушла с экрана. */
function LocalImage({ file }: { file: File }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!img.current || typeof URL.createObjectURL !== 'function') return
    const u = URL.createObjectURL(file)
    img.current.src = u
    return () => URL.revokeObjectURL(u)
  }, [file])
  return <img ref={img} alt="" loading="lazy" />
}

/** Найти пациента клиники по имени или номеру (тот же поиск, что везде) и выбрать. */
function PatientSearch({ label, onPick }: { label: string; onPick: (p: Picked) => void }) {
  const [query, setQuery] = useState('')
  const { found } = usePatientSearch(query)
  return (
    <div className="patient-pick ba-search">
      <input type="search" aria-label={label} placeholder={`${label}: имя или номер`} value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim().length >= 2 && found.data && (
        found.data.length ? (
          <ul className="found">
            {found.data.slice(0, 6).map((p) => (
              <li key={p.id}><button type="button" onClick={() => { onPick({ id: p.id, fullName: p.fullName }); setQuery('') }}>{p.fullName}</button></li>
            ))}
          </ul>
        ) : <p className="hint small">Никого не нашли</p>
      )}
    </div>
  )
}

/**
 * «Новая работа»: выбрали пациента — его фото и согласие, «Собрать картинку» открывает тот же конструктор, что в медкарте
 * (PublicationBlock): без согласия собрать нельзя — та же подсказка.
 */
function NewWork({ me, patient, onPatient }: { me: Me; patient: Picked | null; onPatient: (p: Picked | null) => void }) {
  const files = useQuery({
    queryKey: ['files', patient?.id],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', { params: { path: { patientId: patient!.id } } })),
    enabled: patient != null,
  })
  if (!patient) {
    return (
      <section className="card-block" aria-label="Новая работа">
        <h2>Новая работа</h2>
        <p className="hint small">Выберите пациента — увидите его фото и согласие на публикацию, и соберёте картинку «до / после».</p>
        <PatientSearch label="Пациент" onPick={onPatient} />
      </section>
    )
  }
  const photos = (files.data ?? []).filter((f) => f.kind === 'PHOTO' && !isComposite(f) && !isPdfView(f))
  return (
    <section className="card-block" aria-label="Новая работа">
      <div className="ba-drop-head">
        <h2>{patient.fullName}</h2>
        <button type="button" className="btn small" onClick={() => onPatient(null)}>Другой пациент</button>
      </div>
      {files.isPending && <Loading />}
      {files.error && <p className="error" role="alert">{files.error.message}</p>}
      {files.data && (
        <>
          {photos.length ? (
            <ul className="files ba-photos" aria-label="Фото пациента">
              {photos.map((f) => (
                <li key={f.id}>
                  <Thumb path={`/api/patients/${patient.id}/files/${f.id}?thumb=true`} alt="" />
                  <span className="hint">{f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : ''}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState compact title="Фото зубов пока нет">Загрузите их в «Разложить фото» или в медкарте.</EmptyState>}
          <PublicationBlock patientId={patient.id} files={files.data} readOnly={isAssistant(me)} />
        </>
      )}
    </section>
  )
}

type Work = Schemas['BeforeAfterWorksWork']
type Site = Schemas['BeforeAfterPublicationsState']

/**
 * «На сайт врача» (V441 бэкенда): работа на странице врача на tish.kg — только с отдельным письменным согласием пациента на
 * эту работу и проверкой «без лица, имени и примет». Имени пациента на сайте нет. Снять — одной кнопкой, сразу; снял сам
 * пациент в кабинете — поставить снова нельзя. Ассистент только видит (согласие отмечает врач или руководитель).
 */
function SiteControl({ me, work }: { me: Me; work: Work }) {
  const client = useQueryClient()
  const site = work.site
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const [open, setOpen] = useState(false)
  const [doctorId, setDoctorId] = useState<number | null>(() => work.doctorId ?? me.doctorId ?? doctors[0]?.id ?? null)
  const [signedOn, setSignedOn] = useState(() => todayIn())
  const [written, setWritten] = useState(false)
  const [clean, setClean] = useState(false)
  const refresh = () => client.invalidateQueries({ queryKey: ['before-after', 'works'] })
  const publish = useMutation<Site, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/files/{fileId}/site', {
      params: { path: { patientId: work.patientId, fileId: work.fileId } },
      body: { doctorId: doctorId ?? undefined, consentSignedOn: signedOn, consentWritten: written, noIdentity: clean },
    })),
    onSuccess: () => { setOpen(false); void refresh() },
  })
  const withdraw = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/files/{fileId}/site', {
      params: { path: { patientId: work.patientId, fileId: work.fileId } },
    })),
    onSuccess: () => void refresh(),
  })
  const readOnly = isAssistant(me)
  if (site?.onSite) {
    return (
      <div className="ba-site">
        <span className="chip">✓ На сайте врача{site.doctorName ? `: ${site.doctorName}` : ''}</span>
        <span className="hint small">Согласие от {site.consentSignedOn ? shortDate(`${site.consentSignedOn}T12:00:00Z`) : '—'}{site.recordedBy ? `, отметил(а) ${site.recordedBy}` : ''}</span>
        {!readOnly && (
          <button type="button" className="btn small" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
            {withdraw.isPending && <Spinner />}Снять с сайта
          </button>
        )}
        {withdraw.error && <p className="error" role="alert">{withdraw.error.message}</p>}
      </div>
    )
  }
  if (site?.withdrawnByPatient) return <p className="hint small ba-site">Пациент снял работу с сайта — снова не публикуется.</p>
  // Скрыла команда Tish (V468 бэкенда): на сайте её нет, вернуть может только команда; снять совсем клиника может
  if (site?.hiddenAt && !site.withdrawnAt) {
    return (
      <div className="ba-site">
        <span className="tone-bad small">Скрыто командой Tish{site.hiddenReason ? `: ${site.hiddenReason}` : ''}</span>
        <span className="hint small">На сайте её не видно. Вопрос — в поддержку Tish.</span>
        {!readOnly && (
          <button type="button" className="btn small" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
            {withdraw.isPending && <Spinner />}Снять с сайта
          </button>
        )}
        {withdraw.error && <p className="error" role="alert">{withdraw.error.message}</p>}
      </div>
    )
  }
  if (readOnly) return null
  if (!open) {
    return (
      <div className="ba-site">
        <button type="button" className="btn small" onClick={() => setOpen(true)}>На сайт врача</button>
        {site && !site.withdrawnAt && <span className="hint small">Скрыта: в медкарте снято согласие на публикацию.</span>}
      </div>
    )
  }
  const err = publish.error
  const field = (name: string) => err?.fieldErrors[name] && <p className="error" role="alert">{err.fieldErrors[name]}</p>
  return (
    <form className="ba-site ba-site-form" aria-label="На сайт врача" onSubmit={(e) => { e.preventDefault(); publish.mutate() }}>
      <p className="hint small">Работа появится на странице врача на tish.kg без имени пациента. Нужно <strong>письменное</strong> согласие
        пациента именно на эту работу — лист с подписью храните в клинике.</p>
      {doctors.length > 1 && (
        <label className="field"><span>На странице врача</span>
          <select value={doctorId ?? ''} onChange={(e) => setDoctorId(Number(e.target.value))}>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </select>
        </label>
      )}
      {field('doctorId')}
      <label className="field"><span>Дата подписи согласия</span>
        <DateInput value={signedOn} max={todayIn()} required onChange={(e) => setSignedOn(e.target.value)} /></label>
      {field('consentSignedOn')}
      <label className="check"><input type="checkbox" checked={written} onChange={(e) => setWritten(e.target.checked)} />
        <span>Пациент подписал согласие на публикацию этой работы на сайте</span></label>
      {field('consentWritten')}
      <label className="check"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} />
        <span>Проверил(а): на картинке нет лица (глаза закрыты), имени, татуировок и других примет пациента</span></label>
      {field('noIdentity')}
      {err && !Object.keys(err.fieldErrors).length && <p className="error" role="alert">{err.message}</p>}
      <div className="ba-send">
        <button type="submit" className="btn primary" disabled={!written || !clean || publish.isPending}>{publish.isPending && <Spinner />}Опубликовать</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Отмена</button>
      </div>
    </form>
  )
}

/** «Работы»: готовые картинки «до / после» клиники (сервер — только пациенты, чью медкарту сотрудник видит), фильтр «врач». */
function Works({ me, onNew }: { me: Me; onNew: () => void }) {
  const doctors = (me.doctors ?? []).filter((d) => d.active !== false)
  const [doctorId, setDoctorId] = useState<number | null>(null)
  const works = useQuery({
    queryKey: ['before-after', 'works', doctorId],
    queryFn: () => unwrap(api.GET('/api/before-after/works', { params: { query: { doctorId: doctorId ?? undefined } } })),
  })
  const open = async (w: Schemas['BeforeAfterWorksWork']) => {
    const blob = await fetchBlob(`/api/patients/${w.patientId}/files/${w.fileId}`)
    window.open(URL.createObjectURL(blob), '_blank', 'noopener')
  }
  return (
    <section className="card-block" aria-label="Работы">
      <div className="ba-drop-head">
        <h2>Работы{works.data?.length ? <span className="hint"> · {works.data.length}</span> : null}</h2>
        {doctors.length > 1 && (
          <DoctorFilter label="Собрал(а)" value={doctorId} onChange={setDoctorId} options={doctorOptions(doctors, { me })} />
        )}
      </div>
      {works.isPending && <Loading />}
      {works.error && <p className="error" role="alert">{works.error.message}</p>}
      {works.data && (works.data.length ? (
        <ul className="files ba-works" aria-label="Готовые картинки">
          {works.data.map((w) => (
            <li key={w.fileId}>
              <button type="button" className="file" onClick={() => void open(w)} aria-label={`Открыть: ${w.patientName ?? 'до / после'}`}>
                <Thumb path={`/api/patients/${w.patientId}/files/${w.fileId}?thumb=true`} alt="" />
              </button>
              <span>{w.patientName}</span>
              <span className="hint">{w.createdAt ? shortDate(w.createdAt) : ''}{w.createdBy ? ` · ${w.createdBy}` : ''}</span>
              {w.postText && <PostTextCopy text={w.postText} />}
              <SiteControl me={me} work={w} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState compact title={doctorId == null ? 'Готовых картинок пока нет' : 'У этого врача готовых картинок нет'}
          action={<button type="button" className="btn" onClick={onNew}>Новая работа</button>}>
          Соберите первую в «Новой работе» — она появится здесь и в медкарте пациента.
        </EmptyState>
      ))}
    </section>
  )
}

