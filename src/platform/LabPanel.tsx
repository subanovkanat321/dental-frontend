import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../api/client'
import { LAB_CABINET } from '../lib/brand'
import { ask } from '../lib/confirm'
import { labPath } from '../lib/labSite'
import { openLink } from '../lib/telegram'
import { agoText, whatsappUrl } from '../lib/texts'
import { formatPhone } from '../lib/time'
import { useClose } from '../lib/useClose'
import { LABS, labLine, labTitle, useEnterLab, type Lab } from './labs'

/** Карточка лаборатории справа: войти в кабинет (владелец), связаться, её страница, удалить — только заведённую для проверки. */
export function LabPanel({ lab, owner, onClose }: { lab: Lab; owner: boolean; onClose: () => void }) {
  const close = useClose(onClose)
  return (
    <aside className="panel platform-card" aria-label="Лаборатория на платформе">
      <header className="panel-head">
        <div>
          <h2>{labTitle(lab)}</h2>
          <span className="hint">{labLine(lab)}</span>
          {lab.test && <p className="tone-ok">Для проверки: номер вымышленный, поэтому сообщения из кабинета никому не уйдут</p>}
        </div>
        <button type="button" className="btn ghost" aria-label="Закрыть" onClick={close}>✕</button>
      </header>
      {owner && <EnterBox lab={lab} />}
      {!lab.test && <ContactBox lab={lab} />}
      <PageBox lab={lab} />
      <ShownBox lab={lab} />
      {owner && lab.test && <DeleteBox lab={lab} onDeleted={close} />}
    </aside>
  )
}

