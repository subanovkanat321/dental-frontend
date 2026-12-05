import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { getJson } from './web'
import { xrayToken } from './xrayToken'

type Page = Schemas['ReceiptsPage']

/**
 * Квитанция или «Акт выполненных работ» по ссылке из WhatsApp (V321 бэкенда): /doc#<секрет>. Секрет — во фрагменте: не
 * уходит ни в журнал nginx, ни в Referer. На странице — текст документа, как его собрал сервер (номер, приём, врач,
 * услуги, суммы, подпись клиники), без имени пациента: пересланная ссылка ничего о человеке не скажет. Только чтение.
 * Заменённая новой и неизвестная ссылка — одно «Ссылка устарела».
 */
export function DocPage() {
  const token = xrayToken()
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')

  useEffect(() => {
    if (!token) return
    void getJson<Page>(`/web/doc/${token}`).then(({ status, data }) => {
      setPage(data)
      setState(data ? 'ok' : status === 0 ? 'offline' : 'gone')
    })
  }, [token])

  useEffect(() => {
    if (page) document.title = page.kind === 'ACT' ? 'Акт выполненных работ' : 'Квитанция об оплате'
  }, [page])

  return (
    <main className="site-page review-page doc-page">
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">Ссылка устарела — попросите клинику прислать документ ещё раз.</p>}
      {state === 'offline' && <p role="alert">Нет связи с интернетом — попробуйте ещё раз.</p>}
      {state === 'ok' && page && (
        <article className="doc-page-text" aria-label={page.kind === 'ACT' ? 'Акт выполненных работ' : 'Квитанция об оплате'}>
          {page.text}
        </article>
      )}
      {state === 'ok' && <button type="button" className="btn doc-page-print" onClick={() => window.print()}>🖨 Распечатать</button>}
    </main>
  )
}
