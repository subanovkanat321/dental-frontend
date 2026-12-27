import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { copyText } from '../lib/clipboard'
import { contactPhone } from '../lib/guardian'
import { openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { addDays, dateOf, shortDate, todayIn } from '../lib/time'
import './anamnesisOffer.css'

type Appointment = Schemas['AppointmentView']
type Via = 'BOT' | 'WHATSAPP' | 'COPY'

/** «сегодня», «вчера» или «23 дек» — когда ушла ссылка */
function dayWord(instant: string): string {
  const day = dateOf(instant)
  if (day === todayIn()) return 'сегодня'
  if (day === addDays(todayIn(), -1)) return 'вчера'
  return shortDate(instant).replace(/\s\d{4}$/, '')
}

/**
 * Анкета о здоровье — в карточке будущего приёма (2026-12-12 — вручную, 2026-12-27 — предложение после «Подтвердил», просьба
 * владельца). Нужна ли она, говорит сервер (`home-sign/anamnesis`): без вопросов и ответов, поэтому видит и регистратура.
 * - ещё не подтвердил — тихая строка «Анкеты нет · Отправить» (`place="line"`, у пациента);
 * - подтвердил, анкеты нет — предложение с одной кнопкой (`place="offer"`, под статусом): бот, а кого там нет — WhatsApp;
 * - отправили — «ждём ответ»; заполнил (в том числе на всё «нет») — ничего, и на следующих приёмах не предлагаем;
 * - заполняли больше года назад — только тихая строка: обновить по желанию.
 *
 * note — «скопировано», живёт в карточке приёма: после отправки предложение исчезает, а сообщение остаётся в тихой строке.
 */
export function AnamnesisOffer({ appointment: a, place, confirmed, note, onNote }: {
  appointment: Appointment
  place: 'line' | 'offer'
  confirmed: boolean
  note: string
  onNote: (note: string) => void
}) {
  const client = useQueryClient()
  const patientId = a.patient.id!
  const need = useQuery({
    queryKey: ['anamnesis-need', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/home-sign/anamnesis', { params: { path: { patientId } } })),
    retry: false,
  })
  const phone = contactPhone(a.patient)
  const send = useMutation<Schemas['HomeSignsLink'], ApiError, Via>({
    mutationFn: (via) => unwrap(api.POST('/api/patients/{patientId}/home-sign', {
      params: { path: { patientId } }, body: { kind: 'ANAMNESIS', bot: via === 'BOT' },
    })),
    onSuccess: async (link, via) => {
      void client.invalidateQueries({ queryKey: ['anamnesis-need', patientId] })
      if (via === 'WHATSAPP') openLink(whatsappUrl(phone!, link.text))
      onNote(via !== 'COPY' ? '' : await copyText(link.text) ? 'Текст со ссылкой скопирован — вставьте его в чат с пациентом' : link.url)
    },
    // Заблокировал бота — сразу другим путём, без второго нажатия
    onError: (e, via) => { if (via === 'BOT' && e.code === 'not-delivered') send.mutate(phone ? 'WHATSAPP' : 'COPY') },
  })
  const s = need.data
  if (!s || !(s.needed || s.old)) return null
  const offer = s.needed && confirmed && !s.sentAt
  if (offer !== (place === 'offer')) return null

  const via: Via = s.bot ? 'BOT' : phone ? 'WHATSAPP' : 'COPY'
  const error = send.error && send.error.code !== 'not-delivered' ? <p className="error" role="alert">{send.error.message}</p> : null
  if (offer) {
    return (
      <section className="anamnesis-offer" aria-label="Анкета о здоровье">
        <p><b>Отправить анкету о здоровье?</b> <span className="hint">Аллергии, лекарства, болезни — пациент заполнит дома за две минуты.</span></p>
        <div className="actions">
          <button type="button" className="btn anamnesis-offer-btn" disabled={send.isPending} onClick={() => send.mutate(via)}>
            {via === 'BOT' ? 'Отправить в Telegram' : via === 'WHATSAPP' ? 'Отправить в WhatsApp' : 'Скопировать ссылку'}
          </button>
          {via !== 'COPY' && <button type="button" className="link" disabled={send.isPending} onClick={() => send.mutate('COPY')}>Скопировать ссылку</button>}
        </div>
        {error}
      </section>
    )
  }
  return (
    <div className="appt-anamnesis-send">
      <span className="hint">{s.sentAt ? `Анкета отправлена ${dayWord(s.sentAt)}, ждём ответ` : s.old ? 'Анкете больше года' : 'Анкеты нет'}</span>
      <button type="button" className="link" disabled={send.isPending} onClick={() => send.mutate(via)}>
        {s.sentAt ? 'Отправить ещё раз' : s.old ? 'Обновить анкету' : 'Отправить анкету'}
      </button>
      {note && <p className="tone-ok small" role="status">{note}</p>}
      {error}
    </div>
  )
}
