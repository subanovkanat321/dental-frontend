/**
 * Вместо кнопки WhatsApp у пациента без номера (V274 бэкенда: записали «как в тетради», по имени): WhatsApp открыть
 * не на что — подсказка «добавьте номер»; есть куда — ссылкой в карточку пациента (там «＋ Добавить номер»).
 */
export function NoPhone({ onOpen }: { onOpen?: () => void }) {
  return onOpen
    ? <button type="button" className="link no-phone small" title="WhatsApp — когда в карточке будет номер" onClick={onOpen}>Нет номера — добавьте</button>
    : <span className="hint small no-phone">Нет номера — добавьте его в карточке</span>
}
