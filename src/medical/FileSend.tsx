import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { haptic, inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { dateOf } from '../lib/time'
import { isPdfView } from './pdf'
import { Thumb } from './Thumb'
import '../print/planSend.css'

type FileView = Schemas['PatientFilesView']
type Link = Schemas['FileLinksLink']

/** «2026-12-27» → «27.12.2026». */
const dmy = (date: string) => date.split('-').reverse().join('.')

/**
 * «📤 Отправить пациенту» у снимка (V270 бэкенда) и у PDF (скан, заключение КТ): в бот — файлом с подписью «Снимок от … — клиника», иначе ссылкой
 * /x#… — WhatsApp с готовым текстом или QR, который пациент сканирует камерой прямо в кресле. Ссылка живёт 30 дней,
 * «Отозвать ссылку» — под снимком. Права и журнал — на сервере; сама ссылка (секрет) живёт только в этом окне: в
 * консоль, адрес и localStorage не попадает.
 *
 * @param phone телефон пациента или представителя для WhatsApp; нет — только бот и QR
 */
export function FileSend({ patientId, file, phone }: { patientId: number; file: FileView; phone?: string | null }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState('')
  const refresh = () => client.invalidateQueries({ queryKey: ['files', patientId] })
  const revoke = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/files/{fileId}/link', { params: { path: { patientId, fileId: file.id } } })),
    onSuccess: () => {
      setSent('Ссылка отозвана — больше не откроется')
      void refresh()
    },
  })
  return (
    <span className="file-send">
      <button type="button" className="link" onClick={() => { setSent(''); setOpen(true) }}>📤 Отправить пациенту</button>
      {file.linkUntil && (
        <button type="button" className="link danger-link" disabled={revoke.isPending}
          title={`Ссылка действует до ${dmy(dateOf(file.linkUntil))}`}
          onClick={() => void ask(`Отозвать ссылку на ${isPdfView(file) ? 'PDF' : 'снимок'}? Пациент больше не сможет её открыть.`).then((ok) => ok && revoke.mutate())}>
          Отозвать ссылку
        </button>
      )}
      {sent && <span className="tone-ok small" role="status">{sent}</span>}
      {revoke.error && <span className="error small" role="alert">{revoke.error.message}</span>}
      {open && <SendSheet patientId={patientId} file={file} phone={phone} onClose={() => setOpen(false)}
        onSent={(text) => { setSent(text); void refresh() }} />}
    </span>
  )
}

