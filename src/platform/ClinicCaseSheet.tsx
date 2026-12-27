import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { api, unwrap } from '../api/client'
import { useBack } from '../lib/back'
import { copyText } from '../lib/clipboard'
import { LOGO } from '../lib/logo'
import { shortDate, somText, todayIn } from '../lib/time'
import { Loading } from '../layout/Loading'
import { CloseButton } from '../layout/SheetHead'
import { canPrint } from '../print/paper'
import '../print/print.css'
import './clinicCase.css'
import {
  CASE_PERIODS, caseName, caseText, channelName, patientsText, periodDates, periodText, share, type CasePeriod, type ClinicCase,
} from './clinicCase'

/**
 * «Кейс клиники» (бэкенд `GET /api/platform/clinics/{id}/case`, только владелец платформы): лист-отчёт поверх «Платформы» —
 * что Tish дал клинике за месяц, 3 месяца или с начала работы. Только итоговые цифры, без пациентов; название можно скрыть
 * («Стоматология в Бишкеке»). Отправить клиенту: «🖨 Печать / PDF» (печать браузера: только лист, белый, A4) или
 * «Скопировать текстом» — 3–6 строк для WhatsApp. Всё считает сервер; каждый кейс — строка в журнале клиники.
 */
export function ClinicCaseSheet({ id, onClose }: { id: number; onClose: () => void }) {
  const [period, setPeriod] = useState<CasePeriod>('QUARTER')
  const [hideName, setHideName] = useState(false)
  const [copied, setCopied] = useState('')
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useBack(onClose)
  useEffect(() => {
    document.body.classList.add('printing')
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.classList.remove('printing')
    }
  }, [])
  const data = useQuery({
    queryKey: ['platform-case', id, period],
    queryFn: () => unwrap(api.GET('/api/platform/clinics/{id}/case', { params: { path: { id }, query: { period } } })),
  })
  const c = data.data
  const copy = async () => {
    if (!c) return
    setCopied((await copyText(caseText(c, hideName))) ? 'Скопировано — вставьте в WhatsApp' : 'Не получилось скопировать')
  }

  return createPortal(
    <div className="print-root" role="dialog" aria-label="Кейс клиники">
      <style>{'@media print { @page { size: A4; margin: 12mm } }'}</style>
      <div className="print-toolbar case-toolbar">
        <h2>Кейс клиники</h2>
        <div className="segments" role="group" aria-label="Период">
          {CASE_PERIODS.map((p) => (
            <button key={p.value} type="button" aria-pressed={period === p.value} onClick={() => { setPeriod(p.value); setCopied('') }}>{p.label}</button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={hideName} onChange={(e) => { setHideName(e.target.checked); setCopied('') }} /> Скрыть название
        </label>
        <button type="button" className="btn" disabled={!c} onClick={() => void copy()}>📋 Скопировать текстом</button>
        {canPrint() && <button type="button" className="btn primary" disabled={!c} onClick={() => window.print()}>🖨 Печать / PDF</button>}
        <CloseButton className="print-x" onClick={onClose} />
        {copied && <p className="hint case-copied" role="status">{copied}</p>}
      </div>
      <article className="print-sheet case-sheet">
        {data.isPending ? <Loading /> : data.error ? <p className="error">{data.error.message}</p> : c && <CaseBody c={c} hideName={hideName} />}
      </article>
    </div>,
    document.body,
  )
}

function CaseBody({ c, hideName }: { c: ClinicCase; hideName: boolean }) {
  const t = c.fromTish
  const w = c.work
  const remindedNoShow = share(w.remindedNoShow, w.reminded)
  const plainNoShow = share(w.notRemindedNoShow, w.notReminded)
  const confirmed = share(w.confirmed, w.reminded)
  return (
    <>
      <header className="case-head">
        <div>
          <p className="case-brand">Tish · кейс клиники</p>
          <h1>{caseName(c, hideName)}</h1>
          <p className="case-period">{periodText(c.period)} · {periodDates(c)}</p>
        </div>
        <img src={LOGO} alt="" width={48} height={48} />
      </header>

      <section aria-label="Пациенты через Tish">
        <h2>Пациенты через Tish</h2>
        <div className="case-tiles">
          <div className="case-tile"><b className="num">{t.newPatients}</b><span>новых пациентов</span></div>
          <div className="case-tile"><b className="num">{t.visits}</b><span>состоявшихся приёмов у них</span></div>
          <div className="case-tile"><b className="num">{somText(t.revenueSom)}</b><span>выручка (оплачено)</span></div>
        </div>
        <p className="case-note">
          Дошли до приёма {t.came} из {t.newPatients}, записей на приём {t.appointments}
          {t.allNewPatients > 0 ? ` · всего новых пациентов в клинике ${t.allNewPatients}, через Tish — ${share(t.newPatients, t.allNewPatients)}%` : ''}.
        </p>
        {t.channels.length > 0 && (
          <table className="case-table">
            <thead><tr><th>Откуда пришли</th><th>Новых</th><th>Пришли</th><th>Выручка</th></tr></thead>
            <tbody>
              {t.channels.map((ch) => (
                <tr key={ch.channel}><td>{channelName(ch.channel)}</td><td>{ch.newPatients}</td><td>{ch.came}</td><td>{somText(ch.revenueSom)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {t.newPatients === 0 && <p className="case-note">За этот период новых пациентов через Tish не было.</p>}
      </section>

      <section aria-label="Работа в Tish">
        <h2>Работа клиники в Tish</h2>
        <ul className="case-list">
          <li>Приёмов в расписании: <b>{w.appointments}</b>, состоялось <b>{w.visits}</b></li>
          <li>Пациенты записались сами (бот, Mini App, сайт): <b>{w.selfBooked}</b></li>
          {remindedNoShow !== null && (
            <li>Неявки после напоминания: <b>{remindedNoShow}%</b>{plainNoShow !== null ? <> · без напоминания: <b>{plainNoShow}%</b></> : null}</li>
          )}
          {confirmed !== null && <li>На напоминание ответили «Приду»: <b>{confirmed}%</b> ({w.confirmed} из {w.reminded})</li>}
          {c.returned.invited > 0 && (
            <li>«Позвать снова»: позвали {c.returned.invited}, вернулись <b>{patientsText(c.returned.patients)}</b> — {somText(c.returned.revenueSom)}</li>
          )}
        </ul>
      </section>

      <footer className="case-foot">
        Только итоговые цифры: без имён, телефонов и других данных пациентов. Посчитано в Tish (tish.kg) {shortDate(`${todayIn()}T12:00:00Z`)};
        клиника в Tish с {shortDate(`${c.startedOn}T12:00:00Z`)}.
      </footer>
    </>
  )
}