/** Войти руководителем или техником: у техника свой кабинет — задания и заработок, без цен и долгов. */
function EnterBox({ lab }: { lab: Lab }) {
  const enter = useEnterLab()
  return (
    <section className="form" aria-label="Войти в кабинет">
      <h3>Войти в кабинет</h3>
      <p className="hint">{lab.test
        ? 'Меняйте что угодно — это лаборатория для проверки.'
        : 'Откроется настоящий кабинет: всё, что вы там измените, увидят лаборатория и её клиники.'} Вернуться — полосой наверху кабинета.</p>
      <div className="actions">
        <button type="button" className="btn primary" disabled={enter.isPending} onClick={() => enter.mutate({ phone: lab.phone })}>Войти как руководитель</button>
      </div>
      {lab.techs.length > 0 && (
        <>
          <h4>Или как техник</h4>
          <ul className="calm-list" aria-label="Техники">
            {lab.techs.map((t) => (
              <li key={t.id} className="calm-row">
                <span className="calm-main">
                  <span className="calm-title"><strong className="calm-name">{t.name}</strong></span>
                  <span className="calm-sub">{!t.enters ? 'номер не указан — сам он не входит' : lab.test ? 'задания и заработок' : t.seenAt ? `заходил ${agoText(t.seenAt)}` : 'сам ещё не заходил'}</span>
                </span>
                {t.enters && (
                  <span className="calm-act">
                    <button type="button" className="btn" aria-label={`Войти как техник: ${t.name}`} disabled={enter.isPending}
                      onClick={() => enter.mutate({ phone: lab.phone, techId: t.id })}>Войти</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {enter.error && <p className="error" role="alert">{enter.error.message}</p>}
    </section>
  )
}

/** Позвонить или написать. Ещё не заходила — в WhatsApp сразу приглашение со ссылкой на кабинет. */
function ContactBox({ lab }: { lab: Lab }) {
  const text = lab.visited
    ? 'Здравствуйте! Это Tish.'
    : `Здравствуйте! Это Tish. Клиника присылает вам заказы через нашу программу — они собраны в вашем кабинете: ${window.location.origin}${LAB_CABINET}. Вход по этому номеру, бесплатно.`
  return (
    <section className="form" aria-label="Связаться с лабораторией">
      <h3>Связаться</h3>
      <p><a href={`tel:+${lab.phone}`}>{formatPhone(lab.phone)}</a>{lab.visited && <span className="hint"> · сообщения в Telegram {lab.notified ? 'получает' : 'выключены'}</span>}</p>
      <div className="actions">
        <a className="btn" href={`tel:+${lab.phone}`}>Позвонить</a>
        <button type="button" className="btn" onClick={() => openLink(whatsappUrl(lab.phone, text))}>{lab.visited ? 'Написать в WhatsApp' : 'Пригласить в WhatsApp'}</button>
      </div>
    </section>
  )
}

/** Страница лаборатории для всех: чужое название или чужие фото — скрыть, исправили — вернуть. Кабинет при этом работает. */
function PageBox({ lab }: { lab: Lab }) {
  const client = useQueryClient()
  const page = lab.page
  const block = useMutation<Lab[], ApiError, boolean>({
    mutationFn: (blocked) => unwrap(api.PUT('/api/platform/labs/{code}/blocked', { params: { path: { code: page!.code } }, body: { blocked } })),
    onSuccess: (rows) => client.setQueryData(LABS, rows),
  })
  const toggle = async () => {
    if (page!.blocked || await ask(`Скрыть страницу «${labTitle(lab)}»? По ссылке и в списке лабораторий её больше не увидят, кабинет продолжит работать.`, { ok: 'Скрыть' })) block.mutate(!page!.blocked)
  }
  return (
    <section className="form" aria-label="Страница лаборатории">
      <h3>Её страница для всех</h3>
      {!page ? <p className="hint">Своей страницы лаборатория пока не сделала.</p> : (
        <>
          {page.published && !page.blocked && <a className="invite-link" href={labPath(page.code)} target="_blank" rel="noopener noreferrer">{window.location.origin}{labPath(page.code)}</a>}
          <p className={page.blocked ? 'tone-bad' : page.published ? 'tone-ok' : 'hint'}>
            {page.blocked ? 'Скрыта нами — посетители её не видят' : page.published ? 'Открыта' : 'Лаборатория её пока не открыла'}
            <span className="hint"> · работ в прайсе: {page.works} · фото: {page.photos}</span></p>
          {(page.published || page.blocked) && (
            <div className="actions">
              <button type="button" className="btn" disabled={block.isPending} onClick={() => void toggle()}>{page.blocked ? 'Показать снова' : 'Скрыть от посетителей'}</button>
            </div>
          )}
          {block.error && <p className="error" role="alert">{block.error.message}</p>}
        </>
      )}
    </section>
  )
}

/** Видят ли лабораторию клиники в «Справочнике города». Кто уже добавил — работает с ней дальше; страница по ссылке открывается. */
function ShownBox({ lab }: { lab: Lab }) {
  const client = useQueryClient()
  const show = useMutation<Lab[], ApiError, boolean>({
    mutationFn: (shown) => unwrap(api.PUT('/api/platform/labs/shown', { body: { phone: lab.phone, shown } })),
    onSuccess: (rows) => client.setQueryData(LABS, rows),
  })
  // Своей страницы нет — в справочнике её и так нет
  if (!lab.page && !lab.test) return null
  const open = lab.page?.published && !lab.page.blocked
  return (
    <section className="form" aria-label="Справочник клиник">
      <h3>Справочник клиник</h3>
      <label className="check">
        <input type="checkbox" checked={lab.shown} disabled={show.isPending} onChange={(e) => show.mutate(e.target.checked)} />
        <span>Показывать клиникам</span>
      </label>
      <p className="hint">{!lab.shown ? 'Клиники не видят её в «Справочнике города». Кто уже добавил — работает с ней как раньше.'
        : open ? `Клиники видят её в «Справочнике города» и могут добавить к себе.${lab.test ? ' С пометкой «Пример для знакомства».' : ''}`
          : 'Появится в «Справочнике города», когда её страница будет открыта: кабинет → «Моя страница».'}</p>
      {show.error && <p className="error" role="alert">{show.error.message}</p>}
    </section>
  )
}

function DeleteBox({ lab, onDeleted }: { lab: Lab; onDeleted: () => void }) {
  const client = useQueryClient()
  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/platform/labs', { body: { phone: lab.phone } })),
    onSuccess: () => {
      client.setQueryData<Lab[]>(LABS, (rows) => rows?.filter((l) => l.phone !== lab.phone))
      onDeleted()
    },
  })
  return (
    <div className="danger-zone form">
      <h3>Удалить лабораторию</h3>
      <p className="hint">Вместе с заказами, прайсом, техниками и страницей. Настоящую лабораторию отсюда удалить нельзя.</p>
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
      <button type="button" className="btn danger" disabled={remove.isPending}
        onClick={() => void ask(`Удалить «${labTitle(lab)}»? Вернуть её будет нельзя.`, { ok: 'Удалить' }).then((yes) => yes && remove.mutate())}>Удалить</button>
    </div>
  )
}