export function SendSheet({ patientId, file, phone, onClose, onSent }: {
  patientId: number; file: FileView; phone?: string | null; onClose: () => void; onSent: (text: string) => void
}) {
  const target = useQuery({
    queryKey: ['file-send-target', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files/send-target', { params: { path: { patientId } } })),
  })
  const [mode, setMode] = useState<'pick' | 'whatsapp' | 'qr'>('pick')
  const [chosen, setWhere] = useState<'TELEGRAM' | 'WHATSAPP' | 'QR' | null>(null)
  const where = chosen ?? (target.data?.telegram ? 'TELEGRAM' : phone ? 'WHATSAPP' : 'QR')
  const bot = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/files/{fileId}/send', { params: { path: { patientId, fileId: file.id } } })),
    onSuccess: () => {
      haptic('success')
      onSent('Отправлено в Telegram')
      onClose()
    },
    onError: () => haptic('error'),
  })
  const link = useMutation<Link, ApiError, 'whatsapp' | 'qr'>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/files/{fileId}/link', { params: { path: { patientId, fileId: file.id } } })),
    onSuccess: (_, how) => {
      setMode(how)
      onSent('Ссылка создана — действует 30 дней')
    },
  })
  const data = link.data
  const pdf = isPdfView(file)
  const title = pdf ? 'Отправить PDF пациенту' : 'Отправить снимок пациенту'
  return (
    <Sheet label={title} title={title} onClose={onClose}>
      {mode === 'pick' && (
        <div className="plan-send">
          {/* «Куда» / «Как» и одна кнопка с тем, что случится, — как в «Отправить план пациенту» (2026-12-10) */}
          <div className="plan-send-part">
            <span className="plan-send-label" id="file-send-where">Куда</span>
            <div className="segments" role="group" aria-labelledby="file-send-where">
              {target.data?.telegram && <button type="button" aria-pressed={where === 'TELEGRAM'} onClick={() => setWhere('TELEGRAM')}>✈️ Telegram</button>}
              {phone && <button type="button" aria-pressed={where === 'WHATSAPP'} onClick={() => setWhere('WHATSAPP')}>💬 WhatsApp</button>}
              <button type="button" aria-pressed={where === 'QR'} onClick={() => setWhere('QR')}>🔳 QR в кресле</button>
            </div>
          </div>
          <p className="hint small">
            <b>Как: </b>{where === 'TELEGRAM' ? (pdf ? 'Бот клиники пришлёт PDF файлом' : 'Бот клиники пришлёт снимок картинкой')
              : where === 'WHATSAPP' ? 'Готовый текст со ссылкой — пациент откроет и скачает'
                : `Пациент наводит камеру телефона — ${pdf ? 'PDF' : 'снимок'} откроется у него`}
          </p>
          <div className="actions plan-send-go">
            <button type="button" className="btn primary" disabled={target.isPending || bot.isPending || link.isPending}
              onClick={() => (where === 'TELEGRAM' ? bot.mutate() : link.mutate(where === 'WHATSAPP' ? 'whatsapp' : 'qr'))}>
              {where === 'TELEGRAM' ? `Отправить в Telegram ${pdf ? 'файлом' : 'картинкой'}` : where === 'WHATSAPP' ? 'Отправить в WhatsApp ссылкой' : 'Показать QR'}
            </button>
          </div>
          <p className="hint small">На странице по ссылке — только {pdf ? '«Открыть PDF»' : 'снимок'}, клиника и дата: без имени и подписи. Ссылка действует 30 дней.</p>
          {bot.error && <p className="error small" role="alert">{bot.error.code === 'not-delivered' ? `${bot.error.message}. Отправьте ссылкой или покажите QR.` : bot.error.message}</p>}
          {link.error && <p className="error small" role="alert">{link.error.message}</p>}
        </div>
      )}
      {mode === 'whatsapp' && data?.text && phone && (
        <div className="file-send-link">
          <p className="file-send-text">{data.text}</p>
          <a className="btn primary" href={whatsappUrl(phone, data.text)} target="_blank" rel="noreferrer"
            onClick={(e) => { inTelegram(whatsappUrl(phone, data.text ?? ''))(e); onClose() }}>💬 Открыть WhatsApp</a>
          <button type="button" className="btn" onClick={() => setMode('qr')}>🔳 Показать QR</button>
        </div>
      )}
      {mode === 'qr' && data?.url && <LinkQr url={data.url} expiresAt={data.expiresAt} pdf={pdf} />}
    </Sheet>
  )
}

/** Крупный QR ссылки: пациент сканирует камерой телефона с экрана врача. */
function LinkQr({ url, expiresAt, pdf, many = false }: { url: string; expiresAt?: string; pdf: boolean; many?: boolean }) {
  const qr = useQr(url)
  return (
    <div className="file-send-qr">
      <div className="file-send-qr-plate">
        {qr && qr !== 'error' ? <QrSvg qr={qr} label={`QR-код ${many ? 'снимков' : pdf ? 'PDF' : 'снимка'}: наведите камеру телефона`} />
          : <span className="hint">{qr === 'error' ? 'QR не загрузился — отправьте ссылкой' : '…'}</span>}
      </div>
      <p>Попросите пациента навести камеру телефона на код — {many ? 'откроются все снимки с кнопками «Скачать»' : `откроется ${pdf ? '«Открыть PDF»' : 'снимок'} с кнопкой «Скачать»`}.</p>
      {expiresAt && <p className="hint small">Ссылка действует до {dmy(dateOf(expiresAt))}.</p>}
    </div>
  )
}

/** Сколько файлов за раз (FileBundles.MAX бэкенда): два альбома Telegram. */
const MAX_FILES = 20

/**
 * «📤 Отправить все пациенту (N)» над списком «Снимков и фото» (от двух файлов): то же окно «Куда / Как / одна кнопка», что у
 * одного снимка, а сверху — снимки галочками (все отмечены, лишний снять касанием; «Только рентген»). В бот — альбомом с одной
 * подписью, иначе одна ссылка /x#… на все выбранные. Права, журнал и срок — на сервере, как у одного снимка; секрет — только
 * в этом окне.
 */
