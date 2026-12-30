import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type DragEvent } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { ActionMenu } from '../layout/ActionMenu'
import { DateInput } from '../layout/DateInput'
import { EmptyState } from '../layout/EmptyState'
import { addDays, shortDate, todayIn } from '../lib/time'
import { PhotoPick } from '../layout/PhotoPick'
import { FileSend, FilesSendAll } from './FileSend'
import { isComposite } from './composite'
import { uploadPatientPdf, uploadPatientPhoto } from './uploadPhoto'
import { isPdfFile, isPdfView, MAX_PDF_BYTES } from './pdf'
import { Thumb } from './Thumb'
import { FileXray } from '../xray/FileXray'
import { XrayPrompt } from '../xray/XrayPrompt'
import type { PatientLog } from '../xray/api'

type FileView = Schemas['PatientFilesView']
type Kind = NonNullable<FileView['kind']>

const KINDS: [Kind, string][] = [['XRAY', '🩻 Рентген'], ['PHOTO', '📷 Фото зубов'], ['OTHER', '📄 Документ']]
/** Что именно загружать под каждым видом — чтобы не гадать, «снимок» это или «фото». */
const KIND_HINT: Record<Kind, string> = {
  XRAY: 'Прицельный снимок, панорама, КТ. Пациент сразу увидит в своём кабинете — вместе с подписью.',
  PHOTO: 'Фото зубов и улыбки во рту — для медкарты. Из них же собирается «до / после» для Instagram.',
  OTHER: 'Анализы, заключения, направления, согласия — фото, скан или PDF.',
}
/**
 * «Файл» — то, что примет сервер: JPEG, PNG, WebP и PDF (V353 бэкенда: сканы, заключения КТ). Без HEIC в списке iPhone сам
 * отдаёт фото в JPEG.
 * Телефон — «📷 Снять» (сразу камера) и «🖼 Из галереи / файлов» (layout/PhotoPick; с 2026-12-09 — вместо трёх кнопок
 * «Камера / Галерея / Файл»: галерея и файлы на iPhone — одно и то же системное меню). Компьютер — кнопка и перетаскивание.
 */
const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf'
const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)
const accepted = (f: File) => isImage(f) || isPdfFile(f)

/** Снято на этой неделе: старые снимки в журнал сами не предлагаем. */
const recent = (day: string) => !day || day >= addDays(todayIn(), -7)

const kindName = (k?: Kind) => KINDS.find(([x]) => x === k)?.[1].replace(/^\S+ /, '')

/**
 * «Снимки и фото» пациента: список с миниатюрами, загрузка (телефон — «Камера», «Галерея», «Файл»; компьютер —
 * «Выбрать файлы» или перетащить на блок) и
 * «до / после» для Instagram. В медкарте — целиком; в карточке приёма — свёрнуто под одной кнопкой.
 */
