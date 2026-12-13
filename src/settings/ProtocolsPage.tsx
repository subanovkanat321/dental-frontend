import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { Loading } from '../layout/Loading'
import { ProtocolSheet } from '../medical/ProtocolSheet'
import { dayText } from '../medical/protocols'
import { SubHeader } from './SubHeader'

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
        <p className="hint small">Выжимки клинических рекомендаций со ссылкой на источник. У диагноза в заметке приёма —
          «📋 Протокол». Непроверенный откройте, сверьте с источником по номерам пунктов и отметьте «✓ Проверено нашим
          врачом» — отметка только для вашей клиники, после неё появится «Сделать планом».</p>
        {list.isPending ? <Loading /> : list.error ? <p className="error" role="alert">{list.error.message}</p>
          : !list.data.length ? <p className="hint">Протоколов пока нет.</p> : (
            <ul className="plain-list">
              {list.data.map((p) => (
                <li key={p.id}>
                  <button type="button" className="row-link" onClick={() => setOpened(p.id)}>{p.title}</button>
                  <span className="hint small"> · {p.codes.join(', ')} · </span>
                  {p.check ? <span className="chip small s-ok">Проверен Tish</span>
                    : p.clinicCheck ? <span className="chip small s-ok">Проверен нашим врачом {dayText(p.clinicCheck.checkedOn)}</span>
                      : <span className="chip small s-wait">Не проверен</span>}
                </li>
              ))}
            </ul>
          )}
      </section>
      {opened && <ProtocolSheet id={opened} onClose={() => setOpened(null)} />}
    </section>
  )
}
