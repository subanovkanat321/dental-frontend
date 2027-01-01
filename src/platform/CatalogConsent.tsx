import { plural } from '../lib/plural'
import { shortDate } from '../lib/time'
import type { OutreachLead } from './outreach'
import { useAgreeToCatalog, useCatalogState } from './useCatalog'

/**
 * Каталог tish.kg/clinics над списком клиник: сколько согласившихся видно и что делать дальше. Переключателя «показать всех»
 * нет нарочно (владелец, 2026-12-30: «Только согласившиеся»): список собран из 2ГИС, публиковать его целиком их лицензия
 * запрещает. Места с открытой карты OpenStreetMap — другой источник и отдельный выключатель ниже ({@link OpenMapLine}).
 */
export function CatalogLine() {
  const { data } = useCatalogState()
  if (!data) return null
  return (
    <section className="outreach-catalog" aria-label="Каталог tish.kg/clinics">
      <strong>Каталог tish.kg/clinics{data.shown > 0 && `: ${data.shown} ${plural(data.shown, 'клиника', 'клиники', 'клиник')} из этого списка`}</strong>
      <p className="hint">Видны только согласившиеся. Откройте клинику → «Предложить каталог», ответит «да» — «Клиника согласна».
        {data.noAddress > 0 && ` Согласились, но без адреса: ${data.noAddress} — впишите его, и карточка появится.`}
        {data.requests > 0 && ` Записались: ${data.requests}, клиники подтвердили — ${data.confirmed}.`}</p>
    </section>
  )
}

/** Каталог в открытой карточке клиники: спросить, отметить «да», убрать по просьбе. */
export function CatalogConsent({ lead: l, onOffer }: {
  lead: OutreachLead
  /** Открыть чат с готовым вопросом; нет ни телефона, ни Instagram — кнопки нет */
  onOffer?: () => void
}) {
  const agree = useAgreeToCatalog(l.id)
  return (
    <div className="outreach-consent" role="group" aria-label="Каталог tish.kg">
      {l.catalogAgreedAt ? (
        <>
          <span>{l.address
            ? <span className="tone-ok">✓ В каталоге tish.kg с {shortDate(l.catalogAgreedAt)}</span>
            : <span className="tone-wait">Согласна на каталог, но без адреса её там нет — впишите его в «Изменить».</span>}</span>
          <button type="button" className="btn small ghost" disabled={agree.isPending} onClick={() => agree.mutate(false)}>Убрать из каталога</button>
        </>
      ) : (
        <>
          {onOffer && <button type="button" className="btn small" onClick={onOffer}>🗺 Предложить каталог</button>}
          <button type="button" className="btn small" disabled={agree.isPending} onClick={() => agree.mutate(true)}
            title="Нажимайте, когда клиника ответила «да»: её название, адрес и телефон появятся на tish.kg/clinics">✓ Клиника согласна</button>
        </>
      )}
      {agree.error && <p className="error" role="alert">{agree.error.message}</p>}
    </div>
  )
}
