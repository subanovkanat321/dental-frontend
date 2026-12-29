import { PhoneInput } from '../../clinic/PhoneInput'
import { BirthInput } from '../../layout/BirthInput'
import { LineIcon } from '../../layout/LineIcon'
import { formatPhone } from '../../lib/time'
import { bookingsOf, RELATIONS, type Ctx, type NewRelative, type Who } from './model'

/** Поля «кого записываем»: одни и те же у записи, у «Подберите мне время» и у «Добавить близкого». */

/**
 * «Кого записываем?» — «Себя», родственники этого Telegram (дети и др. из семьи в клинике) и
 * «＋ Ребёнка или родственника». У кого уже есть запись — не выбрать: одна запись на человека.
 */
export function WhoField({ ctx, who, onChange }: { ctx: Ctx; who: Who; onChange: (w: Who) => void }) {
  const { me, t } = ctx
  const booked = new Set(bookingsOf(me).map((b) => b.patientId))
  const selfBooked = bookingsOf(me).some((b) => b.self !== false)
  const relatives = me.relatives ?? []
  const chip = (key: Who, label: string, isBooked: boolean) => (
    <button key={String(key)} type="button" className="source-chip who-chip" aria-pressed={who === key} disabled={isBooked}
      onClick={() => onChange(key)}>{key === 'new' && <LineIcon name="plus" size={16} />}{label}{isBooked && <small> · {t('whoBooked')}</small>}</button>
  )
  return (
    <div className="field">
      <span id="who-title">{t('whoTitle')}</span>
      <div className="source-chips" role="group" aria-labelledby="who-title">
        {me.audience !== 'KIDS' && chip('self', t('whoSelf'), selfBooked)}
        {relatives.map((r) => chip(r.id, r.fullName ?? '', booked.has(r.id)))}
        {relatives.length < me.maxRelatives && chip('new', t('whoAdd'), false)}
      </div>
    </div>
  )
}

/** Новый родственник: имя, дата рождения (необязательно), кем приходится, телефон (необязательно). */
export function RelativeFields({ ctx, value, errors, onChange }: {
  ctx: Ctx; value: NewRelative; errors: Record<string, string>; onChange: (v: NewRelative) => void
}) {
  const { t } = ctx
  return (
    <div className="relative-fields">
      <label className="field"><span>{t('relativeName')}</span>
        <input value={value.fullName} maxLength={200} autoComplete="off" onChange={(e) => onChange({ ...value, fullName: e.target.value })} /></label>
      {errors.relName && <p className="error" role="alert">{errors.relName}</p>}
      <div className="field">
        <span id="relation-title">{t('relativeRelation')}</span>
        <div className="source-chips" role="group" aria-labelledby="relation-title">
          {RELATIONS.map((r) => (
            <button key={r} type="button" className="source-chip" aria-pressed={value.relation === r}
              onClick={() => onChange({ ...value, relation: r })}>{t(`rel${r}`)}</button>
          ))}
        </div>
      </div>
      {errors.relRelation && <p className="error" role="alert">{errors.relRelation}</p>}
      <label className="field"><span>{t('relativeBirth')}</span>
        <BirthInput label={t('relativeBirth')} locale={ctx.lang} value={value.birthDate}
          onChange={(e) => onChange({ ...value, birthDate: e.target.value, birthUnfinished: e.unfinished })} /></label>
      {errors.relBirth && <p className="error" role="alert">{errors.relBirth}</p>}
      <label className="field"><span>{t('relativePhone')}</span>
        {/* Код страны — списком (KG, KZ, RU, UZ, TJ, TR, AE, US, другая): родственник может жить не в Кыргызстане */}
        <PhoneInput label={t('relativePhone')} value={value.phone} onChange={(phone) => onChange({ ...value, phone })} />
        <span className="hint">{t('relativePhoneHint')}</span></label>
      {errors.relPhone && <p className="error" role="alert">{errors.relPhone}</p>}
    </div>
  )
}

/** Свой телефон — только из Telegram: известен — строкой, нет — кнопкой «Поделиться номером». */
export function OwnPhone({ ctx, self, phone, sharing, onShare }: { ctx: Ctx; self: boolean; phone: string; sharing: boolean; onShare: () => void }) {
  const { t } = ctx
  return (
    <div className="field"><span>{self ? t('phone') : t('yourPhone')}</span>
      {phone ? (
        <div className="picked"><span className="num">{formatPhone(phone)}</span><br /><span className="hint">{t('phoneFromTelegram')}</span></div>
      ) : <button type="button" className="btn" disabled={sharing} onClick={onShare}><LineIcon name="phone" size={18} />{sharing ? t('gettingPhone') : t('sharePhone')}</button>}
    </div>
  )
}

/** Согласие на обработку данных: за себя или за другого (законный представитель) — и «Как мы обращаемся с вашими данными». */
export function Consent({ ctx, self, name, checked, onChange, onPrivacy }: {
  ctx: Ctx; self: boolean; name: string; checked: boolean; onChange: (checked: boolean) => void; onPrivacy?: () => void
}) {
  const { me, t } = ctx
  const holder = me.clinic?.legalName || t('holderDefault')
  return (
    <>
      <label className="consent"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {' '}{self ? t('consent', { holder }) : t('consentFor', { name: name || t('relativeDefault'), holder })}</label>
      {onPrivacy && <button type="button" className="link privacy-link" onClick={onPrivacy}><LineIcon name="shield" size={16} />{t('privacy')}</button>}
    </>
  )
}
