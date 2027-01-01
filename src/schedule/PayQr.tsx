import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { Loading, Spinner } from '../layout/Loading'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { haptic, openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { somText } from '../lib/time'
import { useClinicBank } from '../lib/bank'
import { hasPayQrAmount, payQrDue, useBankQr } from './payQrModel'
import { refreshAppointmentData } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']
type View = Schemas['PayQrServicePayQrView']
type Link = Schemas['PayQrServicePayQrLink']
type BankPayment = Schemas['AcquiringServiceBankPaymentView']

/**
 * «📱 QR на оплату» (2026-12-10): QR банка клиники уже с суммой, которую посчитал сервер, — пациент сканирует его
 * в приложении любого банка КР и не вводит сумму сам. Кнопка — только когда клиника добавила QR банка (или у врача
 * приёма свой) и есть что платить. Деньги приходят на счёт клиники; «✅ Оплатил — отметить» открывает обычную
 * оплату со способом «Перевод» ({@code onPaid}) — второго пути отметить оплату нет.
 */
export function PayQrButton({ a, onPaid, primary = false }: { a: Appointment; onPaid: () => void; primary?: boolean }) {
  const bank = useBankQr()
  // Банк клиники с API (этап 2): QR создаёт банк — кнопка есть и без QR клиники
  const live = useClinicBank()
  const [open, setOpen] = useState(false)
  const ready = Boolean(bank.data?.link) || (bank.data?.doctorIds ?? []).includes(a.doctorId) || Boolean(live.data?.working)
  if (!ready || !hasPayQrAmount(a)) return null
  return (
    <>
      <button type="button" className={primary ? 'btn primary' : 'btn'} onClick={() => setOpen(true)}>
        <span aria-hidden="true">📱</span> QR на оплату</button>
      {open && <PayQrSheet a={a} onClose={() => setOpen(false)} onPaid={() => { setOpen(false); onPaid() }} />}
    </>
  )
}

/**
 * Окно с QR: крупно сумма и код — экран поворачивают к пациенту; ниже — «Оплатил — отметить» и «Отправить ссылку».
 *
 * QR никогда не берём из памяти (владелец 2027-01-01: «8 тыс за услугу, а QR 4 тыс показывает»): услугу поменяли, а
 * версия приёма от этого не растёт — и полминуты показывался прежний QR. Теперь ключ — сумма к оплате, и ответ живёт,
 * только пока окно открыто: сумма та, которую сервер насчитал сейчас.
 */
export function PayQrSheet({ a, onClose, onPaid }: { a: Appointment; onClose: () => void; onPaid: () => void }) {
  const client = useQueryClient()
  const due = payQrDue(a)
  const view = useQuery<View, ApiError>({
    queryKey: ['pay-qr', a.id, due],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/pay-qr', { params: { path: { id: a.id } } })),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  // Сервер насчитал не то, что видно в карточке, — приём поменяли с другого устройства: карточку перечитываем
  const amount = view.data?.amountSom
  useEffect(() => {
    if (amount != null && amount !== due) refreshAppointmentData(client, ['appointment'])
  }, [amount, due, client])
  return (
    <Sheet label="QR на оплату" title="QR на оплату" onClose={onClose}>
      {view.isPending && <Loading />}
      {view.error && <p className="error" role="alert">{view.error.message}</p>}
      {/* Сумма сменилась при открытом окне — готовый текст ссылки с прежней суммой уходит вместе с ней */}
      {view.data && <PayQrBody key={view.data.amountSom} a={a} view={view.data} onPaid={onPaid} />}
    </Sheet>
  )
}

function PayQrBody({ a, view, onPaid }: { a: Appointment; view: View; onPaid: () => void }) {
  const code = useQr(view.qr ?? null)
  return (
    <div className="pay-qr-screen">
      <p className="pay-qr-clinic">{view.doctorName ? `${view.doctorName} · ${view.clinicName}` : view.clinicName}</p>
      <p className="pay-qr-sum num" aria-label="К оплате">{somText(view.amountSom)}</p>
      <div className="pay-qr-plate">
        {code && code !== 'error' ? <QrSvg qr={code} label={`QR на оплату ${somText(view.amountSom)}`} />
          : code === 'error' ? <span className="hint">QR не открылся — обновите страницу</span> : <Spinner />}
      </div>
      <p className="pay-qr-how">Отсканируйте в приложении любого банка — сумма уже вписана</p>
      {(view.recipient || view.bankName) && (
        <p className="hint small">Получатель: {[view.recipient, view.bankName].filter(Boolean).join(' · ')}
          {view.visitDate ? ` · приём ${dayMonth(view.visitDate)}` : ''}</p>
      )}
      {view.bankPaymentId != null
        ? <BankStatus a={a} paymentId={view.bankPaymentId} onPaid={onPaid} />
        : <button type="button" className="btn primary pay-qr-paid" onClick={onPaid}>✅ Оплатил — отметить</button>}
      <SendLink a={a} />
    </div>
  )
}

/** Как часто спрашивать «пришла ли оплата» и сколько ждать, пока окно открыто: банк обычно сообщает за секунды. */
export const BANK_POLL_MS = 3_000
const BANK_POLL_FOR_MS = 15 * 60_000

/**
 * QR создал банк клиники (этап 2) — он сам сообщит об оплате: «⏳ Ждём оплату…» → «✅ Оплата пришла» (оплата уже в
 * карточке и кассе, отмечать не нужно). Спрашиваем раз в 3 секунды, только пока окно открыто, ждём оплату и не дольше
 * 15 минут; дальше — «Отметить вручную», как с обычным QR.
 */
function BankStatus({ a, paymentId, onPaid }: { a: Appointment; paymentId: number; onPaid: () => void }) {
  const client = useQueryClient()
  const [since] = useState(() => Date.now())
  // 15 минут без ответа банка — перестаём спрашивать и пишем «Оплаты не видно» (таймер, а не Date.now() при отрисовке)
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setTimedOut(true), BANK_POLL_FOR_MS)
    return () => window.clearTimeout(t)
  }, [])
  const status = useQuery<BankPayment, ApiError>({
    queryKey: ['bank-payment', a.id, paymentId],
    queryFn: () => unwrap(api.GET('/api/appointments/{id}/bank-payment', { params: { path: { id: a.id } } })),
    refetchInterval: (q) => (q.state.data?.status === 'WAITING' || !q.state.data) && Date.now() - since < BANK_POLL_FOR_MS
      ? BANK_POLL_MS : false,
  })
  const state = status.data?.id === paymentId ? status.data.status : 'WAITING'
  // Пришла — карточка, день и касса перечитываются сами
  useEffect(() => {
    if (state !== 'PAID') return
    haptic('success')
    refreshAppointmentData(client, ['appointment'])
  }, [state, client])
  if (state === 'PAID') {
    return <p className="pay-bank-state ok" role="status">✅ Оплата пришла — уже в карточке и кассе</p>
  }
  if (state === 'MISMATCH') {
    return (
      <div className="pay-bank-state warn" role="status">
        <p>⚠️ {status.data?.note ?? 'Оплата пришла, но не сошлась — проверьте'}</p>
        <button type="button" className="btn" onClick={onPaid}>Отметить вручную</button>
      </div>
    )
  }
  const late = state === 'EXPIRED' || timedOut
  return (
    <div className="pay-bank-state wait" role="status">
      <p>{late ? 'Оплаты не видно — проверьте в приложении банка' : <><Spinner /> Ждём оплату… банк сообщит сам</>}</p>
      <button type="button" className="link" onClick={onPaid}>Оплатил другим способом — отметить вручную</button>
    </div>
  )
}