export function FilesSendAll({ patientId, files, phone }: { patientId: number; files: FileView[]; phone?: string | null }) {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState('')
  const client = useQueryClient()
  if (files.length < 2) return null
  return (
    <div className="files-send-all">
      <button type="button" className="btn" onClick={() => { setSent(''); setOpen(true) }}>📤 Отправить все пациенту ({files.length})</button>
      {sent && <span className="tone-ok small" role="status">{sent}</span>}
      {open && <SendAllSheet patientId={patientId} files={files} phone={phone} onClose={() => setOpen(false)}
        onSent={(text) => { setSent(text); void client.invalidateQueries({ queryKey: ['files', patientId] }) }} />}
    </div>
  )
}

function SendAllSheet({ patientId, files, phone, onClose, onSent }: {
  patientId: number; files: FileView[]; phone?: string | null; onClose: () => void; onSent: (text: string) => void
}) {
  const client = useQueryClient()
  const target = useQuery({
    queryKey: ['file-send-target', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/files/send-target', { params: { path: { patientId } } })),
  })
  // Все отмечены (новые сверху; больше 20 — первые 20): врачу обычно нужно отправить всё, лишнее — снять
  const [picked, setPicked] = useState<Set<number>>(() => new Set(files.slice(0, MAX_FILES).map((f) => f.id)))
  const chosen = files.filter((f) => picked.has(f.id))
  const ids = chosen.map((f) => f.id)
  const xrays = files.filter((f) => f.kind === 'XRAY')
  const onlyXray = xrays.length > 0 && xrays.length < files.length
  const toggle = (id: number) => setPicked((now) => {
    const next = new Set(now)
    if (next.has(id)) next.delete(id)
    else if (next.size < MAX_FILES) next.add(id)
    return next
  })
  const [mode, setMode] = useState<'pick' | 'whatsapp' | 'qr'>('pick')
  const [where, setWhere] = useState<'TELEGRAM' | 'WHATSAPP' | 'QR' | null>(null)
  const how = where ?? (target.data?.telegram ? 'TELEGRAM' : phone ? 'WHATSAPP' : 'QR')
  const body = { fileIds: ids }
  const bot = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/files/send-all', { params: { path: { patientId } }, body })),
    onSuccess: () => {
      haptic('success')
      onSent(`Отправлено в Telegram: ${ids.length}`)
      onClose()
    },
    onError: () => haptic('error'),
  })
  const link = useMutation<Link, ApiError, 'whatsapp' | 'qr'>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/files/bundle-link', { params: { path: { patientId } }, body })),
    onSuccess: (_, as) => {
      setMode(as)
      onSent('Ссылка на все снимки создана — действует 30 дней')
      void client.invalidateQueries({ queryKey: ['file-send-target', patientId] })
    },
  })
  const revoke = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{patientId}/files/bundle-link', { params: { path: { patientId } } })),
    onSuccess: () => {
      onSent('Общая ссылка отозвана — больше не откроется')
      void client.invalidateQueries({ queryKey: ['file-send-target', patientId] })
    },
  })
  const data = link.data
  const n = ids.length
  const busy = target.isPending || bot.isPending || link.isPending
  const bundleUntil = target.data?.bundleUntil
  return (
    <Sheet label="Отправить все пациенту" title="Отправить все пациенту" onClose={onClose}>
      {mode === 'pick' && (
        <div className="plan-send">
          <div className="plan-send-part">
            <span className="plan-send-label" id="files-send-what">Что · выбрано {n} из {files.length}</span>
            {(onlyXray || n < Math.min(files.length, MAX_FILES)) && (
              <div className="chips-pick">
                {onlyXray && <button type="button" className="chip" onClick={() => setPicked(new Set(xrays.slice(0, MAX_FILES).map((f) => f.id)))}>🩻 Только рентген</button>}
                {n < Math.min(files.length, MAX_FILES) && <button type="button" className="chip" onClick={() => setPicked(new Set(files.slice(0, MAX_FILES).map((f) => f.id)))}>Отметить все</button>}
              </div>
            )}
            <ul className="files-pick" aria-labelledby="files-send-what">
              {files.map((f) => {
                const on = picked.has(f.id)
                const name = `${f.caption ?? (isPdfView(f) ? 'PDF' : f.kind === 'XRAY' ? 'Рентген' : 'Снимок')}${f.takenOn ? `, ${dmy(f.takenOn)}` : ''}`
                return (
                  <li key={f.id}>
                    <button type="button" className={`files-pick-item${on ? ' on' : ''}`} aria-pressed={on} aria-label={name}
                      title={name} onClick={() => toggle(f.id)}>
                      {isPdfView(f) ? <span className="file-pdf-icon" aria-hidden="true">PDF</span>
                        : <Thumb path={`/api/patients/${patientId}/files/${f.id}?thumb=true`} alt="" />}
                      <span className="files-pick-check" aria-hidden="true">{on ? '✓' : ''}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {files.length > MAX_FILES && <p className="hint small">За раз — до {MAX_FILES} файлов.</p>}
          </div>
          <div className="plan-send-part">
            <span className="plan-send-label" id="files-send-where">Куда</span>
            <div className="segments" role="group" aria-labelledby="files-send-where">
              {target.data?.telegram && <button type="button" aria-pressed={how === 'TELEGRAM'} onClick={() => setWhere('TELEGRAM')}>✈️ Telegram</button>}
              {phone && <button type="button" aria-pressed={how === 'WHATSAPP'} onClick={() => setWhere('WHATSAPP')}>💬 WhatsApp</button>}
              <button type="button" aria-pressed={how === 'QR'} onClick={() => setWhere('QR')}>🔳 QR в кресле</button>
            </div>
          </div>
          <p className="hint small">
            <b>Как: </b>{how === 'TELEGRAM' ? 'Бот клиники пришлёт все файлы одним альбомом в полном качестве'
              : how === 'WHATSAPP' ? 'Готовый текст с одной ссылкой — пациент откроет и скачает все'
                : 'Пациент наводит камеру телефона — откроются все выбранные снимки'}
          </p>
          <div className="actions plan-send-go">
            <button type="button" className="btn primary" disabled={busy || n === 0}
              onClick={() => (how === 'TELEGRAM' ? bot.mutate() : link.mutate(how === 'WHATSAPP' ? 'whatsapp' : 'qr'))}>
              {n === 0 ? 'Отметьте снимки' : how === 'TELEGRAM' ? `Отправить в Telegram (${n})` : how === 'WHATSAPP' ? `Отправить в WhatsApp ссылкой (${n})` : `Показать QR (${n})`}
            </button>
          </div>
          <p className="hint small">На странице по ссылке — только снимки, клиника и даты: без имени и подписей. Ссылка действует 30 дней.</p>
          {bundleUntil && (
            <p className="hint small">
              Общая ссылка действует до {dmy(dateOf(bundleUntil))}.{' '}
              <button type="button" className="link danger-link" disabled={revoke.isPending}
                onClick={() => void ask('Отозвать общую ссылку на снимки? Пациент больше не сможет её открыть.').then((ok) => ok && revoke.mutate())}>
                Отозвать общую ссылку
              </button>
            </p>
          )}
          {bot.error && <p className="error small" role="alert">{bot.error.code === 'not-delivered' ? `${bot.error.message}. Отправьте ссылкой или покажите QR.` : bot.error.message}</p>}
          {link.error && <p className="error small" role="alert">{link.error.message}</p>}
          {revoke.error && <p className="error small" role="alert">{revoke.error.message}</p>}
        </div>
      )}
      {mode === 'whatsapp' && data?.text && phone && (
        <div className="file-send-link">
          <p className="file-send-text">{data.text}</p>
          <a className="btn primary" href={whatsappUrl(phone, data.text)} target="_blank" rel="noreferrer"
            onClick={(e) => { inTelegram(whatsappUrl(phone, data.text ?? ''))(e); onClose() }}>💬 Открыть WhatsApp</a>
          <button type="button" className="btn" onClick={() => setMode('qr')}>🔳 Показать QR</button>
        </div>
      )}
      {mode === 'qr' && data?.url && <LinkQr url={data.url} expiresAt={data.expiresAt} pdf={false} many />}
    </Sheet>
  )
}
