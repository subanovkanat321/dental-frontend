import { EmptyState } from '../../layout/EmptyState'
import type { LineIconName } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { somText } from '../../lib/time'
import { cabinetText } from '../cabinet/texts'
import { usePapers } from './data'
import { Extract } from './Extract'
import { errorText, type Ctx, type PapersTab } from './model'
import { ContractItem, ImageItem, PaymentItem, PrescriptionItem, WorkItem } from './PaperItems'
import { PaPage, PaSwitch } from './ui'

/**
 * «Оплаты и документы»: сколько оплачено и осталось, квитанции, назначения врача, снимки и договоры — свои, во всех клиниках (сервер
 * сам отбирает карточки по Telegram). Раньше всё лежало одной лентой, и квитанцию искали под снимками.
 */
export function Papers({ ctx, tab }: { ctx: Ctx; tab?: PapersTab }) {
  const { me, t, lang } = ctx
  const ct = cabinetText(lang)
  const papers = usePapers()
  const d = papers.data
  const payments = d?.payments ?? []
  const rx = d?.prescriptions ?? []
  const contracts = d?.contracts ?? []
  const pictures = [...(d?.works ?? []).map((w) => ({ work: w })), ...(d?.images ?? []).map((image) => ({ image }))]
  const paid = payments.reduce((sum, p) => sum + p.paidSom, 0)
  const debt = payments.reduce((sum, p) => sum + Math.max(0, p.debtSom), 0)
  const all: { value: PapersTab; label: string; icon: LineIconName; count: number }[] = [
    { value: 'pay', label: t('paTabPay'), icon: 'receipt', count: payments.length }, { value: 'rx', label: t('paTabRx'), icon: 'pill', count: rx.length },
    { value: 'images', label: t('paTabImages'), icon: 'image', count: pictures.length }, { value: 'contracts', label: t('paTabContracts'), icon: 'signDoc', count: contracts.length },
  ]
  // Просили вкладку адресом — её; иначе первая, где что-то есть
  const now = tab ?? all.find((x) => x.count > 0)?.value ?? 'pay'
  const empty = d != null && all.every((x) => x.count === 0)
  return (
    <PaPage title={t('paPapers')} sub={t('paPapersSub')} className="pa-papers">
      {papers.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {papers.error && <p className="error" role="alert">{errorText(t, papers.error, me.clinicContact)}</p>}
      {empty && <EmptyState title={t('paNoPapers')}>{t('paNoPapersHint')}</EmptyState>}
      {d && !empty && (
        <>
          {payments.length > 0 && (
            <dl className="pa-totals">
              <div><dt>{t('paTotalPaid')}</dt><dd className="num">{somText(paid)}</dd></div>
              <div className={debt > 0 ? 'is-debt' : 'is-ok'}><dt>{t('paTotalDebt')}</dt><dd className="num">{debt > 0 ? somText(debt) : t('paAllPaid')}</dd></div>
            </dl>
          )}
          {debt > 0 && <p className="pa-hint">{t('paDebtHow')}</p>}
          <PaSwitch label={t('paPapers')} value={now} options={all} onChange={(value) => ctx.instead({ name: 'papers', tab: value })} />
          {all.find((x) => x.value === now)!.count === 0 ? <EmptyState compact title={t('paNoneHere')} /> : (
            <ul className="pa-list pa-paper-list">
              {now === 'pay' && payments.map((p) => <PaymentItem key={p.appointmentId} p={p} t={ct} lang={lang} />)}
              {now === 'rx' && rx.map((p) => <PrescriptionItem key={p.appointmentId} p={p} t={ct} lang={lang} />)}
              {now === 'images' && pictures.map((x) => ('work' in x ? <WorkItem key={x.work.id} w={x.work} t={ct} lang={lang} /> : <ImageItem key={x.image.id} f={x.image} t={ct} lang={lang} />))}
              {now === 'contracts' && contracts.map((c) => <ContractItem key={c.id} c={c} t={ct} lang={lang} />)}
            </ul>
          )}
        </>
      )}
      {d && <Extract t={ct} lang={lang} />}
    </PaPage>
  )
}
