import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { Sheet } from '../layout/Sheet'
import { Loading } from '../layout/Loading'
import { QrSvg } from '../lib/QrSvg'
import { useQr } from '../lib/qr'
import { timeOf } from '../lib/time'

/**
 * «QR для прихода» (2026-12-18): руководитель открывает экран у кассы, сотрудник наводит камеру телефона — в табеле
 * дня появляется время прихода. Код меняется каждые 30 секунд (бэкенд, AttendanceQr): снимок экрана через минуту
 * уже не работает. На оклад приход не влияет — только отметка и время.
 */
export function CheckInQrButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}><span aria-hidden="true">📲</span> QR для прихода</button>
      {open && <CheckInQrSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function CheckInQrSheet({ onClose }: { onClose: () => void }) {
  const view = useQuery({
    queryKey: ['checkin-qr'],
    queryFn: () => unwrap(api.GET('/api/salaries/timesheet/qr')),
    // Код живёт 30 секунд — обновляем чаще, чтобы на экране он всегда был свежим
    refetchInterval: 10_000,
  })
  const token = view.data?.token
  const qr = useQr(token ? `${window.location.origin}/?checkin=${token}` : null)
  const today = view.data?.today ?? []
  return (
    <Sheet label="QR для прихода" title="QR для прихода" onClose={onClose}>
      <p className="hint">Оставьте этот экран у кассы. Сотрудник наводит камеру телефона на код — приход отмечается в табеле. Код меняется каждые полминуты.</p>
      {view.isPending ? <Loading />
        : view.error ? <p className="error" role="alert">{view.error.message}</p>
          : qr === 'error' ? <p className="error" role="alert">Не получилось нарисовать код — обновите страницу</p>
            : qr ? <div className="pay-qr-screen"><div className="pay-qr-plate"><QrSvg qr={qr} label="QR для отметки прихода" /></div></div> : <Loading />}
      <h4>Сегодня пришли</h4>
      {today.length === 0
        ? <p className="hint">Пока никто не отметился.</p>
        : <ul className="checkin-list" aria-label="Сегодня пришли">
          {today.map((a) => <li key={`${a.name}-${a.arrivedAt}`}><span>{a.name}</span> <b className="num">{timeOf(a.arrivedAt!)}</b></li>)}
        </ul>}
    </Sheet>
  )
}
