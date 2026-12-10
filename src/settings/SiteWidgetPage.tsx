import { useState } from 'react'

import type { Schemas } from '../api/client'
import { QrBlock } from '../clinic/BookingLinks'
import { DEFAULT_TEXT, inkOn, linkSnippet, siteLink, WIDGET_COLORS, widgetSnippet, type WidgetOptions } from './siteWidget'
import { SubHeader } from './SubHeader'
import './siteWidget.css'

type Me = Schemas['BookingViewsMe']

/** Куда вставить: коротко по популярным конструкторам и соцсетям. */
const PLACES: { title: string; steps: string }[] = [
  { title: 'Tilda', steps: 'Добавьте блок «Другое» → T123 «HTML-код», вставьте код кнопки и опубликуйте страницу. Чтобы кнопка была на всех страницах — «Настройки сайта» → «Ещё» → «HTML-код для вставки внутрь head».' },
  { title: 'WordPress', steps: 'Внешний вид → Виджеты (или «Редактор сайта») → блок «Произвольный HTML», вставьте код. Либо плагин вставки кода в подвал сайта, например «WPCode».' },
  { title: 'Wix', steps: 'Настройки → «Пользовательский код» → «+ Добавить код»: вставьте код, «Все страницы», место — «Body — конец».' },
  { title: 'Instagram', steps: 'Профиль → «Редактировать профиль» → «Ссылки» → «Добавить внешнюю ссылку»: вставьте ссылку. Код в Instagram не вставить — только ссылку. Своя ссылка для Instagram и готовые автоответы в Директ — вкладка «Instagram» рядом.' },
  { title: 'Linktree, Taplink', steps: 'Добавьте кнопку-ссылку «Записаться онлайн» с прямой ссылкой ниже.' },
  { title: '2ГИС', steps: 'Кабинет 2ГИС → «Кнопки» → «Запись онлайн» или поле «Сайт»: прямая ссылка ниже. Для отдельного учёта записей из карт — «Запись из 2ГИС и Google Карт» рядом.' },
  { title: 'Свой сайт (HTML)', steps: 'Вставьте код перед закрывающим тегом </body> на каждой странице, где нужна кнопка.' },
]

/**
 * «Настройки → Привлечение пациентов → Запись с вашего сайта»: у многих клиник уже есть свой сайт, Instagram или Linktree. Здесь —
 * код кнопки-виджета Tish (tish.kg/widget.js: плавающая кнопка, окно записи поверх сайта), его предпросмотр, свои текст, цвет и
 * сторона, а для мест, где кода не вставить, — прямые ссылки, ссылки на врачей и QR. Все ссылки — с меткой ?from=widget: записи
 * с сайта клиники видны в «Аналитика → Пациенты от Tish» строкой «С вашего сайта».
 */
