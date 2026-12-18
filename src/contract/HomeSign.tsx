import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { copyText } from '../lib/clipboard'
import { shortDate } from '../lib/time'

type Link = Schemas['HomeSignsLink']

/**
 * «📲 Подписать дома» (бэкенд V384): одноразовая ссылка пациенту — договор подписать пальцем или анкету заполнить на своём
 * телефоне. «В бот» — сервер отправит сам; нет бота — «Скопировать ссылку» (готовый текст для WhatsApp). В ссылке и тексте —
 * ни имени, ни медданных; живёт 7 дней, новая ссылка отменяет прежнюю. Результат появится в карточке сам.
 */
export function HomeSignButton({ patientId, kind, doctorId, label, className = 'btn' }: {
  patientId: number
  kind: 'CONTRACT' | 'ANAMNESIS'
  doctorId?: number
  /** Своя подпись кнопки (карточка приёма: «📲 Отправить анкету»); отправка та же */
  label?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [noBot, setNoBot] = useState(false)
  const make = useMutation<Link, ApiError, boolean>({
    mutationFn: (bot) => unwrap(api.POST('/api/patients/{patientId}/home-sign', { params: { path: { patientId } }, body: { kind, doctorId, bot } })),
    onSuccess: async (link, bot) => {
      const until = shortDate(link.expiresAt).replace(/,.*$/, '')
      if (bot) setDone(`Ссылка ушла пациенту в бот — действует до ${until}`)
      else setDone(await copyText(link.text) ? `Ссылка скопирована — вставьте в WhatsApp. Действует до ${until}` : link.url)
    },
    // Пациента нет в боте — сразу готовим ссылку для WhatsApp, без второго нажатия
    onError: (e, bot) => {
      if (bot && e.code === 'not-delivered') {
        setNoBot(true)
        make.mutate(false)
      }
    },
  })
  const what = kind === 'CONTRACT' ? 'договор' : 'анкету'
  // Анкету не подписывают, а заполняют — подпись кнопки по делу
  const title = label ?? (kind === 'CONTRACT' ? '📲 Подписать дома' : '📲 Заполнить дома')
  return (
    <>
      <button type="button" className={className} aria-expanded={open} onClick={() => { setOpen(!open); setDone(null); setNoBot(false); make.reset() }}>{title}</button>
      {open && (
        <div className="home-sign" role="group" aria-label={`Отправить ${what} пациенту`}>
          <p className="hint small">Пациент откроет ссылку на телефоне и {kind === 'CONTRACT' ? 'подпишет договор пальцем' : 'заполнит анкету'}. Ссылка одноразовая, 7 дней.</p>
          <div className="actions">
            <button type="button" className="btn primary" disabled={make.isPending} onClick={() => make.mutate(true)}>Пациенту через бот</button>
            <button type="button" className="btn" disabled={make.isPending} onClick={() => make.mutate(false)}>📋 Скопировать ссылку</button>
          </div>
          {done && <p className="tone-ok small" role="status">{noBot ? `Пациента нет в боте. ${done}` : done}</p>}
          {make.error && make.error.code !== 'not-delivered' && <p className="error" role="alert">{make.error.message}</p>}
        </div>
      )}
    </>
  )
}

