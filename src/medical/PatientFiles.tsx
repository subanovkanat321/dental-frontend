import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ask } from '../lib/confirm'
import { useState, type ChangeEvent, type DragEvent } from 'react'

import { api, ApiError, fetchBlob, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { EmptyState } from '../layout/EmptyState'
import { shortDate, todayIn } from '../lib/time'
import { useMedia } from '../lib/useMedia'
import { PublicationBlock } from './BeforeAfter'
import { FileSend } from './FileSend'
import { isComposite } from './composite'
import { uploadPatientPdf, uploadPatientPhoto } from './uploadPhoto'
import { isPdfFile, isPdfView, MAX_PDF_BYTES } from './pdf'
import { Thumb } from './Thumb'

type FileView = Schemas['PatientFilesView']
type Kind = NonNullable<FileView['kind']>

const KINDS: [Kind, string][] = [['XRAY', '🩻 Рентген'], ['PHOTO', '📷 Фото зубов'], ['OTHER', '📄 Документ']]
/** Что именно загружать под каждым видом — чтобы не гадать, «снимок» это или «фото». */
const KIND_HINT: Record<Kind, string> = {
  XRAY: 'Прицельный снимок, панорама, КТ — для лечения.',
  PHOTO: 'Фото зубов и улыбки во рту — для медкарты. Из них же собирается «до / после» для Instagram.',
  OTHER: 'Анализы, заключения, направления, согласия — фото, скан или PDF.',
}
/** Палец (телефон, планшет): три кнопки — камера, галерея, файл. Мышь — одна кнопка и перетаскивание. */
const TOUCH = '(pointer: coarse)'
/**
 * «Файл» — то, что примет сервер: JPEG, PNG, WebP и PDF (V353 бэкенда: сканы, заключения КТ). Без HEIC в списке iPhone сам
 * отдаёт фото в JPEG.
 * «Галерея» — `image/*`. Пропустить системное меню iOS («Медиатека / Снять фото / Выбрать файл») атрибутами
 * нельзя: сразу без меню Safari открывает только камеру (`capture`).
 */
const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf'
const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)
const accepted = (f: File) => isImage(f) || isPdfFile(f)

const kindName = (k?: Kind) => KINDS.find(([x]) => x === k)?.[1].replace(/^\S+ /, '')

/**
 * «Снимки и фото» пациента: список с миниатюрами, загрузка (телефон — «Камера», «Галерея», «Файл»; компьютер —
 * «Выбрать файлы» или перетащить на блок) и
 * «до / после» для Instagram. В медкарте — целиком; в карточке приёма — свёрнуто под одной кнопкой.
 */
