import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap } from '../api/client'
import { Segments } from '../layout/Segments'
import { openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'

type Lang = 'RU' | 'KY'

/**
 * Поздравление для WhatsApp, куда Tish сам не пишет, — те же слова, что уходят в бот (messages*.properties, care.plan-done),
 * но вместо кнопки — личная ссылка пациента на бота. Ссылки нет (бот не настроен) — текст без неё.
 */
export function congratsText(lang: Lang, url?: string): string {
  const parts = lang === 'KY'
    ? ['Куттуктайбыз! 🎉 Пландагы дарылооңуз аяктады — аягына чейин жеттиңиз, азаматсыз!',
      `😁 Көбүрөөк жылмайыңыз: эми сыймыктансаңыз болот.${url ? ` Биздин ботту ачыңыз — анда жылмаюуңуз жана биз жасаган иштердин баары бар:\n${url}` : ''}`,
      'Жыйынтык көпкө кубантышы үчүн жарым жылда бир жолу профилактикалык кароого келиңиз. Көрүшкөнчө! 💙']
    : ['Поздравляем! 🎉 Ваше лечение по плану завершено — вы большой молодец, что дошли до конца!',
      `😁 Улыбайтесь чаще: теперь есть чем гордиться.${url ? ` Загляните в наш бот — там ваша улыбка и всё, что мы сделали:\n${url}` : ''}`,
      'Чтобы результат радовал долго, приходите на профилактический осмотр раз в полгода. До встречи! 💙']
  return parts.join('\n\n')
}

/**
 * Нет бота, но есть телефон: поздравление — в WhatsApp (номер уходит только в WhatsApp). Сначала показываем текст: личную
 * ссылку на бота сервер выпускает по нажатию (новая гасит прежнюю), а WhatsApp браузер откроет только прямо по нажатию.
 */
export function PlanCongratsWhatsApp({ patientId, phone }: { patientId: number; phone: string }) {
  const client = useQueryClient()
  const [lang, setLang] = useState<Lang>('RU')
  const invite = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/bot-invite', { params: { path: { id: patientId } } })),
  })
  const sent = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/bot-invite/sent', { params: { path: { id: patientId } }, body: { channel: 'WHATSAPP', lang } })),
    onSuccess: () => {
      for (const key of ['patient-card', 'appointments', 'patients', 'no-bot']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  const url = invite.data?.url
  if (!invite.isSuccess && !invite.isError) {
    return (
      <div className="plan-congrats">
        <p className="hint small">Все этапы плана сделаны. Бота у пациента нет — поздравить можно в WhatsApp.</p>
        <button type="button" className="btn primary" disabled={invite.isPending} onClick={() => invite.mutate()}>
          🎉 План завершён — поздравить в WhatsApp
        </button>
      </div>
    )
  }
  const text = congratsText(lang, url)
  return (
    <div className="plan-congrats">
      <Segments<Lang> label="Язык поздравления" value={lang} onChange={setLang} options={[{ value: 'RU', label: 'Русский' }, { value: 'KY', label: 'Кыргызча' }]} />
      <p className="bot-invite-text" aria-label="Текст поздравления">{text}</p>
      <button type="button" className="btn primary" onClick={() => {
        openLink(whatsappUrl(phone, text))
        if (url) sent.mutate()
      }}>💬 WhatsApp</button>
    </div>
  )
}

/**
 * «План завершён — поздравить пациента»: когда все этапы сделаны, одна кнопка отправляет пациенту в бот
 * короткое поздравление (текст — с сервера, он же уходит сам через 1–4 дня). Нажали — бот сам уже не напишет;
 * второй раз не отправить (сервер 409). Только пациентам с ботом; не автоматом — решает сотрудник.
 */
export function PlanCongrats({ patientId }: { patientId: number }) {
  const [sent, setSent] = useState(false)
  const send = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/plan/congratulate', { params: { path: { patientId } } })),
    onSuccess: () => setSent(true),
  })
  if (sent) return <p className="hint" role="status">🎉 Поздравление отправлено пациенту в бот.</p>
  return (
    <div className="plan-congrats">
      <p className="hint small">Все этапы плана сделаны. Можно поздравить пациента: он получит в боте тёплое сообщение с кнопкой «Посмотреть свою улыбку» и напоминание про осмотр раз в полгода.</p>
      <button type="button" className="btn primary" disabled={send.isPending} onClick={() => send.mutate()}>🎉 План завершён — поздравить пациента</button>
      {send.error && <p className="error" role="alert">{send.error.message}</p>}
    </div>
  )
}
