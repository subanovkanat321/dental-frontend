import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { ApiError, type Schemas } from '../api/client'
import { haptic, openLink } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { Sheet } from '../layout/Sheet'
import { DocPreview, type Paper } from './DocPreview'
import type { Channel } from './MessagePreview'
import type { PaperFormat } from './paper'
import './planSend.css'

/** telegramText — текст для бота, если он другой (квитанция: QR в Telegram картинкой, а не ссылкой); нет — тот же */
type Message = Pick<Schemas['PatientMessage'], 'text' | 'telegram'> & { telegramText?: string | null }

/**
 * Документ пациенту (памятка, квитанция, план без цен): одна кнопка «🔍 Просмотр» — под ней ровно то, что он получит
 * (сообщение с сервера и лист печати, DocPreview), и уже оттуда «Отправить в Telegram / WhatsApp» или «🖨 Печать».
 * Пациент в Telegram — сообщение шлёт бот (сервер), иначе — WhatsApp с готовым текстом: ссылку wa.me собирает браузер,
 * на сервер телефон не уходит. Бот не доставил — кнопка WhatsApp. Само ничего не отправляется — только по нажатию.
 *
 * @param message текст документа с сервера (для WhatsApp и просмотра) и можно ли писать в бот; нет — ещё грузится
 * @param send отправить в бот (POST …/send); нет — только «🔍 Просмотр» и печать (карточка приёма: отправляет общий блок
 *        «Отправить пациенту», SendBundle)
 * @param paper лист печати для вкладки «📄 Лист»; нет — «🖨 Печать» сразу открывает окно печати
 * @param onPrint открыть окно печати (в выбранном в просмотре формате)
 * @param note подсказка под сообщением для канала (квитанция: «следом — картинка QR»)
 * @param onOpen перед «🔍 Просмотром» и «📤 Отправить» (квитанция и акт: выдать номер документа, V271) — окно откроется,
 *        когда он закончит, чтобы лист и текст уже были с номером
 */
export function DocActions({ label, phone, message, send, onPrint, paper, note, onOpen, compact = false }: {
  label: string
  /** Маленькая кнопка «🔍 Просмотр» справа в строке (блок «Отправить пациенту»), а не обычная */
  compact?: boolean
  phone?: string | null
  message?: Message
  send?: () => Promise<unknown>
  onPrint: (format: PaperFormat) => void
  paper?: Paper
  note?: (channel: Channel) => ReactNode
  onOpen?: () => Promise<unknown>
}) {
  const [open, setOpen] = useState(false)
  const [opening, setOpening] = useState(false)
  // Сначала onOpen (номер документа), потом окно; не вышло — окно всё равно открываем: документ без номера лучше, чем никакого
  const ready = async (then: () => void) => {
    if (onOpen) {
      setOpening(true)
      try {
        await onOpen()
      }
      catch {
        // номер не выдан — откроем без него
      }
      finally {
        setOpening(false)
      }
    }
    then()
  }
  // Квитанция (лист с форматами) — «🔍 Просмотр» сразу на листе-чеке 80 мм (2026-11-23, владелец), текст — вкладкой «💬 Сообщение»
  // «📤 Отправить»: окно выбора — как (текст / чек / A4) и куда; картинкой — просмотр сразу с «Отправить листом»
  const [choosing, setChoosing] = useState(false)
  const [preset, setPreset] = useState<{ format: PaperFormat } | null>(null)
  const [sent, setSent] = useState('')
  const bot = useMutation<unknown, ApiError>({
    mutationFn: () => send ? send() : Promise.resolve(),
    onSuccess: () => {
      setSent('Отправлено в Telegram')
      haptic('success')
    },
    onError: () => haptic('error'),
  })
  const whatsapp = () => {
    if (phone && message?.text) {
      openLink(whatsappUrl(phone, message.text))
      setSent('Открыли WhatsApp с этим текстом — нажмите там «Отправить»')
    }
  }
  // Бот не смог (пациент удалил чат, бот выключен) — предложить WhatsApp
  const fallback = bot.error?.code === 'not-delivered' && phone && message?.text
  return (
    <div className="doc-actions">
      {!open && (
        <div className="actions">
          <button type="button" className={compact ? 'btn small send-peek' : 'btn'} disabled={message == null || opening} aria-label={`Просмотр: ${label}`}
            onClick={() => { setSent(''); bot.reset(); setPreset(null); void ready(() => setOpen(true)) }}>🔍 Просмотр</button>
          {send && (
            <button type="button" className="btn" disabled={message == null || opening} aria-label={`Отправить: ${label}`}
              onClick={() => { setSent(''); bot.reset(); void ready(() => setChoosing(true)) }}>📤 Отправить</button>
          )}
        </div>
      )}
      {sent && !open && <p className="tone-ok small" role="status">{sent}</p>}
      {bot.error && !open && <p className="error small" role="alert">{bot.error.message}</p>}
      {choosing && message && (
        <SendChoice label={label} telegram={Boolean(message.telegram)} whatsapp={Boolean(phone && message.text)} paper={paper} busy={bot.isPending}
          onClose={() => setChoosing(false)}
          onSend={(where, how) => {
            setChoosing(false)
            if (how === 'text') {
              if (where === 'TELEGRAM') bot.mutate()
              else whatsapp()
            } else {
              setPreset({ format: how === 'receipt' ? 'receipt' : 'a4' })
              setOpen(true)
            }
          }} />
      )}
      {open && message && (
        <DocPreview label={label} text={message.text ?? ''} telegramText={message.telegramText} note={note} telegram={Boolean(message.telegram)} phone={phone} paper={paper}
          initialTab={preset || paper?.formats ? 'paper' : undefined} initialFormat={preset?.format} autoImage={Boolean(preset)}
          busy={bot.isPending} onClose={() => setOpen(false)} onPrint={onPrint} sendable={Boolean(send)}
          sendLabel={(c) => `Отправить пациенту в ${c === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'}: ${label}`}
          onTelegram={() => { setSent(''); bot.mutate() }} onWhatsapp={whatsapp}>
          {sent && <p className="tone-ok small" role="status">{sent}</p>}
          {bot.error && <p className="error small" role="alert">{bot.error.message}</p>}
          {fallback && <button type="button" className="btn small" onClick={whatsapp}>Отправить в WhatsApp</button>}
        </DocPreview>
      )}
    </div>
  )
}

