import { useState } from 'react'

import { EmptyState } from '../../layout/EmptyState'
import { Loading } from '../../layout/Loading'
import { FriendCard } from '../../refer/FriendCard'
import { BonusCard } from '../BonusCard'
import { useBonuses } from './data'
import { errorText, type Ctx } from './model'
import { callName } from './names'
import { PaPage, PaSwitch } from './ui'

/** «Бонусы»: карта с остатком, историей и QR для кассы (карт несколько — переключатель сверху) и «Приведи друга». */
export function Bonuses({ ctx, cardId }: { ctx: Ctx; cardId?: number }) {
  const { me, t, lang } = ctx
  const list = useBonuses()
  const [chosen, setChosen] = useState(cardId)
  const cards = (list.data ?? []).filter((b) => b.cardId != null)
  // Просили карту, которой в списке нет (кнопка бота со старым номером) — карта сама скажет, что не открылась
  const open = chosen ?? cards[0]?.cardId
  return (
    <PaPage title={t('paBonuses')} sub={t('paBonusSub')} className="pa-bonuses">
      <div className="pa-cols">
        <div className="pa-col">
          {cards.length > 1 && (
            <PaSwitch label={t('bonusCardTitle')} value={String(open)} onChange={(id) => setChosen(Number(id))}
              options={cards.map((b) => ({ value: String(b.cardId), label: [b.clinicName, b.patientName && callName(b.patientName)].filter(Boolean).join(' · ') }))} />
          )}
          {open != null ? <BonusCard key={open} cardId={open} lang={lang} /> : list.isPending ? <Loading text={t('loading')} offlineText={t('offlineWait')} />
            : list.error ? <p className="error" role="alert">{errorText(t, list.error, me.clinicContact)}</p>
              : <EmptyState title={t('paNoBonus')}>{t('paNoBonusHint')}</EmptyState>}
        </div>
        <div className="pa-col"><FriendCard t={t} /></div>
      </div>
    </PaPage>
  )
}