/** 2026-12-10 → «10.12» (дата приёма уже по Бишкеку). */
function dayMonth(date: string): string {
  const [, m, d] = date.split('-')
  return `${d}.${m}`
}

/** «Отправить ссылку»: пациента нет рядом — ссылка на страницу с QR и суммой; в тексте только клиника, сумма и дата. */
function SendLink({ a }: { a: Appointment }) {
  const [status, setStatus] = useState('')
  const link = useMutation<Link, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/pay-qr/link', { params: { path: { id: a.id } } })),
  })
  const telegram = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/appointments/{id}/pay-qr/telegram', { params: { path: { id: a.id } } })),
    onSuccess: () => { setStatus('Отправлено в Telegram'); haptic('success') },
    onError: () => haptic('error'),
  })
  const phone = a.patient?.phone
  const whatsapp = (text: string) => {
    if (!phone) return
    openLink(whatsappUrl(phone, text))
    setStatus('Открыли WhatsApp с текстом — нажмите там «Отправить»')
  }
  if (!link.data) {
    return (
      <>
        <button type="button" className="btn ghost" disabled={link.isPending} onClick={() => link.mutate()}>📤 Отправить ссылку пациенту</button>
        {link.error && <p className="error small" role="alert">{link.error.message}</p>}
      </>
    )
  }
  const fallback = telegram.error?.problem.code === 'not-delivered'
  return (
    <div className="pay-qr-send" role="group" aria-label="Отправить ссылку пациенту">
      {link.data.telegram && (
        <button type="button" className="btn" disabled={telegram.isPending} onClick={() => { setStatus(''); telegram.mutate() }}>✈️ В Telegram</button>
      )}
      {phone && <button type="button" className="btn" onClick={() => whatsapp(link.data.text ?? '')}>💬 В WhatsApp</button>}
      {!link.data.telegram && !phone && <p className="hint small">Ни Telegram, ни телефона у пациента — покажите QR на экране.</p>}
      {status && <p className="tone-ok small" role="status">{status}</p>}
      {telegram.error && <p className="error small" role="alert">{telegram.error.message}{fallback && phone ? ' — отправьте в WhatsApp' : ''}</p>}
    </div>
  )
}
