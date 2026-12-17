import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { toothName } from '../medical/bigToothText'
import { PatientHistory } from '../medical/PatientHistory'
import { ToothStage, TreatmentSteps } from '../medical/ToothStage'
import { WhyTreat } from '../medical/WhyTreat'
import { whyKinds } from '../medical/whyText'
import { dmy } from '../medical/toothHistoryText'
import { getJson } from './web'
import { xrayToken } from './xrayToken'

type Page = Schemas['ToothHistoryPatientView']

/**
 * «История зуба 36» по ссылке из WhatsApp или QR у кресла (V340 бэкенда): /t#<секрет>. Секрет — во фрагменте: не уходит
 * ни в журнал nginx, ни в Referer. На странице — клиника и факты по датам: чем занимались, кем, оплаты (если
 * их видит сотрудник, создавший ссылку). Ни имени пациента, ни заметок врача: пересланная ссылка ничего о человеке не
 * скажет. «Распечатать» — и бумага, и «Сохранить как PDF». Истёкшая, отозванная и неизвестная — одно «Ссылка устарела».
 * Сверху (2026-12-17) — сам зуб в 3D и «▶ Как лечили» по тому, что на нём сейчас (`now`); без WebGL — схема и шаги списком.
 */
export function ToothPage() {
  const token = xrayToken()
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/t/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  useEffect(() => {
    if (page) document.title = `История зуба ${page.number}`
  }, [page])

  return (
    <main className="site-page review-page tooth-page">
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">Ссылка устарела — попросите клинику прислать историю зуба ещё раз.</p>}
      {state === 'offline' && <p role="alert">Нет связи с интернетом — попробуйте ещё раз.</p>}
      {state === 'ok' && page && (
        <>
          {page.now && (
            <section className="big-tooth-stage tooth-page-stage" aria-label={`Зуб ${page.number} в 3D`}>
              <div className="big-tooth-bar"><div><h2>Ваш зуб {page.number}</h2><p>{toothName(page.number)}</p></div></div>
              <ToothStage number={page.number} look={page.now} invite="Посмотрите, что делали с зубом" />
            </section>
          )}
          {page.now && <div className="tooth-page-steps"><TreatmentSteps look={page.now} /></div>}
          {/* Зуб удалён — «Почему удаляют этот зуб» (2026-12-17): частые причины, точную скажет врач */}
          {page.now?.state === 'MISSING' && <div className="tooth-page-steps"><WhyTreat number={page.number} kinds={whyKinds(page.now.state)} /></div>}
          <PatientHistory view={page} />
          <p className="hint tooth-page-note">Номера зубов — международные (FDI): первая цифра — сторона челюсти, вторая — какой по счёту от центра.</p>
          {page.expiresAt && <p className="hint tooth-page-note">Ссылка действует до {dmy(page.expiresAt)}.</p>}
          <button type="button" className="btn doc-page-print" onClick={() => window.print()}>Распечатать или сохранить PDF</button>
        </>
      )}
    </main>
  )
}