type Where = 'TELEGRAM' | 'WHATSAPP'
type How = 'text' | 'receipt' | 'a4'

/**
 * «📤 Отправить» у документа — те же слова, что в «Отправить план пациенту» (2026-12-10): «Куда» (Telegram — пациент в боте,
 * WhatsApp — есть телефон), «Как» (текстом, чек или лист картинкой) и одна кнопка, подпись которой говорит, что будет.
 * Картинкой — дальше лист с готовой картинкой и кнопками отправки (SheetSend).
 */
function SendChoice({ label, telegram, whatsapp, paper, busy, onSend, onClose }: {
  label: string; telegram: boolean; whatsapp: boolean; paper?: Paper; busy: boolean
  onSend: (where: Where, how: How) => void; onClose: () => void
}) {
  const [where, setWhere] = useState<Where | null>(telegram ? 'TELEGRAM' : whatsapp ? 'WHATSAPP' : null)
  const hows: { how: How; icon: string; name: string; hint: string }[] = [
    { how: 'text', icon: '💬', name: 'Текстом', hint: telegram || whatsapp ? 'Сообщение со ссылкой на документ' : 'Некуда — нет ни бота, ни телефона' },
    ...(paper?.image && paper.formats ? [{ how: 'receipt' as const, icon: '🧾', name: 'Чек картинкой', hint: 'Узкий чек, как из кассы' }] : []),
    ...(paper?.image ? [{ how: 'a4' as const, icon: '📄', name: paper.formats ? 'Лист A4 картинкой' : 'Листом картинкой', hint: 'Как на печати' }] : []),
  ]
  const [how, setHow] = useState<How>(where ? 'text' : hows.find((h) => h.how !== 'text')?.how ?? 'text')
  const place = where === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'
  const action = how === 'text' ? (where ? `Отправить в ${place} текстом` : null)
    : `Сделать картинку${where ? ` для ${place}` : ''} →`
  return (
    <Sheet label={`Отправить: ${label}`} title={`📤 Отправить: ${label}`} onClose={onClose}>
      <div className="plan-send">
        <div className="plan-send-part">
          <span className="plan-send-label">Куда</span>
          {telegram || whatsapp ? (
            <div className="segments" role="group" aria-label="Куда">
              <button type="button" aria-pressed={where === 'TELEGRAM'} disabled={!telegram} onClick={() => setWhere('TELEGRAM')}>✈️ Telegram</button>
              <button type="button" aria-pressed={where === 'WHATSAPP'} disabled={!whatsapp} onClick={() => setWhere('WHATSAPP')}>💬 WhatsApp</button>
            </div>
          ) : <p className="hint small">У пациента нет ни Telegram, ни телефона — распечатайте или отправьте картинкой через «Скачать».</p>}
        </div>
        <div className="plan-send-part" role="radiogroup" aria-label="Как">
          <span className="plan-send-label" aria-hidden="true">Как</span>
          {hows.map((h) => {
            const off = h.how === 'text' && !where
            return (
              <label key={h.how} className={`plan-send-how${how === h.how ? ' on' : ''}${off ? ' off' : ''}`}>
                <input type="radio" name="doc-send-how" checked={how === h.how} disabled={off} aria-label={h.name} onChange={() => setHow(h.how)} />
                <span className="plan-send-ico" aria-hidden="true">{h.icon}</span>
                <span className="plan-send-text"><span className="plan-send-name">{h.name}</span><span className="plan-send-hint">{h.hint}</span></span>
              </label>
            )
          })}
        </div>
        {action && (
          <div className="actions plan-send-go">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onSend(where ?? 'WHATSAPP', how)}>{action}</button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
