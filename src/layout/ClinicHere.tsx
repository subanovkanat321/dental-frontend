import { useCallback, useRef, useState } from 'react'

import type { Schemas } from '../api/client'
import '../settings/clinics.css'
import { ClinicSwitch, MenuPanel } from './MeMenu'
import { useMyClinics } from './myClinics'

/**
 * «● Проба — Джал ▾» — в какой клинике сотрудник сейчас. Только у кого клиник две и больше (филиалы, врач в двух местах):
 * расписания похожи, и запись легко уходит не в тот филиал. Нажать — выбрать другую клинику.
 */
export function ClinicHere({ me, phone, className }: { me: Schemas['BookingViewsMe']; phone: boolean; className?: string }) {
  const clinics = useMyClinics(me).data?.clinics ?? []
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const at = clinics.findIndex((c) => c.current)
  const here = clinics[at]
  if (clinics.length < 2 || !here) return null
  return (
    <>
      <button ref={button} type="button" className={className ? `clinic-here ${className}` : 'clinic-here'} aria-haspopup="dialog" aria-expanded={open}
        aria-label={`Вы в клинике «${here.clinicName}» — сменить`} onClick={() => setOpen((o) => !o)}>
        <span className="clinic-dot" data-tone={at % 4} aria-hidden="true" />
        <span className="clinic-here-name">{here.clinicName}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <MenuPanel label="Сменить клинику" anchor={button} below phone={phone} head={<h2>Сменить клинику</h2>} onClose={close}>
          <ClinicSwitch me={me} onPick={close} />
        </MenuPanel>
      )}
    </>
  )
}
