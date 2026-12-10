import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { somText } from '../lib/time'
import { linkTranslator } from '../patient/linkTexts'
import { payToken } from './payToken'
import { getJson, useSiteLang } from './web'

type Page = Schemas['PayRequisitesPage']

/**
 * QR для оплаты по ссылке из напоминания о долге в WhatsApp (V225 бэкенда): /pay/<токен>. Картинку ссылкой wa.me не
 * приложить — пациент открывает эту страницу. На ней только QR, клиника (и врач, если QR его) и реквизиты: ни имени
 * пациента, ни суммы — сумма есть в самом сообщении. Клиника заменила QR — старая ссылка больше не открывается.
 *
 * Ссылка «QR на оплату» из карточки приёма (V401 бэкенда) — та же страница, но с суммой: сервер каждый раз отдаёт,
 * сколько осталось заплатить за приём, и QR банка клиники уже с этой суммой (рисуем его здесь); оплачено —
 * «Оплачено — спасибо». Пациента и услуг нет и тут.
 */
export function PayPage() {
  const token = payToken()
  const [lang, setLang] = useSiteLang()
  const t = linkTranslator(lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/pay/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  return (
    <main className="site-page review-page pay-page">
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{t('payGone')}</p>}
      {state === 'offline' && <p role="alert">{t('noConnection')}</p>}
      {state === 'ok' && page && page.amountSom != null && <DuePay page={page} t={t} />}
      {state === 'ok' && page && page.amountSom == null && (
        <>
          <header className="review-head">
            <p className="review-clinic">{page.clinicName}</p>
            {page.doctorName && <p className="hint">{t('payDoctor', { doctor: page.doctorName })}</p>}
          </header>
          <section className="review-ask" aria-labelledby="pay-title">
            <h1 id="pay-title">{t('payTitle')}</h1>
            <img className="pay-page-qr" src={`/web/pay/${token}/qr`} alt={t('payTitle')} />
            <p className="hint">{t('payScan')}</p>
            {page.details && (
              <div className="pay-details">
                <h2>{t('payDetails')}</h2>
                <p>{page.details}</p>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  )
}

/** Сумма к оплате и QR банка с ней — ссылка «QR на оплату». */
function DuePay({ page, t }: { page: Page; t: ReturnType<typeof linkTranslator> }) {
  const code = useQr(page.paid ? null : page.bankQr ?? null)
  const date = page.visitDate ? page.visitDate.split('-').reverse().slice(0, 2).join('.') : ''
  return (
    <>
      <header className="review-head">
        <p className="review-clinic">{page.clinicName}</p>
        {page.doctorName && <p className="hint">{t('payDoctor', { doctor: page.doctorName })}</p>}
      </header>
      <section className="review-ask" aria-labelledby="pay-title">
        {page.paid ? (
          <>
            <h1 id="pay-title">{t('payPaid')}</h1>
            <p className="hint">{t('payPaidHint')}</p>
          </>
        ) : (
          <>
            <h1 id="pay-title">{t('payDue', { sum: somText(page.amountSom ?? 0) })}</h1>
            {date && <p className="hint">{t('payVisit', { date })}</p>}
            {page.bankQr ? (
              <>
                <div className="pay-page-qr pay-page-qr-code">
                  {code && code !== 'error' && <QrSvg qr={code} label={t('payDue', { sum: somText(page.amountSom ?? 0) })} />}
                </div>
                <p className="hint">{t('payDueScan')}</p>
                {page.bankName && page.bankQr.startsWith('https://') && (
                  <a className="btn" href={page.bankQr} rel="noopener noreferrer">{t('payOpenBank', { bank: page.bankName })}</a>
                )}
              </>
            ) : <p>{t('payNoQr')}</p>}
            {page.details && (
              <div className="pay-details">
                <h2>{t('payDetails')}</h2>
                <p>{page.details}</p>
              </div>
            )}
          </>
        )}
      </section>
    </>
  )
}
