import { openLink } from '../../lib/telegram'
import type { Ctx } from './model'
import { PaPage } from './ui'

/** Политика обработки данных: кто отвечает, какие данные, зачем, где, права — простыми словами. */
export function Privacy({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const holder = [me.clinic?.legalName || t('holderDefault'), me.clinic?.address].filter(Boolean).join(', ')
  const parts = [['privacyWho', holder], ['privacyWhat', t('privacyWhatText')], ['privacyWhy', t('privacyWhyText')], ['privacyWhere', t('privacyWhereText')], ['privacyRights', t('privacyRightsText')]] as const
  return (
    <PaPage title={t('privacyTitle')} className="privacy pa-narrow">
      <div className="pa-card">
        {parts.map(([title, text]) => <section key={title}><h2>{t(title)}</h2><p>{text}</p></section>)}
        {me.clinicContact && <p>{t('privacyContact', { phone: me.clinicContact })}</p>}
        {/* Полная политика Tish — страница сайта: в Telegram открывается его браузером */}
        <p><button type="button" className="link" onClick={() => openLink(`${window.location.origin}/privacy?lang=${ctx.lang}`)}>{t('privacyFull')}</button></p>
      </div>
    </PaPage>
  )
}
