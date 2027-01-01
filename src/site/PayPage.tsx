import { useCallback, useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { copyText } from '../lib/clipboard'
import { useQr, type Qr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { somText } from '../lib/time'
import { useMedia } from '../lib/useMedia'
import { linkTranslator } from '../patient/linkTexts'
import { payToken } from './payToken'
import { getJson, postJson, useSiteLang } from './web'

type Page = Schemas['PayRequisitesPage']
type T = ReturnType<typeof linkTranslator>

/**
 * Телефон (или планшет): пациент открыл ссылку на том же устройстве, где банк, — отсканировать QR со своего же экрана
 * нельзя. Тогда главное — кнопка банка и «Сохранить QR», а сам QR свёрнут; на компьютере QR крупно первым, как раньше.
 */
const PHONE = '(pointer: coarse), (max-width: 760px)'

/**
 * Страница оплаты по ссылке tish.kg/pay/<токен> (без входа).
 *
 * - QR из напоминания о долге (V225 бэкенда): клиника (и врач, если QR его), картинка QR и реквизиты — без пациента и
 *   суммы (сумма в самом сообщении). Есть ссылка QR банка — ещё кнопка «Оплатить в <банк>», сумму пациент вводит сам.
 * - Ссылка «QR на оплату» за приём (V401): сервер каждый раз отдаёт, сколько осталось, и QR банка уже с этой суммой;
 *   «Я оплатил(а)» (V444) — клинике 🔔, оплату отмечает сотрудник. Оплачено — «Оплачено — спасибо».
 *
 * На телефоне (2026-12-12, владелец: «открывают — а там только QR»): сумма → «Оплатить в <банк>» (ссылка QR открывает
 * приложение банка) → «Сохранить QR в галерею» (картинка с суммой и клиникой; Web Share API, где нет — скачивание) →
 * «У меня другой банк» (шаги) → реквизиты с копированием → QR под «Показать QR». Пациента и услуг на странице нет.
 */
export function PayPage() {
  const token = payToken()
  const [lang, setLang] = useSiteLang()
  const t = linkTranslator(lang)
  const phone = useMedia(PHONE)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')

  const load = useCallback(() => {
    if (!token) return
    void getJson<Page>(`/web/pay/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])
  useEffect(load, [load])
  // Вернулись на страницу (заплатили в приложении банка или врач поправил услугу) — сумма и «Оплачено» свежие. Связи нет —
  // остаётся то, что было: реквизиты нужны и без интернета
  useEffect(() => {
    if (!token) return
    const back = () => {
      if (document.visibilityState !== 'visible') return
      void getJson<Page>(`/web/pay/${token}`).then(({ data }) => {
        if (!data) return
        setPage(data)
        setState('ok')
      })
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [token])

  return (
    <main className={`site-page review-page pay-page${phone ? ' pay-phone' : ''}`}>
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{t('payGone')}</p>}
      {state === 'offline' && <p role="alert">{t('noConnection')}</p>}
      {state === 'ok' && page && token && (
        <>
          <header className="review-head">
            <p className="review-clinic">{page.clinicName}</p>
            {page.doctorName && <p className="hint">{t('payDoctor', { doctor: page.doctorName })}</p>}
          </header>
          {page.amountSom != null
            ? <DuePay page={page} token={token} t={t} phone={phone} onPage={setPage} reload={load} />
            : <QrOnlyPay page={page} token={token} t={t} phone={phone} />}
        </>
      )}
    </main>
  )
}

/** Сумма к оплате и QR банка с ней — ссылка «QR на оплату» за приём. */
function DuePay({ page, token, t, phone, onPage, reload }: {
  page: Page; token: string; t: T; phone: boolean; onPage: (p: Page) => void; reload: () => void
}) {
  const amount = page.amountSom ?? 0
  const code = useQr(page.paid ? null : page.bankQr ?? null)
  const qr = code && code !== 'error' ? code : null
  const file = useQrFile(qr, somText(amount), page.clinicName ?? '')
  const date = page.visitDate ? page.visitDate.split('-').reverse().slice(0, 2).join('.') : ''

  if (page.paid) {
    return (
      <section className="review-ask" aria-labelledby="pay-title">
        <h1 id="pay-title">{t('payPaid')}</h1>
        <p className="hint">{t('payPaidHint')}</p>
      </section>
    )
  }
  const qrBlock = page.bankQr && (
    <div className="pay-page-qr pay-page-qr-code">
      {qr && <QrSvg qr={qr} label={t('payDue', { sum: somText(amount) })} />}
    </div>
  )
  return (
    <section className="review-ask pay-due" aria-labelledby="pay-title">
      <h1 id="pay-title" className="pay-sum">{t('payDue', { sum: somText(amount) })}</h1>
      <div className="pay-sum-row">
        {date && <p className="hint">{t('payVisit', { date })}</p>}
        <CopyButton value={String(amount)} label={t('payCopySum')} t={t} />
      </div>
      {!page.bankQr && <p>{t('payNoQr')}</p>}
      {page.bankQr && !phone && (
        <>
          {qrBlock}
          <p className="hint">{t('payDesktopScan')}</p>
        </>
      )}
      {page.bankQr && phone && <BankButton link={page.bankQr} bank={page.bankName} withSum t={t} />}
      {page.bankQr && <SaveQr file={file} phone={phone} t={t} />}
      {page.bankQr && <OtherBank withSum t={t} />}
      {page.details && <Requisites details={page.details} t={t} />}
      {page.bankQr && phone && (
        <details className="pay-more">
          <summary>{t('payShowQr')}</summary>
          {qrBlock}
        </details>
      )}
      <ReportPaid page={page} token={token} t={t} onPage={onPage} reload={reload} />
    </section>
  )
}

/** QR без суммы из напоминания о долге (картинка, которую загрузила клиника). «Я оплатил(а)» тут нет: какой приём — неизвестно. */
function QrOnlyPay({ page, token, t, phone }: { page: Page; token: string; t: T; phone: boolean }) {
  const image = `/web/pay/${token}/qr`
  const file = useImageFile(image)
  const img = <img className="pay-page-qr" src={image} alt={t('payTitle')} />
  return (
    <section className="review-ask" aria-labelledby="pay-title">
      <h1 id="pay-title">{t('payTitle')}</h1>
      {!phone && (
        <>
          {img}
          <p className="hint">{t('payScan')}</p>
        </>
      )}
      {phone && page.bankQr && <BankButton link={page.bankQr} bank={page.bankName} withSum={false} t={t} />}
      <SaveQr file={file} phone={phone} t={t} />
      <OtherBank withSum={false} t={t} />
      {page.details && <Requisites details={page.details} t={t} />}
      {phone && (
        <details className="pay-more">
          <summary>{t('payShowQr')}</summary>
          {img}
        </details>
      )}
    </section>
  )
}

/**
 * Кнопка «Оплатить в MBank» пока скрыта (решение владельца 2026-12-13): ссылка из QR МБанка (pay.payqr.kg) у пациентов
 * открывалась в Safari с ошибкой, а не в приложении. Главное действие на телефоне — «Сохранить QR» и оплата по нему.
 * Вернуть — true, когда банк даст ссылку, которая надёжно открывает приложение.
 */
const BANK_APP_BUTTON = false

/**
 * «Оплатить в MBank»: ссылка из QR банка (https://…mbank.kg/…#данные). На телефоне с приложением этого банка откроется
 * приложение (универсальная ссылка) — сразу с суммой; другой банк — «У меня другой банк» ниже.
 */
function BankButton({ link, bank, withSum, t }: { link: string; bank?: string | null; withSum: boolean; t: T }) {
  if (!BANK_APP_BUTTON || !link.startsWith('https://')) return null
  return (
    <div className="pay-bank">
      <a className="btn primary pay-bank-btn" href={link} rel="noopener noreferrer">
        {bank ? t('payBankButton', { bank }) : t('payBankButtonAny')}
      </a>
      {bank && <p className="hint small">{t(withSum ? 'payBankHint' : 'payBankHintNoSum', { bank })}</p>}
    </div>
  )
}

/** «Сохранить QR в галерею»: на телефоне — меню «Поделиться» с картинкой («Сохранить изображение»), иначе — скачать файл. */
function SaveQr({ file, phone, t }: { file: File | null; phone: boolean; t: T }) {
  const [state, setState] = useState<'idle' | 'saved' | 'failed'>('idle')
  const save = async () => {
    if (!file) {
      setState('failed')
      return
    }
    const result = await saveFile(file, phone)
    if (result !== 'cancelled') setState(result === 'failed' ? 'failed' : 'saved')
  }
  return (
    <div className="pay-save">
      <button type="button" className={BANK_APP_BUTTON ? 'btn pay-save-btn' : 'btn primary pay-save-btn'} onClick={() => void save()}>
        <span aria-hidden="true">⬇️</span> {t('paySaveQr')}</button>
      {state === 'idle' && <p className="hint small">{t('paySaveHint')}</p>}
      {state === 'saved' && <p className="hint small" role="status">{t('paySaved')}</p>}
      {state === 'failed' && <p className="hint small" role="alert">{t('paySaveFailed')}</p>}
    </div>
  )
}

/** «У меня другой банк»: как оплатить сохранённым QR — общими словами, без выдуманных пунктов меню. */
function OtherBank({ withSum, t }: { withSum: boolean; t: T }) {
  return (
    <details className="pay-more pay-other">
      <summary>{t('payOtherBank')}</summary>
      <ol>
        <li>{t('payOtherStep1')}</li>
        <li>{t('payOtherStep2')}</li>
        <li>{t('payOtherStep3')}</li>
        <li>{t(withSum ? 'payOtherStep4' : 'payOtherStep4NoSum')}</li>
      </ol>
      <p className="hint small">{t('payOtherBanks')}</p>
      <p className="hint small">{t('payOtherNoGallery')}</p>
    </details>
  )
}

/** Реквизиты клиники текстом и кнопки «Скопировать» для номеров (телефон, счёт) — перевести вручную. */
function Requisites({ details, t }: { details: string; t: T }) {
  const numbers = copyableNumbers(details)
  return (
    <div className="pay-details">
      <h2>{t('payDetails')}</h2>
      <p>{details}</p>
      {numbers.length > 0 && (
        <div className="pay-copy-row">
          {numbers.map((n) => <CopyButton key={n} value={n.replace(/[\s()-]/g, '')} label={t('payCopy', { value: n })} t={t} />)}
        </div>
      )}
    </div>
  )
}

/** «Я оплатил(а)»: клинике 🔔, оплату она отметит сама, проверив деньги. Уже сообщил — «Клиника проверит». */
function ReportPaid({ page, token, t, onPage, reload }: {
  page: Page; token: string; t: T; onPage: (p: Page) => void; reload: () => void
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'failed'>('idle')
  if (page.reported) return <p className="pay-reported" role="status">{t('payReported')}</p>
  const send = async () => {
    setState('sending')
    const { status, data } = await postJson<Page>(`/web/pay/${token}/reported`, {})
    if (data) {
      onPage(data)
      setState('idle')
    } else if (status === 409 || status === 404) {
      // Уже оплачено (или ссылку заменили) — показать как есть
      reload()
      setState('idle')
    } else {
      setState('failed')
    }
  }
  return (
    <div className="pay-report">
      <p className="hint small">{t('payReportHint')}</p>
      <button type="button" className="btn pay-report-btn" disabled={state === 'sending'} onClick={() => void send()}>
        <span aria-hidden="true">✅</span> {t('payReport')}</button>
      {state === 'failed' && <p className="hint small" role="alert">{t('payReportFailed')}</p>}
    </div>
  )
}

function CopyButton({ value, label, t }: { value: string; label: string; t: T }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const id = window.setTimeout(() => setDone(false), 2000)
    return () => window.clearTimeout(id)
  }, [done])
  return (
    <button type="button" className="btn small pay-copy" onClick={() => void copyText(value).then(setDone)}>
      {done ? t('payCopied') : label}
    </button>
  )
}

/** Номера в реквизитах, которые удобно скопировать: телефон или счёт (от 9 цифр), до четырёх. */
function copyableNumbers(details: string): string[] {
  const found = details.match(/\+?\d[\d ()-]{6,}\d/g) ?? []
  return [...new Set(found.map((s) => s.trim()))].filter((s) => s.replace(/\D/g, '').length >= 9).slice(0, 4)
}

/** Отдать файл: на телефоне — меню «Поделиться» (там «Сохранить изображение»), иначе или не вышло — скачать. */
async function saveFile(file: File, phone: boolean): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean }
  if (phone && typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}

/**
 * PNG для галереи: QR на белом и под ним сумма и клиника — чтобы в галерее было видно, что это за картинка. Готовим заранее:
 * iOS даёт «Поделиться» только сразу по нажатию, ждать рисования нельзя.
 */
function useQrFile(qr: Qr | null, sum: string, clinic: string): File | null {
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    if (!qr) return
    let alive = true
    void qrPng(qr, sum, clinic).then((f) => { if (alive) setFile(f) })
    return () => { alive = false }
  }, [qr, sum, clinic])
  return file
}

/** Картинка QR клиники с сервера — файлом, чтобы «Сохранить» сработало сразу по нажатию. */
function useImageFile(src: string): File | null {
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    let alive = true
    fetch(src)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!alive || !blob) return
        const ext = blob.type.split('/')[1] || 'png'
        setFile(new File([blob], `qr-oplata.${ext}`, { type: blob.type || 'image/png' }))
      })
      .catch(() => undefined)
    return () => { alive = false }
  }, [src])
  return file
}

const CELL = 12
const QUIET = 4

async function qrPng(qr: Qr, sum: string, clinic: string): Promise<File | null> {
  const side = (qr.size + QUIET * 2) * CELL
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side + 150
  const ctx = canvas.getContext('2d')
  if (!ctx || typeof Path2D === 'undefined') return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(QUIET * CELL, QUIET * CELL)
  ctx.scale(CELL, CELL)
  ctx.fillStyle = '#0F2A30'
  ctx.fill(new Path2D(qr.path))
  ctx.restore()
  ctx.fillStyle = '#0F2A30'
  ctx.textAlign = 'center'
  ctx.font = '600 52px "Golos Text", system-ui, sans-serif'
  ctx.fillText(sum, side / 2, side + 40, side - 40)
  ctx.font = '32px "Golos Text", system-ui, sans-serif'
  ctx.fillText(clinic, side / 2, side + 100, side - 40)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  return blob ? new File([blob], 'qr-oplata.png', { type: 'image/png' }) : null
}

