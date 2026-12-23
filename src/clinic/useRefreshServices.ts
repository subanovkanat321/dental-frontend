import { useQueryClient } from '@tanstack/react-query'

/** После правки прайса — обновить всё, что показывает услуги. */
export function useRefreshServices() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: ['service-types'] })
    void client.invalidateQueries({ queryKey: ['service-catalog'] })
    // Новой услуге сервер сам ставит памятку и материалы по умолчанию
    void client.invalidateQueries({ queryKey: ['care-memo-links'] })
    void client.invalidateQueries({ queryKey: ['service-supplies'] })
    void client.invalidateQueries({ queryKey: ['starter'] })
    // Услуги приходят и в me (новая запись, выбор услуги)
    void client.invalidateQueries({ queryKey: ['me'] })
    // Срок профосмотра услуги меняет списки «Профосмотр» и «Позвать снова»
    void client.invalidateQueries({ queryKey: ['recall'] })
    void client.invalidateQueries({ queryKey: ['comebacks'] })
  }
}
