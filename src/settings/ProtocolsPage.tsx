import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { Loading } from '../layout/Loading'
import { ProtocolSheet } from '../medical/ProtocolSheet'
import { SubHeader } from './SubHeader'
import './protocols.css'

/**
 * «Настройки → Приём → Протоколы лечения»: памятки по диагнозам с источником. Нажали — лист протокола; «Сделать планом» —
 * у диагноза в приёме. Проверять и отмечать ничего не нужно (решение владельца 2026-12-30).
 */
export function ProtocolsPage({ onBack }: { onBack: () => void }) {
  const list = useQuery({ queryKey: ['protocols'], queryFn: () => unwrap(api.GET('/api/protocols')) })
  const [opened, setOpened] = useState<string | null>(null)
  return (
    <section className="schedule-main visit-templates-page">
      <SubHeader title="Протоколы лечения" onBack={onBack} />
      <section className="card-block" aria-label="Протоколы лечения">
        <h2>Протоколы лечения</h2>
        <p className="hint small">Короткие памятки по диагнозам из официальных протоколов, у каждого пункта — место в источнике.
          В приёме — кнопка «📋 Протокол» у диагноза, оттуда же «Сделать планом». Решение принимает врач.</p>
        {list.isPending ? <Loading /> : list.error ? <p className="error" role="alert">{list.error.message}</p>
          : !list.data.length ? <p className="hint">Протоколов пока нет.</p> : (
            <ul className="proto-list">
              {list.data.map((p) => (
                <li key={p.id}>
                  <button type="button" className="proto-row" onClick={() => setOpened(p.id)}>
                    <span className="proto-text">
                      <strong>{p.title}</strong>
                      <span className="proto-codes">{p.codes.map((c) => <span key={c} className="proto-code">{c}</span>)}</span>
                      <span className="proto-source">{p.sourcePublisher}</span>
                    </span>
                    <span className="proto-chev" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
      {opened && <ProtocolSheet id={opened} onClose={() => setOpened(null)} />}
    </section>
  )
}
