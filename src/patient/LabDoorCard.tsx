import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { nav } from '../lib/outLinks'
import { telegram } from '../lib/telegram'
import type { T } from './i18n'
import { PaAction, PaCard } from './app/ui'

/** «Войти как» — только в Telegram и только тому, чей номер открывает ещё и кабинет лаборатории. */
export function LabDoorCard({ t }: { t: T }) {
  const door = useQuery({ queryKey: ['patient-lab'], queryFn: () => unwrap(api.GET('/api/patient/lab')), enabled: !!telegram(), staleTime: 300_000 })
  if (!door.data?.here) return null
  return (
    <PaCard title={t('doorTitle')} icon="team" tone="clinics" hint={t('doorHint')}>
      <div className="pa-actions">
        <PaAction icon="tooth" onClick={() => nav.go('/l')}>{door.data.name ? t('doorLabNamed', { name: door.data.name }) : t('doorLab')}</PaAction>
      </div>
    </PaCard>
  )
}
