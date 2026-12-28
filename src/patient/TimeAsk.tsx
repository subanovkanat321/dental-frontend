import { useState, type ReactNode, type RefObject } from 'react'

import { LineIcon } from '../layout/LineIcon'
import { todayIn } from '../lib/time'
import { bookingDays, dayLong, type WebLang as Lang, type T } from './i18n'
import { COMMENT_MAX, DAY_PARTS, DAYS, partText, type TimeWish } from './timeWish'

/**
 * Поля заявки «Подберите мне время»: день чипами (первым — «Любой день»), часть дня, «+ Комментарий врачу». Общие для
 * Mini App и сайта клиники; имя, телефон и согласие спрашивает хозяин формы.
 */
export function TimeWishFields({ t, lang, length, value, onChange }: {
  t: T; lang: Lang; length: number; value: TimeWish; onChange: (v: TimeWish) => void
}) {
  const days = bookingDays(lang, todayIn(), Math.min(length, DAYS))
  return (
    <div className="time-ask-fields">
      <div className="field">
        <span id="ask-day">{t('askDay')}</span>
        <div className="source-chips" role="group" aria-labelledby="ask-day">
          <button type="button" className="source-chip" aria-pressed={value.date == null} onClick={() => onChange({ ...value, date: null })}>{t('askAnyDay')}</button>
          {days.map((d) => (
            <button key={d.date} type="button" className="source-chip" aria-pressed={value.date === d.date} aria-label={dayLong(lang, d.date)}
              onClick={() => onChange({ ...value, date: d.date })}>{d.label}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span id="ask-part">{t('askPart')}</span>
        <div className="source-chips" role="group" aria-labelledby="ask-part">
          {DAY_PARTS.map((p) => (
            <button key={p} type="button" className="source-chip" aria-pressed={value.part === p} onClick={() => onChange({ ...value, part: p })}>{partText(t, p)}</button>
          ))}
        </div>
      </div>
      <CommentField t={t} value={value.comment} onChange={(comment) => onChange({ ...value, comment })} />
    </div>
  )
}

/**
 * «＋ Комментарий врачу» — свёрнут ссылкой (запись короче, кто хочет — раскроет), до 300 символов, с подсказкой
 * «например: болит зуб слева». Текст уходит в карточку приёма «от пациента»; в Telegram клинике — только «есть
 * комментарий».
 */
export function CommentField({ t, value, onChange, error, inputRef }: {
  t: T; value?: string; onChange?: (v: string) => void; error?: string
  /** без состояния: текст читают при отправке (форма сайта — во встроенном браузере Instagram перерисовки закрывали клавиатуру) */
  inputRef?: RefObject<HTMLTextAreaElement | null>
}) {
  const open = Boolean(value) || Boolean(error)
  return (
    <CommentToggle t={t} initiallyOpen={open}>
      <label className="field"><span>{t('comment')}</span>
        {inputRef ? <textarea ref={inputRef} name="comment" rows={2} maxLength={COMMENT_MAX} autoFocus={!open} placeholder={t('commentHint')} />
          : <textarea rows={2} maxLength={COMMENT_MAX} autoFocus={!open} placeholder={t('commentHint')} value={value ?? ''}
            onChange={(e) => onChange?.(e.target.value)} />}</label>
      {!inputRef && <span className="hint num comment-count" aria-live="polite">{(value ?? '').length}/{COMMENT_MAX}</span>}
      {error && <p className="error" role="alert">{error}</p>}
    </CommentToggle>
  )
}

function CommentToggle({ t, initiallyOpen, children }: { t: T; initiallyOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen)
  if (!open) return <button type="button" className="link promo-open" onClick={() => setOpen(true)}><LineIcon name="plus" size={18} />{t('comment')}</button>
  return <>{children}</>
}
