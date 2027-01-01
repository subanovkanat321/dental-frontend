import { plural } from '../lib/plural'
import { useHideOpenPlace, useOpenMap, useTurnOpenMap } from './useCatalog'

/**
 * Слой «с открытой карты» в каталоге tish.kg — под строкой каталога в «Рассылке клиникам». Это не список из 2ГИС: данные
 * OpenStreetMap показывать можно (лицензия ODbL, подпись «© OpenStreetMap» сайт ставит сам), но решает владелец — слой выключен,
 * пока он его не включит. У мест только название, адрес и точка: без телефона и записи. Попросили убрать или закрылись — «Убрать».
 */
export function OpenMapLine() {
  const { data } = useOpenMap()
  const turn = useTurnOpenMap()
  const hide = useHideOpenPlace()
  if (!data) return null
  const error = turn.error ?? hide.error
  const free = data.places.filter((p) => !p.known)
  return (
    <section className="outreach-catalog" aria-label="Клиники с открытой карты">
      <label className="toggle-row">
        <span className="toggle-row-text">
          <strong>Показывать клиники с открытой карты{data.on && `: ${data.shown} ${plural(data.shown, 'место', 'места', 'мест')}`}</strong>
          <span className="hint">Стоматологии из OpenStreetMap — название, адрес и точка на карте, без телефона и записи. На сайте они идут после
            клиник Tish и согласившихся, с подписью «© OpenStreetMap». Клиника нашла себя — «Это ваша клиника?» ведёт её на регистрацию.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" aria-label="Показывать клиники с открытой карты" checked={data.on} disabled={turn.isPending}
          onChange={(e) => turn.mutate(e.target.checked)} />
      </label>
      <details className="open-map-places">
        <summary>Места на карте: {free.length}</summary>
        <ul>
          {free.map((p) => (
            <li key={p.id} className={p.hidden ? 'is-hidden' : undefined}>
              <span><strong>{p.name}</strong> <span className="hint">{p.city}{p.address && `, ${p.address}`}</span></span>
              <button type="button" className="btn small ghost" disabled={hide.isPending} aria-label={`${p.hidden ? 'Вернуть' : 'Убрать'}: ${p.name}`}
                onClick={() => hide.mutate({ id: p.id, hidden: !p.hidden })}>{p.hidden ? 'Вернуть' : 'Убрать'}</button>
            </li>
          ))}
        </ul>
        {data.places.length > free.length && (
          <p className="hint">Ещё {data.places.length - free.length} не показываем: такая клиника уже есть в каталоге или отказалась.</p>
        )}
      </details>
      {error && <p className="error" role="alert">{error.message}</p>}
    </section>
  )
}