export function PatientFiles({ patientId, readOnly, compact = false, defaultKind = 'XRAY', takenOn: day, phone }: {
  patientId: number
  /** Телефон пациента или представителя — для «📤 Отправить пациенту» ссылкой в WhatsApp; нет — бот и QR */
  phone?: string | null
  readOnly: boolean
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
  const touch = useMedia(TOUCH)
  const [dragging, setDragging] = useState(false)

  const send = async (picked: File[]) => {
    let done = 0
    for (const file of picked) {
      setStatus(`Загружаем ${done + 1} из ${picked.length}…`)
      const options = { kind, caption: caption.trim() || undefined, takenOn: takenOn || undefined }
      if (isPdfFile(file) && file.size > MAX_PDF_BYTES) {
        setStatus(`«${file.name}» больше 10 МБ — сохраните PDF поменьше`)
        break
      }
      try {
        await (isPdfFile(file) ? uploadPatientPdf(patientId, file, options) : uploadPatientPhoto(patientId, file, options))
        done++
      }
      catch (e) {
        setStatus(e instanceof ApiError ? Object.values(e.fieldErrors)[0] ?? e.message : `«${file.name}» — не картинка или не открылась`)
        break
      }
    }
    if (done === picked.length) {
      setStatus(`Загружено: ${done}`)
      setCaption('')
    }
    void client.invalidateQueries({ queryKey: ['files', patientId] })
  }

  // Тот же файл можно выбрать снова: значение input сбрасываем сразу, список файлов уже скопирован
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])]
    e.target.value = ''
    if (picked.length) void send(picked)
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
  // Открыть в новой вкладке: снимок — картинкой, PDF — встроенным просмотром браузера (тип blob — из ответа сервера)
  const view = async (f: FileView) => {
    const blob = await fetchBlob(`/api/patients/${patientId}/files/${f.id}`)
    window.open(URL.createObjectURL(blob), '_blank', 'noopener')
  }

  // Медкарта — снимки, фото, документы; готовые «до / после» для Instagram — отдельно, внизу
  const medical = (files.data ?? []).filter((f) => !isComposite(f))
  const insta = (files.data ?? []).filter(isComposite)
  const count = medical.length
  // В карточке приёма — строка-раскрывашка «Снимки · 3», как «Зубы» и «Материалы»
  const head = compact && (
    <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="fold-title">Снимки и фото</span>
      <span className="fold-meta">{count ? count : 'нет'}{insta.length ? ` · Instagram: ${insta.length}` : ''}</span>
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
      {!compact && <p className="hint small">Для лечения — видит только клиника. В соцсети отсюда ничего не уходит.</p>}
      {medical.length ? (
        <ul className="files">
          {shown.map((f) => (
            <li key={f.id}>
              <button type="button" className={`file${isPdfView(f) ? ' file-pdf' : ''}`} onClick={() => void view(f)}
                aria-label={`Открыть${isPdfView(f) ? ' PDF в новой вкладке' : ''}: ${f.caption ?? kindName(f.kind)}`}>
                {isPdfView(f) ? <span className="file-pdf-icon" aria-hidden="true">PDF</span>
                  : <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />}
              </button>
              <span>{f.caption ?? kindName(f.kind)}</span>
              <span className="hint">{f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : ''}{f.createdBy ? ` · ${f.createdBy}` : ''}</span>
              {f.postText && <PostTextCopy text={f.postText} />}
              {/* PDF пациенту не отправляем: страница ссылки и бот показывают снимок картинкой */}
              {!isPdfView(f) && <FileSend patientId={patientId} file={f} phone={phone} />}
              {f.canDelete && (
                <button type="button" className="link danger-link" onClick={() => void ask('Удалить снимок?').then((ok) => ok && remove.mutate(f.id))}>Удалить</button>
              )}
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
        {touch ? (
          <div className="upload-pick touch">
            <label className="btn primary">
              📷 Камера
              <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Сфотографировать снимок" onChange={pick} />
            </label>
            <label className="btn">
              🖼 Галерея
              <input type="file" accept="image/*" multiple className="sr-only" aria-label="Фото из галереи" onChange={pick} />
            </label>
            <label className="btn">
              📎 Файл
              <input type="file" accept={FILE_ACCEPT} multiple className="sr-only" aria-label="Файлы снимков" onChange={pick} />
            </label>
          </div>
        ) : (
          <div className="upload-pick">
            <label className="btn primary">
              📎 Выбрать файлы
              <input type="file" accept={FILE_ACCEPT} multiple className="sr-only" aria-label="Файлы снимков" onChange={pick} />
            </label>
            <span className="hint small">или перетащите снимки и PDF сюда</span>
          </div>
        )}
      </div>
      {status && <p role="status" className={status.startsWith('Загружено') ? 'tone-ok' : 'hint'}>{status}</p>}
      {remove.error && <p className="error">{remove.error.message}</p>}
      {files.data && (
        <section className="insta-block" aria-label="Для Instagram">
          <h3>📣 Для Instagram</h3>
          <p className="hint small">Только с согласием пациента. Готовые картинки «до / после» — здесь, отдельно от медкарты.</p>
          {insta.length > 0 && (
            <ul className="files">
              {insta.map((f) => (
                <li key={f.id}>
                  <button type="button" className="file" onClick={() => void view(f)} aria-label="Открыть: до / после">
                    <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />
                  </button>
                  <span>До / после</span>
                  <span className="hint">{f.takenOn ? shortDate(`${f.takenOn}T12:00:00Z`) : ''}{f.createdBy ? ` · ${f.createdBy}` : ''}</span>
                  {f.postText && <PostTextCopy text={f.postText} />}
                  {f.canDelete && (
                    <button type="button" className="link danger-link" onClick={() => void ask('Удалить картинку «до / после»?').then((ok) => ok && remove.mutate(f.id))}>Удалить</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <PublicationBlock patientId={patientId} files={files.data} readOnly={readOnly} />
        </section>
      )}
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
