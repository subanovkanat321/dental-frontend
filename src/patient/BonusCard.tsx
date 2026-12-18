import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, type Schemas, unwrap } from '../api/client'
import { shortDate, somText } from '../lib/time'
import { useQr } from '../lib/qr'
import { QrSvg } from '../lib/QrSvg'
import { BackButton } from '../lib/MainButton'
import { translator, type Lang } from './i18n'
import { bonusQrLink } from './bonusQr'
import { bonusRuleText, rulesInForce } from '../lib/bonusRule'
import './bonusCard.css'

type Card = Schemas['CashbackCard']
type CardQr = Schemas['CashbackCardQr']

/**
 * «🎁 Карта бонусов» пациента — в Mini App («Моя улыбка», кнопка бота «🎁 Мои бонусы») и в «Моём кабинете»: остаток в клинике,
 * как это работает, история (начислено, списано, сгорело) и QR для кассы по кнопке. Всё считает сервер; карта ничего не
 * хранит. Тексты — ru/ky из i18n пациента.
 */
export function BonusCard({ cardId, lang }: { cardId: number; lang: Lang }) {
  const t = translator(lang)
  const card = useQuery<Card>({ queryKey: ['patient-bonus-card', cardId], queryFn: () => unwrap(api.GET('/api/patient/bonuses/{cardId}', { params: { path: { cardId } } })) })
  const qr = useMutation<CardQr>({ mutationFn: () => unwrap(api.POST('/api/patient/bonuses/{cardId}/qr', { params: { path: { cardId } } })) })
  if (card.isPending) return <p className="hint" role="status">{t('loading')}</p>
  if (card.error || !card.data) return <p className="error" role="alert">{t('noConnection')}</p>
  const c = card.data
  const entries = c.entries ?? []
  return (
    <section className="bonus-card" aria-label={t('bonusCardTitle')}>
      <div className="bonus-plate">
        <span className="bonus-plate-label">{t('bonusBalance')}</span>
        <strong className="bonus-plate-sum num">{somText(c.balanceSom)}</strong>
        <span className="bonus-plate-clinic">{t('bonusAt', { clinic: c.clinicName ?? '' })}{c.patientName ? ` · 👤 ${c.patientName}` : ''}</span>
      </div>

      <div className="bonus-qr">
        {qr.data?.token ? <BonusQr token={qr.data.token} t={t} /> : (
          <button type="button" className="btn primary" disabled={qr.isPending} onClick={() => qr.mutate()}>{t('bonusQrShow')}</button>
        )}
        {qr.error != null && <p className="error" role="alert">{t('bonusQrError')}</p>}
      </div>

      <h2>{t('bonusHow')}</h2>
      <ul className="bonus-how">
        {/* Разделы без бонусов или со своим % (V334 бэкенда) — правило честно, словами: «5 % от оплаты, кроме: Ортопедия» */}
        <li>{rulesInForce(c.earnPercent, c.groupRules).length > 0
          ? t('bonusHowEarnRule', { rule: bonusRuleText(c.earnPercent, c.groupRules, lang) })
          : t('bonusHowEarn', { p: c.earnPercent })}</li>
        <li>{t('bonusHowSpend', { p: c.spendPercent })}</li>
        <li>{t('bonusHowNoStack')}</li>
        {c.expireMonths > 0 && <li>{t('bonusHowExpire', { n: c.expireMonths })}</li>}
        <li>{t('bonusHowOnly')}</li>
      </ul>

      <h2>{t('bonusHistory')}</h2>
      {entries.length === 0 ? <p className="hint">{t('bonusHistoryEmpty')}</p> : (
        <ul className="bonus-log">
          {entries.map((e) => (
            <li key={e.id}>
              <span>{t(`bonusKind_${e.kind ?? ''}`)}<span className="hint"> · {e.at ? shortDate(e.at) : ''}</span></span>
              <strong className={`num ${e.deltaSom > 0 ? 'tone-ok' : ''}`}>{e.deltaSom > 0 ? '+' : '−'}{somText(Math.abs(e.deltaSom))}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function BonusQr({ token, t }: { token: string; t: ReturnType<typeof translator> }) {
  const qr = useQr(bonusQrLink(window.location.origin, token))
  if (qr === 'error') return <p className="error" role="alert">{t('bonusQrError')}</p>
  if (!qr) return <p className="hint" role="status">{t('loading')}</p>
  return (
    <>
      <div className="bonus-qr-plate"><QrSvg qr={qr} label={t('bonusCardTitle')} /></div>
      <p className="hint small">{t('bonusQrHint')}</p>
    </>
  )
}

/**
 * Экран «🎁 Карта бонусов» в Mini App: из «Моей улыбки» — карта выбранной клиники; кнопкой бота (?screen=bonuses) — одна
 * карта сразу, несколько (клиники, семья) — список «Открыть карту».
 */
export function BonusesScreen({ lang, cardId, back }: { lang: Lang; cardId?: number; back: (() => void) | null }) {
  const t = translator(lang)
  const [chosen, setChosen] = useState<number | undefined>(cardId)
  const list = useQuery({ queryKey: ['patient-bonuses'], queryFn: () => unwrap(api.GET('/api/patient/bonuses')), enabled: chosen == null })
  const only = list.data?.length === 1 ? list.data[0]?.cardId : undefined
  const open = chosen ?? only
  return (
    <section className="screen bonuses">
      <BackButton onBack={open != null && cardId == null && only == null ? () => setChosen(undefined) : back} />
      <h1>{t('bonusCardTitle')}</h1>
      {open != null ? <BonusCard cardId={open} lang={lang} /> : list.isPending ? <p className="hint" role="status">{t('loading')}</p>
        : list.error ? <p className="error" role="alert">{t('noConnection')}</p>
          : (list.data ?? []).length === 0 ? <p className="hint">{t('bonusHistoryEmpty')}</p> : (
            <ul className="smile-list">
              {list.data!.map((b) => (
                <li key={b.cardId}>
                  <button type="button" className="btn bonus-open" onClick={() => setChosen(b.cardId)}>
                    <span>{t('smileBonus', { som: somText(b.balanceSom), clinic: b.clinicName ?? '' })}{b.patientName ? ` · 👤 ${b.patientName}` : ''}</span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
    </section>
  )
}
