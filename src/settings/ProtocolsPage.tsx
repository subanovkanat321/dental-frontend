import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { Loading } from '../layout/Loading'
import { ProtocolSheet } from '../medical/ProtocolSheet'
import { dayText } from '../medical/protocols'
import { SubHeader } from './SubHeader'
import './protocols.css'

/**
 * «Настройки → Приём → Протоколы лечения» (решение владельца 2026-12-13): все протоколы у каждой клиники. Пометка:
 * «Проверен Tish» (отметка платформы — для всех), «Проверен нашим врачом» (своя отметка) или «Не проверен». Нажали —
 * лист протокола: сверить с источником и отметить «✓ Проверено нашим врачом»; «Сделать планом» — у диагноза в приёме.
 */
export function ProtocolsPage({ onBack }: { onBack: () => void }) {
  const list = useQuery({ queryKey: ['protocols'], queryFn: () => unwrap(api.GET('/api/protocols')) })
  const [opened, setOpened] = useState<string | null>(null)
  return (
    <section className="schedule-main visit-templates-page">
      <SubHeader title="Протоколы лечения" onBack={onBack} />
      <section className="card-block" aria-label="Протоколы лечения">
        <h2>Протоколы лечения</h2>
        <p className="hint small">Короткие выжимки клинических рекомендаций по диагнозу: обследование, лечение по этапам,
          контроль. У диагноза в заметке приёма — «📋 Протокол». Это черновики Tish: откройте, сверьте с источником по
          номерам пунктов и отметьте «✓ Проверено нашим врачом» — после этого появится «Сделать планом».</p>
        {list.isPending ? <Loading /> : list.error ? <p className="error" role="alert">{list.error.message}</p>
          : !list.data.length ? <p className="hint">Протоколов пока нет.</p> : (
            <>
              <p className="proto-count">Проверено {list.data.filter((p) => p.check || p.clinicCheck).length} из {list.data.length}</p>
              <ul className="proto-list">
                {list.data.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="proto-row" onClick={() => setOpened(p.id)}>
                      <span className="proto-text">
                        <strong>{p.title}</strong>
                        <span className="proto-codes">{p.codes.map((c) => <span key={c} className="proto-code">{c}</span>)}</span>
                        <span className="proto-source" title={p.sourceTitle}>Источник: {p.sourceTitle}, {p.sourceYear}</span>
                      </span>
                      {p.check ? <span className="proto-state ok">✓ Проверен Tish</span>
                        : p.clinicCheck ? <span className="proto-state ok">✓ Проверен нашим врачом {dayText(p.clinicCheck.checkedOn)}</span>
                          : <span className="proto-state wait">Не проверен</span>}
                      <span className="proto-chev" aria-hidden="true">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
      </section>
      {opened && <ProtocolSheet id={opened} onClose={() => setOpened(null)} />}
    </section>
  )
}
