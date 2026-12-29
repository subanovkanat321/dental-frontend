import { lazy, Suspense, useEffect, useState } from 'react'

import { useSiteLang } from '../web'
import { boardLink, clientToken, xrayToken } from '../xrayToken'
import { LabBoard } from './LabBoard'
import { LabClientPage } from './LabClientPage'
import { LabCabinetPromo, LabLink } from './LabLink'
import { LabOrderScreen } from './LabOrderScreen'
import { orderText } from './labOrderTexts'
import { isCabinet } from './labRoute'
import { useLabOrder } from './useLabOrder'

// Кабинет — отдельным куском: страницу по ссылке из WhatsApp открывают с телефона, лишнее ей не нужно
const LabCabinet = lazy(() => import('./LabCabinet').then((m) => ({ default: m.LabCabinet })))

/**
 * /l — всё, что видит зубная лаборатория: без секрета — её кабинет (LabCabinet), со ссылкой из WhatsApp — наряд (#<секрет>),
 * список нарядов одной клиники (#all.<секрет>) или страница клиники (#c.<секрет>). Секрет — во фрагменте: на сервер и чужие сайты
 * с адресом он не уходит.
 */
export function LabOrderPage() {
  // Вкладка /l уже открыта, а техник вставил в неё новую ссылку: меняется только «#…», страница сама не перезагружается
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const changed = () => setHash(window.location.hash)
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  if (isCabinet(hash)) return <Suspense fallback={null}><LabCabinet /></Suspense>
  const board = boardLink(hash)
  const client = clientToken(hash)
  const token = xrayToken(hash)
  if (client) return <LabClientPage key={client} token={client} />
  if (board) return <LabBoard key={board.token} token={board.token} number={board.number} />
  return <LabOrder key={hash} path={token && `/web/l/${token}`} />
}

/** Один наряд: по своей ссылке или из списка клиники (listHref). path — адрес данных; null — ссылка битая. */
export function LabOrder({ path, listHref }: { path: string | null; listHref?: string }) {
  const [lang, setLang] = useSiteLang()
  const tr = orderText(lang)
  const order = useLabOrder(path, lang)
  return (
    <LabLink lang={lang} onLang={setLang} state={order.state} gone={tr('gone')} home="cabinet" onRetry={order.retry}>
      {order.page && <LabOrderScreen page={order.page} order={order} lang={lang} back={listHref ? { href: listHref, label: tr('all') } : undefined}><LabCabinetPromo lang={lang} /></LabOrderScreen>}
    </LabLink>
  )
}
