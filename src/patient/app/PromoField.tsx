import { useMutation } from '@tanstack/react-query'

import { api, unwrap, type ApiError, type Schemas } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import type { Ctx } from './model'

/**
 * «Промокод (если есть)»: свёрнут ссылкой «У меня есть промокод», из ссылки рекламы — сразу открыт с кодом. «Проверить» — сервер
 * скажет, подходит ли, и покажет скидку-подсказку: её применяет клиника на приёме. Неподходящий код не даст записаться — его
 * исправляют или убирают.
 */
export function PromoField({ ctx, value, open, error, onOpen, onChange }: {
  ctx: Ctx; value: string; open: boolean; error?: string; onOpen: () => void; onChange: (v: string) => void
}) {
  const { t, lang } = ctx
  const check = useMutation<Schemas['BookingViewsPromo'], ApiError, string>({
    mutationFn: (code) => unwrap(api.GET('/api/patient/promo-code', { params: { query: { code } } })),
  })
  if (!open) return <button type="button" className="link promo-open" onClick={onOpen}><LineIcon name="ticket" size={18} />{t('promoHave')}</button>
  const accepted = check.data && check.data.code === value.trim().toUpperCase() ? check.data : null
  const failed = check.error && check.variables === value ? (lang === 'ru' ? check.error.fieldErrors.promoCode ?? check.error.message : t('promoInvalid')) : ''
  const discount = accepted ? [accepted.discountPercent ? `−${accepted.discountPercent}%` : '', accepted.discountText ?? ''].filter(Boolean).join(' · ') : ''
  return (
    <div className="field promo-field">
      <label htmlFor="promo-code">{t('promoLabel')}</label>
      <div className="promo-row">
        <input id="promo-code" value={value} maxLength={20} autoComplete="off" autoCapitalize="characters" placeholder={t('promoPlaceholder')}
          enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (value.trim()) check.mutate(value) } }}
          onChange={(e) => { check.reset(); onChange(e.target.value.toUpperCase()) }} />
        <button type="button" className="btn" disabled={!value.trim() || check.isPending} onClick={() => check.mutate(value)}>{t('promoCheck')}</button>
        {value && <button type="button" className="link" onClick={() => { check.reset(); onChange('') }}>{t('promoRemove')}</button>}
      </div>
      {accepted && <p className="pa-banner is-ok" role="status"><LineIcon name="check" size={18} /><span>{t('promoAccepted')}{discount ? `: ${discount}` : ''}. {t('promoClinicApplies')}</span></p>}
      {(failed || error) && <p className="error" role="alert">{failed || error}</p>}
    </div>
  )
}
