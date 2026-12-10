import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { Sheet } from '../layout/Sheet'
import { contactPhone } from '../lib/guardian'
import { haptic, openLink, telegram as inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { addDays, todayIn } from '../lib/time'
import { useDebounced } from '../lib/useDebounced'
import { OfferDoc, OfferVariants } from './OfferDoc'
import { canPrint } from './paper'
import { PlanPaper, PlanPrint } from './PlanPaper'
import { planImage, planPrioritized, VIEW_PDF, type PlanView } from './planImage'
import { PaperSheet } from './PrintSheet'
import { canCopyImage, canShareFile, save, usePdf, useSheetPng } from './sheetFiles'
import './planSend.css'

type Step = Schemas['TreatmentStepView']
type Patient = Schemas['PatientView']
type Variant = Schemas['PlanVariantsVariantView']
type Channel = NonNullable<Schemas['PlanOffersSendRequest']['channel']>

/** Как отправить: ссылкой на страницу плана с «Согласен» (V140), картинкой листа или PDF листа. */
export type PlanHow = 'link' | 'image' | 'pdf'

const WHERE_TEXT: Record<Channel, string> = { TELEGRAM: 'Telegram', WHATSAPP: 'WhatsApp' }
/** Хвост главной кнопки: «Отправить в WhatsApp PDF» */
const HOW_WORD: Record<PlanHow, string> = { link: 'ссылкой', image: 'картинкой', pdf: 'PDF' }
const HOWS: { how: PlanHow; icon: string; name: string; hint: string }[] = [
  { how: 'link', icon: '🔗', name: 'Ссылкой с кнопками «Согласен» / «Есть вопрос»', hint: 'Пациент откроет план с ценами и согласится одной кнопкой — вам придёт уведомление' },
  { how: 'image', icon: '🖼', name: 'Картинкой (лист)', hint: 'Лист A4, как на печати: рисунок зубов, этапы, цены' },
  { how: 'pdf', icon: '📄', name: 'PDF-файлом', hint: 'Тот же лист файлом — удобно сохранить и распечатать' },
]

/**
 * «📤 Отправить план пациенту» — ОДНО окно для всех способов (2026-12-10, владелец: «везде разные кнопки, непонятно,
 * какая как отправляет»). Сверху «Куда» — Telegram (пациент пишет боту) или WhatsApp (есть телефон), выбрано лучшее из
 * доступного. Ниже «Как»: 1) ссылкой с кнопками «Согласен» / «Есть вопрос» (по умолчанию, POST …/plan/offers), 2) картинкой
 * листа (рисует браузер, в бот — POST …/plan/send-image), 3) PDF (собирает сервер: POST …/plan/pdf, в бот — …/plan/pdf/send).
 * Вид листа, «С ценами» и примечание — только для картинки и PDF. Одна главная кнопка, и её подпись говорит, что
 * случится: «Отправить в Telegram ссылкой», «Отправить в WhatsApp PDF». Ниже — «🖨 Распечатать», «⬇ Скачать PDF»,
 * «Скопировать текст». После отправки — одна строка итога.
 *
 * Надёжность — как у прежнего «📷 Отправить листом» (sheetFiles): картинку рисуем и PDF грузим заранее, как только их
 * выбрали, — «Поделиться» и буфер обмена браузер разрешает только сразу по нажатию. Картинка не вышла (iPhone) — окно само
 * переходит на PDF. WhatsApp файлом: картинка — в буфер и чат пациента по номеру (там «Вставить»), иначе «Поделиться»,
 * иначе «Скачать» и чат; PDF — «Поделиться», иначе «Скачать» и чат. Права, цены (ассистенту — без них) и подписи без
 * имени и медданных — на сервере. Имя пациента — только на листе, не в адресе и не в имени файла.
 */
export function PlanSendSheet({ patient, steps, variants, onClose }: {
  patient: Patient
  steps: Step[]
  /** Несколько вариантов, пациент ещё не выбрал (V254): уйдут все */
  variants?: Variant[]
  onClose: () => void
}) {
  const patientId = patient.id
  const client = useQueryClient()
  const phone = contactPhone(patient)
  const bot = Boolean(patient.telegram)
  const tma = Boolean(inTelegram())
  const linkable = steps.some((s) => !s.doneAt)
  const [where, setWhere] = useState<Channel | null>(bot ? 'TELEGRAM' : phone ? 'WHATSAPP' : null)
  const [how, setHow] = useState<PlanHow>(linkable ? 'link' : 'image')
  const [done, setDone] = useState('')
  const [info, setInfo] = useState('')
  const [printing, setPrinting] = useState(false)

  // Ссылкой: срок лечения и до какого дня цены (по умолчанию месяц)
  const today = todayIn()
  const [validUntil, setValidUntil] = useState(addDays(today, 30))
  const [duration, setDuration] = useState('')

  // Лист (картинка и PDF): вид, цены, примечание
  const prioritized = planPrioritized(steps, variants)
  const [view, setView] = useState<PlanView>(prioritized ? 'priority' : 'stages')
  const [withPrices, setWithPrices] = useState(true)
  const [note, setNote] = useState('')
  const typed = useDebounced(note.trim(), 600)
  const options = { view: VIEW_PDF[view], prices: withPrices, note: typed || undefined }
  const files = planImage(patientId, options)
  const sheetKey = JSON.stringify(options)
  // Рисунок зубов и долг на листе — дождаться их, иначе картинка выйдет без них
  const teeth = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId } } })),
    retry: false, enabled: how === 'image',
  })
  const debts = useQuery({
    queryKey: ['debts', 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/debts', { params: { query: { patientId } } })),
    retry: false, enabled: how === 'image',
  })
  const sheetData = !teeth.isPending && !debts.isPending
  const sheet = useRef<HTMLElement>(null)
  const png = useSheetPng(() => sheet.current, files.fileName, how === 'image' && sheetData ? sheetKey : null)
  // Картинка не вышла (iPhone) — PDF первым
  const imageFailed = how === 'image' && png.failed
  const way: PlanHow = imageFailed ? 'pdf' : how
  const pdf = usePdf(files.pdf, way === 'pdf' ? sheetKey : null)

  // Текст плана — для «Скопировать текст»; заранее: запись в буфер браузер разрешает только сразу по нажатию
  const version = steps.map((s) => [s.id, s.tooth, s.title, s.priceSom, s.doneAt].join(':')).join('|')
  const message = useQuery({
    queryKey: ['plan-message', patientId, version],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/message', { params: { path: { patientId } } })),
    retry: false,
  })

  const offer = useMutation<Schemas['PlanOffersSent'], ApiError, Channel>({
    mutationFn: (channel) => unwrap(api.POST('/api/patients/{patientId}/plan/offers', {
      params: { path: { patientId } }, body: { channel, validUntil, duration: duration.trim() || undefined },
    })),
    onSuccess: (sent, channel) => {
      haptic('success')
      if (channel === 'WHATSAPP' && phone && sent.text) openLink(whatsappUrl(phone, sent.text))
      setDone(channel === 'TELEGRAM' ? 'План отправлен в Telegram — с кнопками «Согласен» и «Есть вопрос»'
        : 'Открыли WhatsApp — в тексте ссылка на страницу плана с кнопкой «Согласен»')
      void client.invalidateQueries({ queryKey: ['plan-offers', patientId] })
    },
    onError: () => haptic('error'),
  })
  const imageBot = useMutation<unknown, ApiError, File>({
    mutationFn: (file) => files.send!(file),
    onSuccess: () => {
      haptic('success')
      setDone('Отправлено в Telegram — пациенту пришло фото листа')
    },
    onError: () => haptic('error'),
  })
  const pdfBot = useMutation<unknown, ApiError, void>({
    mutationFn: () => files.pdf!.send!(),
    onSuccess: () => {
      haptic('success')
      setDone('Отправлено в Telegram — пациенту пришёл PDF')
    },
    onError: () => haptic('error'),
  })
  const pending = offer.isPending || imageBot.isPending || pdfBot.isPending
  const failure = offer.error ?? imageBot.error ?? pdfBot.error
  const reset = () => {
    offer.reset()
    imageBot.reset()
    pdfBot.reset()
    setInfo('')
  }

  // WhatsApp картинкой: в буфер и чат по номеру — «Вставить»; буфера нет — «Поделиться»; нет и его — «Скачать» и чат
  const imageToWhatsapp = async () => {
    const ready = png.ready
    if (!ready || !phone) return
    if (canCopyImage()) {
      try {
        // Буфер и чат — сразу по нажатию (после await браузер счёл бы окно всплывающим)
        const copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': ready.file })])
        openLink(whatsappUrl(phone, ''))
        await copied
        setDone('Картинка скопирована, чат пациента открыт — нажмите на поле сообщения и «Вставить», затем отправьте')
        return
      } catch {
        // не дали буфер — ниже «Поделиться» или «Скачать»
      }
    }
    if (canShareFile(ready.file)) return shareFile(ready.file, 'Готово — картинка отправлена')
    save(ready.url, ready.file.name)
    openLink(whatsappUrl(phone, ''))
    setDone('Картинка скачана, чат пациента открыт — прикрепите её (📎 → файл из «Загрузок»)')
  }
  // WhatsApp PDF: «Поделиться» (телефон) — там WhatsApp; нет — «Скачать» и чат пациента
  const pdfToWhatsapp = () => {
    const ready = pdf.ready
    if (!ready || !phone) return
    if (canShareFile(ready.file)) return shareFile(ready.file, 'Готово — PDF отправлен')
    save(ready.url, ready.file.name)
    openLink(whatsappUrl(phone, ''))
    setDone('PDF скачан, чат пациента открыт — прикрепите его (📎 → файл из «Загрузок»)')
  }
  const shareFile = async (file: File, ok: string) => {
    try {
      await navigator.share({ files: [file], title: 'План лечения' })
      setDone(ok)
    } catch (e) {
      // Закрыли окно «Поделиться» — не ошибка
      if (!(e instanceof DOMException && e.name === 'AbortError')) setInfo('Не получилось поделиться — «⬇ Скачать PDF» и прикрепите файл в чате')
    }
  }

  // В Telegram (Mini App) файл не скачать: WhatsApp файлом — только если телефон умеет «Поделиться» (или буфер для картинки)
  const fileReady = way === 'image' ? png.ready : way === 'pdf' ? pdf.ready : null
  const whatsappFileBlocked = tma && fileReady != null && !canShareFile(fileReady.file) && !(way === 'image' && canCopyImage())
  const preparing = where != null && ((way === 'image' && !png.ready) || (way === 'pdf' && where === 'WHATSAPP' && !pdf.ready && !pdf.error))
  const go = () => {
    reset()
    if (!where) return
    if (way === 'link') offer.mutate(where)
    else if (way === 'image') {
      if (where === 'TELEGRAM') { if (png.ready) imageBot.mutate(png.ready.file) } else void imageToWhatsapp()
    } else if (where === 'TELEGRAM') pdfBot.mutate()
    else void pdfToWhatsapp()
  }

  const downloadPdf = async () => {
    setInfo('')
    try {
      const ready = pdf.ready
      if (ready) save(ready.url, ready.file.name)
      else {
        const blob = await files.pdf!.load()
        const url = URL.createObjectURL(blob)
        save(url, files.pdf!.fileName)
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
      setInfo('PDF скачан — он в «Загрузках»')
    } catch (e) {
      setInfo(`PDF не получился: ${e instanceof Error ? e.message : 'ошибка сервера'}`)
    }
  }
  const copyText = async () => {
    const text = message.data?.text
    if (!text) return
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Нет буфера')
      await navigator.clipboard.writeText(text)
      setInfo('Текст плана скопирован — вставьте его в чат пациента')
    } catch {
      setInfo('Не получилось скопировать — браузер не дал доступ к буферу')
    }
  }

  if (printing) {
    return <PlanPrint patient={patient} steps={steps} variants={variants} initial={{ view, withPrices, note }} onClose={() => setPrinting(false)} />
  }

  const error = failure ? Object.values(failure.fieldErrors)[0] ?? failure.message : null
  const notDelivered = failure?.code === 'not-delivered' && where === 'TELEGRAM' && phone
  return (
    <Sheet label="Отправить план пациенту" title="📤 Отправить план пациенту" onClose={onClose}>
      {done ? (
        <div className="plan-send-done">
          <p className="tone-ok" role="status">✅ {done}</p>
          <div className="actions">
            <button type="button" className="btn primary" onClick={onClose}>Готово</button>
            <button type="button" className="btn ghost" onClick={() => { setDone(''); reset() }}>Отправить ещё</button>
          </div>
        </div>
      ) : (
        <div className="plan-send">
          <div className="plan-send-part">
            <span className="plan-send-label" id="plan-send-where">Куда</span>
            {bot || phone ? (
              <div className="segments" role="group" aria-labelledby="plan-send-where">
                <button type="button" aria-pressed={where === 'TELEGRAM'} disabled={!bot || pending} title={bot ? undefined : 'Пациент не пишет боту клиники'}
                  onClick={() => { reset(); setWhere('TELEGRAM') }}>✈️ Telegram</button>
                <button type="button" aria-pressed={where === 'WHATSAPP'} disabled={!phone || pending} title={phone ? undefined : 'Нет телефона'}
                  onClick={() => { reset(); setWhere('WHATSAPP') }}>💬 WhatsApp</button>
              </div>
            ) : null}
            {!bot && phone && <p className="hint small">Пациент не пишет боту клиники — только WhatsApp.</p>}
            {!bot && !phone && <p className="hint small">Пациент не в боте и без телефона — распечатайте план или скачайте PDF.</p>}
          </div>

          <div className="plan-send-part" role="radiogroup" aria-label="Как">
            <span className="plan-send-label" aria-hidden="true">Как</span>
            {HOWS.map((h) => {
              const off = h.how === 'link' && !linkable
              return (
                <label key={h.how} className={`plan-send-how${how === h.how ? ' on' : ''}${off ? ' off' : ''}`}>
                  <input type="radio" name="plan-send-how" value={h.how} checked={how === h.how} disabled={off || pending}
                    aria-label={h.name} onChange={() => { reset(); setHow(h.how) }} />
                  <span className="plan-send-ico" aria-hidden="true">{h.icon}</span>
                  <span className="plan-send-text">
                    <span className="plan-send-name">{h.name}</span>
                    <span className="plan-send-hint">{off ? 'Все этапы сделаны — согласовывать нечего' : h.hint}</span>
                  </span>
                </label>
              )
            })}
          </div>

          {way === 'link' && (
            <>
              <div className="plan-offer-fields">
                <label className="field"><span>Срок лечения, ориентировочно</span>
                  <input value={duration} maxLength={100} placeholder="например, 2–3 месяца" onChange={(e) => setDuration(e.target.value)} />
                </label>
                <label className="field"><span>Цены действительны до</span>
                  <DateInput aria-label="Цены действительны до" value={validUntil} min={today} max={addDays(today, 180)}
                    onChange={(e) => setValidUntil(e.target.value)} />
                </label>
              </div>
              <details className="plan-send-preview">
                <summary>🔍 Как увидит пациент</summary>
                <div className="plan-offer-preview" aria-label="Предпросмотр плана">
                  {variants ? <OfferVariants variants={variants} validUntil={validUntil} duration={duration.trim()} />
                    : <OfferDoc steps={steps.filter((s) => !s.doneAt)} validUntil={validUntil} duration={duration.trim()} />}
                </div>
              </details>
            </>
          )}

          {way !== 'link' && (
            <div className="plan-send-sheet" role="group" aria-label="Лист">
              <div className="segments" role="group" aria-label="Вид плана">
                <button type="button" aria-pressed={view === 'stages'} onClick={() => setView('stages')}>По этапам</button>
                <button type="button" aria-pressed={view === 'teeth'} onClick={() => setView('teeth')}>По зубам</button>
                {prioritized && <button type="button" aria-pressed={view === 'priority'} onClick={() => setView('priority')}>По срочности</button>}
              </div>
              {steps.some((s) => s.priceSom != null) && (
                <label className="check"><input type="checkbox" checked={withPrices} onChange={(e) => setWithPrices(e.target.checked)} /> С ценами</label>
              )}
              <textarea aria-label="Примечание на листе" rows={2} maxLength={1000} placeholder="Примечание — будет под планом"
                value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}

          {imageFailed && <p className="error small" role="alert">Картинка не получилась на этом устройстве — отправим PDF</p>}
          {way === 'image' && png.ready && <img className="plan-send-thumb" src={png.ready.url} alt="Лист картинкой: план лечения" />}
          {way === 'pdf' && pdf.error && <p className="error small" role="alert">PDF не получился: {pdf.error}</p>}

          {where && (
            <div className="actions plan-send-go">
              <button type="button" className="btn primary" disabled={pending || preparing || (where === 'WHATSAPP' && whatsappFileBlocked)} onClick={go}>
                {`Отправить в ${WHERE_TEXT[where]} ${HOW_WORD[way]}`}
              </button>
              {preparing && (
                <span className="hint small" role="status"><span className="spinner" aria-hidden="true" /> {way === 'image' ? 'Готовим картинку…' : 'Готовим PDF…'}</span>
              )}
            </div>
          )}
          {where === 'WHATSAPP' && whatsappFileBlocked && (
            <p className="hint small">В WhatsApp файлом — из Tish в браузере телефона или на компьютере. Отсюда — ссылкой.</p>
          )}
          {where === 'WHATSAPP' && way === 'image' && !whatsappFileBlocked && (
            <p className="hint small">{canCopyImage() ? 'Откроется чат пациента, картинка уже в буфере — там «Вставить» и отправить.' : 'Откроется «Поделиться» → WhatsApp → чат пациента.'}</p>
          )}
          {error && <p className="error small" role="alert">{error}</p>}
          {notDelivered && (
            <button type="button" className="btn small" onClick={() => { reset(); setWhere('WHATSAPP'); if (way === 'link') offer.mutate('WHATSAPP') }}>
              Отправить в WhatsApp
            </button>
          )}

          <div className="actions plan-send-more" role="group" aria-label="Ещё">
            {canPrint() && <button type="button" className="btn ghost" onClick={() => setPrinting(true)}>🖨 Распечатать</button>}
            {!tma && <button type="button" className="btn ghost" onClick={() => void downloadPdf()}>⬇ Скачать PDF</button>}
            <button type="button" className="btn ghost" disabled={!message.data?.text} onClick={() => void copyText()}>Скопировать текст</button>
          </div>
          {info && <p className="hint small" role="status">{info}</p>}
        </div>
      )}
      {/* Лист для картинки — за краем экрана, прямо в body: внутри окна (анимация, прокрутка) он рисовался бы криво */}
      {how === 'image' && !done && createPortal(
        <div className="sheet-capture" aria-hidden="true">
          <PaperSheet format="a4" sheetRef={sheet}>
            <PlanPaper patient={patient} steps={steps} variants={variants} view={view} withPrices={withPrices} note={typed} />
          </PaperSheet>
        </div>,
        document.body,
      )}
    </Sheet>
  )
}