export function SiteWidgetPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const code = me.clinic?.code
  const origin = window.location.origin
  const [o, setO] = useState<WidgetOptions>({ text: DEFAULT_TEXT, color: WIDGET_COLORS[0].hex, position: 'right' })
  const [copied, setCopied] = useState<{ key: string; ok: boolean } | null>(null)
  const [preview, setPreview] = useState(false)
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied({ key, ok: true })
    } catch {
      setCopied({ key, ok: false })
    }
  }
  const copiedNote = (key: string, what: string) => copied?.key === key && (copied.ok
    ? <p className="tone-ok small" role="status">{what} скопирован{what === 'Код' ? '' : 'а'}</p>
    : <p className="hint small" role="status">Скопировать не получилось — выделите текст и скопируйте вручную</p>)
  const doctors = (me.doctors ?? []).filter((d) => d.active)

  return (
    <section className="schedule-main site-widget">
      <SubHeader title="Запись с вашего сайта" onBack={onBack} />
      <section className="card-block">
        <p className="hint">Есть свой сайт, Instagram или Linktree? Поставьте туда онлайн-запись Tish: пациент выберет услугу, врача и время прямо
          на вашем сайте, а заявка придёт в расписание, как обычно. Записи с сайта видны в «Аналитика → Пациенты от Tish» — строкой «С вашего сайта».</p>
        {!code && <p className="error">У клиники ещё нет страницы записи — заполните «Клиника → О клинике».</p>}
      </section>
      {code && <>
        <section className="card-block" aria-labelledby="sw-button">
          <h2 id="sw-button">Кнопка на сайт</h2>
          <p className="hint">В углу сайта появится кнопка — по нажатию окно записи откроется поверх сайта, пациент никуда не уходит.</p>
          <div className="sw-options">
            <label className="field"><span>Текст кнопки</span>
              <input value={o.text} maxLength={40} onChange={(e) => setO({ ...o, text: e.target.value })} /></label>
            <fieldset className="sw-colors">
              <legend>Цвет</legend>
              {WIDGET_COLORS.map((c) => (
                <label key={c.hex} className={`sw-swatch${o.color === c.hex ? ' on' : ''}`} title={c.title}>
                  <input type="radio" name="sw-color" checked={o.color === c.hex} onChange={() => setO({ ...o, color: c.hex })} aria-label={c.title} />
                  <span style={{ background: c.hex }} aria-hidden="true" />
                </label>
              ))}
              <label className="sw-custom">
                <input type="color" aria-label="Свой цвет" value={o.color.toLowerCase()} onChange={(e) => setO({ ...o, color: e.target.value.toUpperCase() })} />
                <span>Свой</span>
              </label>
            </fieldset>
            <fieldset className="sw-position">
              <legend>Где</legend>
              <div className="segments" role="group" aria-label="Где кнопка">
                {(['left', 'right'] as const).map((p) => (
                  <button key={p} type="button" aria-pressed={o.position === p} onClick={() => setO({ ...o, position: p })}>
                    {p === 'left' ? 'Слева внизу' : 'Справа внизу'}</button>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="sw-preview">
            <div className="sw-fake" aria-hidden="true"><b>Ваш сайт</b><i /><i /><i className="short" /></div>
            {preview && <iframe className="sw-frame" title="Окно записи (предпросмотр)" src={`/c/${code}/embed?color=${o.color.slice(1)}`} />}
            <button type="button" className={`sw-fab ${o.position}`} style={{ background: o.color, color: inkOn(o.color) }} onClick={() => setPreview(!preview)}
              aria-expanded={preview}>{o.text.trim() || DEFAULT_TEXT}</button>
          </div>
          <p className="hint small">{preview ? 'Так выглядит окно записи. Нажмите кнопку ещё раз, чтобы закрыть.' : 'Предпросмотр: нажмите кнопку — откроется окно записи, как на сайте.'}</p>

          <label className="field"><span>Код для сайта</span>
            <textarea className="sw-code" readOnly rows={3} value={widgetSnippet(origin, code, o)} onFocus={(e) => e.currentTarget.select()} /></label>
          <div className="actions">
            <button type="button" className="btn primary" aria-label="Скопировать код для сайта" onClick={() => void copy('code', widgetSnippet(origin, code, o))}>Скопировать</button>
          </div>
          {copiedNote('code', 'Код')}
          <details className="sw-more">
            <summary>Своя кнопка вместо плавающей</summary>
            <p className="hint">Любая ссылка с <code>data-tish-book</code> открывает то же окно. Вставьте её в меню или на кнопку сайта, а в коде выше
              замените <code>data-position="{o.position}"</code> на <code>data-position="none"</code>, если плавающая кнопка не нужна.</p>
            <textarea className="sw-code" readOnly rows={2} value={linkSnippet(origin, code, o.text)} aria-label="Код ссылки" onFocus={(e) => e.currentTarget.select()} />
            <div className="actions"><button type="button" className="btn small" onClick={() => void copy('link-code', linkSnippet(origin, code, o.text))}>Скопировать</button></div>
            {copiedNote('link-code', 'Код')}
          </details>
        </section>

        <section className="card-block" aria-labelledby="sw-links">
          <h2 id="sw-links">Прямые ссылки</h2>
          <p className="hint">Где код не вставить — Instagram, Linktree, 2ГИС, WhatsApp — поставьте ссылку. Откроется запись вашей клиники.</p>
          <div className="booking-link">
            <b>Запись в клинику</b>
            <a href={siteLink(origin, code)} target="_blank" rel="noopener noreferrer">{siteLink(origin, code)}</a>
            <div className="actions"><button type="button" className="btn small" aria-label="Скопировать ссылку: запись в клинику" onClick={() => void copy('site', siteLink(origin, code))}>Скопировать</button></div>
            {copiedNote('site', 'Ссылка')}
            <QrBlock link={siteLink(origin, code)} />
          </div>
          {doctors.length > 0 && (
            <details className="sw-more">
              <summary>Ссылки на каждого врача</summary>
              <ul className="sw-doctors">
                {doctors.map((d) => {
                  const link = siteLink(origin, code, d.id)
                  return (
                    <li key={d.id}>
                      <span>{d.fullName}</span>
                      <a href={link} target="_blank" rel="noopener noreferrer">{link}</a>
                      <button type="button" className="btn small" aria-label={`Скопировать ссылку: ${d.fullName ?? ''}`} onClick={() => void copy(`d${d.id}`, link)}>Скопировать</button>
                      {copiedNote(`d${d.id}`, 'Ссылка')}
                    </li>
                  )
                })}
              </ul>
            </details>
          )}
        </section>

        <section className="card-block" aria-labelledby="sw-where">
          <h2 id="sw-where">Куда вставить</h2>
          <dl className="sw-places">
            {PLACES.map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.steps}</dd></div>)}
          </dl>
          <p className="hint small">Имя и телефон пациента вводятся в окне Tish и уходят прямо в Tish — ваш сайт их не видит. Заявки с одного устройства
            ограничены, как и на странице клиники.</p>
        </section>
      </>}
    </section>
  )
}