export function PatientFiles({ patientId, compact = false, defaultKind = 'XRAY', takenOn: day, phone }: {
  patientId: number
  /** Телефон пациента или представителя — для «📤 Отправить пациенту» ссылкой в WhatsApp; нет — бот и QR */
  phone?: string | null
  /** Права на публикацию «до / после» больше не здесь (раздел «До и после»); поле оставлено, чтобы не менять вызовы */
  readOnly?: boolean
  /** В карточке приёма: свёрнуто под одной кнопкой, видны последние 4 — остальное в медкарте */
  compact?: boolean
  defaultKind?: Kind
  /** Дата снимка по умолчанию — день приёма; иначе сегодня */
  takenOn?: string
}) {
  const client = useQueryClient()
  const files = useQuery({
    queryKey: ['files', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files', { params: { path: { patientId } } })),
  })
  const [kind, setKind] = useState<Kind>(defaultKind)
  const [open, setOpen] = useState(!compact)
  const [caption, setCaption] = useState('')
  const [takenOn, setTakenOn] = useState(day && day <= todayIn() ? day : todayIn())
  const [status, setStatus] = useState('')
  const [dragging, setDragging] = useState(false)
  // Загрузили «Рентген» — тут же предлагаем запись в журнал. Снимали по одному с телефона — все в одном вопросе
  const [toLog, setToLog] = useState<{ ids: number[]; takenOn: string; caption: string } | null>(null)

  const logged = (ids: number[]) => Boolean(client.getQueryData<PatientLog>(['xray', 'patient', patientId])?.exams.some((e) => e.fileIds.includes(ids[0]!)))
  const send = async (picked: File[]) => {
    let done = 0
    const xrays: number[] = []
    for (const file of picked) {
      setStatus(`Загружаем ${done + 1} из ${picked.length}…`)
      const options = { kind, caption: caption.trim() || undefined, takenOn: takenOn || undefined }
      if (isPdfFile(file) && file.size > MAX_PDF_BYTES) {
        setStatus(`«${file.name}» больше 10 МБ — сохраните PDF поменьше`)
        break
      }
      try {
        const saved = await (isPdfFile(file) ? uploadPatientPdf(patientId, file, options) : uploadPatientPhoto(patientId, file, options))
        if (kind === 'XRAY' && saved.id != null) xrays.push(saved.id)
        done++
      }
      catch (e) {
        setStatus(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : `«${file.name}» — не картинка или не открылась`)
        break
      }
    }
    if (xrays.length) {
      // Старый снимок задним числом сами не предлагаем — запись остаётся кнопкой под ним
      setToLog((was) => (!recent(takenOn) ? null
        : was && was.takenOn === takenOn && !logged(was.ids) ? { ...was, ids: [...was.ids, ...xrays] } : { ids: xrays, takenOn, caption: caption.trim() }))
    }
    if (done === picked.length) {
      setStatus(`Загружено: ${done}`)
      setCaption('')
    }
    void client.invalidateQueries({ queryKey: ['files', patientId] })
  }

  // Перетаскивание на блок (компьютер): картинки и PDF, прочее сервер не примет
  const withFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const dragOver = (e: DragEvent) => {
    if (!withFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }
  const dragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
  }
  const drop = (e: DragEvent) => {
    if (!withFiles(e)) return
    e.preventDefault()
    setDragging(false)
    const dropped = [...e.dataTransfer.files]
    const images = dropped.filter(accepted)
    if (images.length) void send(images)
    else if (dropped.length) setStatus('Нужна картинка (JPEG, PNG) или PDF')
  }

  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (fileId) => unwrap(api.DELETE('/api/patients/{patientId}/files/{fileId}', { params: { path: { patientId, fileId } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['files', patientId] }),
  })
  // «Показать в кабинете пациента» (V501): новый рентген сервер открывает сам, фото и документы — по галочке; снять можно всегда
  const share = useMutation<unknown, ApiError, { fileId: number; shared: boolean }>({
    mutationFn: ({ fileId, shared }) => unwrap(api.PUT('/api/patients/{patientId}/files/{fileId}/shared', { params: { path: { patientId, fileId } }, body: { shared } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['files', patientId] }),
  })
  // Открыть в новой вкладке: снимок — картинкой, PDF — встроенным просмотром браузера (тип blob — из ответа сервера)
  const view = async (f: FileView) => {
    const blob = await fetchBlob(`/api/patients/${patientId}/files/${f.id}`)
    window.open(URL.createObjectURL(blob), '_blank', 'noopener')
  }

  // Медкарта — снимки, фото, документы. Готовые «до / после» и публикация в соцсети — личное дело врача: «Клиника → До и после»
  const medical = (files.data ?? []).filter((f) => !isComposite(f))
  const count = medical.length
  // В карточке приёма — строка-раскрывашка «Снимки · 3», как «Зубы» и «Материалы»
  const head = compact && (
    <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="fold-title">Снимки и фото</span>
      <span className="fold-meta">{count ? count : 'нет'}</span>
      <span className="fold-chev" aria-hidden="true">›</span>
    </button>
  )
  if (compact && !open) return <section className="fold" aria-label="Снимки и фото">{head}</section>
  const shown = compact ? medical.slice(0, 4) : medical
  return (
    <section className={`${compact ? 'fold open files-compact' : 'card-block'}${dragging ? ' drop-over' : ''}`} aria-label="Снимки и фото"
      onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
      {compact ? head : <h2>Снимки и фото{count ? <span className="hint"> · {count}</span> : null}</h2>}
      {compact && count > 4 && <p className="hint small">Последние 4 — все в медкарте.</p>}
      {!compact && <p className="hint small">Рентген пациент видит в своём кабинете, остальное — только если отметите галочку. В соцсети отсюда ничего не уходит: картинки «до / после» собирают в «Клиника → До и после».</p>}
      {/* Все снимки разом — то же окно «Куда / Как», снимки галочками (2026-12-10: врачу с 5–10 рентгенами) */}
      <FilesSendAll patientId={patientId} files={medical} phone={phone} />
      {medical.length ? (
        <ul className="files">
          {shown.map((f) => (
            <li key={f.id}>
              <button type="button" className={`file${isPdfView(f) ? ' file-pdf' : ''}`} onClick={() => void view(f)}
                aria-label={`Открыть${isPdfView(f) ? ' PDF в новой вкладке' : ''}: ${f.caption ?? kindName(f.kind)}`}>
                {isPdfView(f) ? <span className="file-pdf-icon" aria-hidden="true">PDF</span>
                  : <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />}
              </button>
              <FileHead name={f.caption ?? kindName(f.kind) ?? 'Снимок'} onDelete={f.canDelete ? () => void ask('Удалить снимок?').then((ok) => ok && remove.mutate(f.id)) : undefined}
                what="снимок" />
              <span className="hint">{f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : ''}{f.createdBy ? ` · ${f.createdBy}` : ''}</span>
              {!compact && f.kind === 'XRAY' && <FileXray patientId={patientId} file={{ id: f.id!, takenOn: f.takenOn, caption: f.caption }} />}
              {f.postText && <PostTextCopy text={f.postText} />}
              {/* PDF — тоже: в бот файлом, по ссылке — карточка «Открыть PDF» */}
              <FileSend patientId={patientId} file={f} phone={phone} />
              <label className="file-share">
                <input type="checkbox" checked={Boolean(f.sharedWithPatient)} disabled={share.isPending}
                  onChange={(e) => share.mutate({ fileId: f.id!, shared: e.target.checked })} />
                <span>Показать в кабинете пациента</span>
              </label>
            </li>
          ))}
        </ul>
      ) : files.isSuccess ? <EmptyState compact title="Снимков пока нет" /> : null}
      <div className="upload">
        <div className="segments" role="group" aria-label="Что загружаем">
          {KINDS.map(([k, name]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{name}</button>)}
        </div>
        <p className="hint small kind-hint">{KIND_HINT[kind]}</p>
        <input aria-label="Что на снимке" placeholder="Что на снимке, например «36 до лечения» — необязательно" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
        <DateInput aria-label="Дата снимка" value={takenOn} max={todayIn()} onChange={(e) => setTakenOn(e.target.value)} />
        <PhotoPick label="Файлы снимков" cameraLabel="Сфотографировать снимок" accept={FILE_ACCEPT} button="Выбрать файлы"
          dropHint="или перетащите снимки и PDF сюда" onFiles={(picked) => void send(picked)} />
      </div>
      {status && <p role="status" className={status.startsWith('Загружено') ? 'tone-ok' : 'hint'}>{status}</p>}
      {toLog && <XrayPrompt key={toLog.ids[0]} patientId={patientId} fileIds={toLog.ids} takenOn={toLog.takenOn} caption={toLog.caption} onSkip={() => setToLog(null)} />}
      {remove.error && <p className="error">{remove.error.message}</p>}
      {share.error && <p className="error" role="alert">{share.error.message}</p>}
    </section>
  )
}

/** Текст поста у готовой «до / после»: скопировать и вставить в Instagram — собирать заново не нужно. */
export function PostTextCopy({ text }: { text: string }) {
  const [done, setDone] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone('скопирован')
    }
    catch {
      setDone('не скопировался — откройте и выделите')
    }
  }
  return (
    <span className="post-copy">
      <button type="button" className="link" title={text} onClick={() => void copy()}>📋 Текст поста</button>
      {done && <span className="hint small" role="status"> {done}</span>}
    </span>
  )
}

/**
 * Подпись снимка и «⋯» справа от неё: «Удалить» — в меню, с прежним подтверждением (UX-проход 2026-12-11, владелец:
 * красная «Удалить» прямо под «📤 Отправить пациенту» — легко промахнуться пальцем). Отправка остаётся на виду.
 * onDelete нет (нет прав) — «⋯» нет.
 */
function FileHead({ name, what, onDelete }: { name: string; what: string; onDelete?: () => void }) {
  return (
    <span className="file-head">
      <span className="file-name">{name}</span>
      {onDelete && (
        <ActionMenu label={`Действия: ${name}`} buttonLabel={`Ещё: ${name}`} title={name} className="btn ghost file-more" content="⋯" caret={false} align="right"
          items={[{ label: `Удалить ${what}`, icon: 'trash', danger: true, onSelect: onDelete }]} />
      )}
    </span>
  )
}
