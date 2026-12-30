import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { Loading } from '../layout/Loading'
import { SubHelp } from '../layout/PageHead'
import { MAX_NAME, MAX_TAGS, missingDefaults, TAG_COLORS, usePatientTags, VIP, type Tag } from '../tags/tags'
import { SubHeader } from './SubHeader'

type Me = Schemas['BookingViewsMe']

/** Свежий список меток — в кэш; карточки и расписание перечитают названия и цвета. */
function useSaveTags() {
  const client = useQueryClient()
  return (list: Tag[]) => {
    client.setQueryData(['patient-tags'], list)
    for (const key of ['patient-card', 'appointments']) void client.invalidateQueries({ queryKey: [key] })
  }
}

/** Ошибка поля из 422 (errors[]) — под формой, иначе общее сообщение. */
function errorText(e: ApiError | null): string | null {
  if (!e) return null
  return Object.values(e.fieldErrors)[0] ?? e.message
}

/**
 * «Настройки → Пациенты и скидки → Метки» (V239 бэкенда) — свои цветные метки клиники: «ВИП», «Опаздывает», «Боится»… Видны в
 * шапке карточки пациента, точками у имени в расписании и в карточке приёма. Список меняет руководитель (до 16 меток,
 * название до 20 символов); ставят пациенту руководитель и регистратура. «ВИП» — встроенная: она же ⭐, её можно
 * переименовать и перекрасить, но не удалить.
 */
export function TagsPage({ me, onBack }: { me: Me; onBack: () => void }) {
  const tags = usePatientTags()
  const list = tags.data ?? []
  const admin = Boolean(me.admin)
  return (
    <section className="schedule-main tags-page">
      <SubHeader title="Метки пациентов" onBack={onBack}>
        <SubHelp title="Метки пациентов">Цветные метки — то, что важно знать о пациенте с одного взгляда: «Друг», «Родственник»,
          «По рекомендации», «Опаздывает», «Боится». Видны в шапке карточки пациента и точками у имени в расписании (наведите — название).
          Ставят и снимают руководитель и регистратура: в «Новой записи» (строка «Метки:») или в карточке пациента → строка меток под именем.
          Пациент меток не видит. «ВИП» — встроенная метка, она же ⭐ на записи. У метки может быть одна привилегия (нажмите на метку → «Скидка» или
          «Бонусы»): скидку Tish подставит в оплату такому пациенту (сотрудник может поменять или убрать, правила «Настройки → Пациенты
          и скидки → Скидки» те же), бонусы — повышенный процент «Бонусов пациентам», например ВИП — 10 % вместо обычных 5 %. Скидки и
          бонусы не суммируются: со скидкой бонусы за оплату не начисляются.</SubHelp>
      </SubHeader>
      {tags.isPending ? <Loading />
        : tags.error ? <p className="error" role="alert">{tags.error.message}</p>
          : (
            <>
              <ul className="tag-list" aria-label="Метки клиники">
                {list.map((t) => <TagRow key={t.id} tag={t} admin={admin} />)}
              </ul>
              {admin && (list.length < MAX_TAGS
                ? <div className="tags-add"><NewTag /><AddDefaults list={list} /></div>
                : <p className="hint">Это {MAX_TAGS} меток — больше уже трудно выбирать. Ненужную можно удалить.</p>)}
              {!admin && <p className="hint">Метки задаёт руководитель клиники.</p>}
            </>
          )}
    </section>
  )
}

/** Выбор цвета — кружками палитры (радиокнопки). */
function ColorPick({ value, onChange, name }: { value: string; onChange: (color: string) => void; name: string }) {
  return (
    <div className="tag-colors" role="radiogroup" aria-label="Цвет">
      {TAG_COLORS.map((c) => (
        <label key={c.key} className="tag-color" title={c.name}>
          <input type="radio" name={name} value={c.key} checked={value === c.key} onChange={() => onChange(c.key)} aria-label={c.name} />
          <span className={`tag-dot tag-${c.key}`} aria-hidden="true" />
        </label>
      ))}
    </div>
  )
}

/** «＋ Добавить готовые» (V255 бэкенда): вернуть удалённые «Друг», «Родственник»… — только каких нет; свои не трогаем. */
function AddDefaults({ list }: { list: Tag[] }) {
  const save = useSaveTags()
  const missing = missingDefaults(list)
  const add = useMutation<Tag[], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient-tags/defaults')),
    onSuccess: save,
  })
  if (!missing.length) return null
  return (
    <>
      <button type="button" className="btn small" disabled={add.isPending} title={missing.join(', ')} onClick={() => add.mutate()}>
        ＋ Добавить готовые ({missing.length})</button>
      {add.error && <p className="error" role="alert">{errorText(add.error)}</p>}
    </>
  )
}

/** Привилегия метки (V484 бэкенда) — одна: нет, скидка N % или бонусы N %. Скидки и бонусы не суммируются. */
type Privilege = 'none' | 'discount' | 'bonus'

const PRIVILEGES: [Privilege, string][] = [['none', 'Нет'], ['discount', 'Скидка'], ['bonus', 'Бонусы']]

function privilegeOf(tag: Tag): Privilege {
  return tag.discountPercent != null ? 'discount' : tag.bonusPercent != null ? 'bonus' : 'none'
}

function percentText(tag: Tag): string {
  const p = tag.discountPercent ?? tag.bonusPercent
  return p != null ? String(p) : ''
}

/**
 * «Привилегия» метки: «Нет / Скидка / Бонусы» и одно поле %. Скидку Tish подставит в оплату; бонусы — повышенный процент
 * «Бонусов пациентам» (больше обычного; проверит сервер). Бонусы в клинике выключены — «Бонусы» неактивна.
 */
function PrivilegeInput({ kind, value, onKind, onChange, id }: {
  kind: Privilege; value: string; onKind: (k: Privilege) => void; onChange: (v: string) => void; id: number
}) {
  const cashback = useQuery({ queryKey: ['cashback-settings'], queryFn: () => unwrap(api.GET('/api/clinic/cashback')), staleTime: 60_000 })
  const bonusOn = Boolean(cashback.data?.enabled)
  const base = cashback.data?.earnPercent ?? 5
  const hint = kind === 'discount' ? 'Скидка подставится в оплату — сотрудник может поменять. Со скидкой бонусы за оплату не начисляются.'
    : kind === 'bonus' ? `Повышенный процент бонусов вместо обычных ${base}\u00a0% — больше обычного, до 10\u00a0%. Несколько меток — больший.`
      : !bonusOn ? 'Бонусы по метке — когда включены «Бонусы пациентам».' : null
  return (
    <div className="tag-privilege">
      <div className="segments" role="group" aria-label="Привилегия метки">
        {PRIVILEGES.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} disabled={k === 'bonus' && !bonusOn && kind !== 'bonus'}
            title={k === 'bonus' && !bonusOn ? 'Сначала включите «Бонусы пациентам» в Настройках' : undefined}
            onClick={() => onKind(k)}>{label}</button>
        ))}
      </div>
      {kind !== 'none' && (
        <label className="tag-discount-field" htmlFor={`tag-percent-${id}`}>{kind === 'discount' ? 'Скидка, %' : 'Бонусы, % оплаты'}
          <input id={`tag-percent-${id}`} type="number" min={kind === 'bonus' ? base + 1 : 1} max={kind === 'bonus' ? 10 : 100} inputMode="numeric"
            placeholder={kind === 'bonus' ? String(Math.min(base + 5, 10)) : '10'} value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
      )}
      {hint && <p className="hint small tag-privilege-hint">{hint}</p>}
    </div>
  )
}

/** Строка «%» → число для запроса; пусто — нет. */
function percentOf(value: string): number | undefined {
  return value.trim() === '' ? undefined : Number(value)
}

/** «＋ Новая метка» — форма появляется по кнопке: каждый день она не нужна (владелец 2026-12-30: «каша»). */
function NewTag() {
  const save = useSaveTags()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState('blue')
  const add = useMutation<Tag[], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient-tags', { body: { name, color } })),
    onSuccess: (list) => {
      save(list)
      setName('')
      setOpen(false)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate()
  }
  if (!open) return <button type="button" className="btn small" onClick={() => setOpen(true)}>＋ Новая метка</button>
  return (
    <form className="card-block tag-new" onSubmit={submit} aria-label="Новая метка">
      <label className="field">Новая метка
        <input autoFocus value={name} maxLength={MAX_NAME} placeholder="Например, Опаздывает" onChange={(e) => { add.reset(); setName(e.target.value) }} />
      </label>
      <ColorPick name="new-tag-color" value={color} onChange={setColor} />
      <span className="tag-edit-actions">
        <button type="submit" className="btn primary" disabled={add.isPending || !name.trim()}>Добавить</button>
        <button type="button" className="btn" onClick={() => { add.reset(); setName(''); setOpen(false) }}>Отмена</button>
      </span>
      {add.error && <p className="error" role="alert">{errorText(add.error)}</p>}
    </form>
  )
}

/**
 * Метка — одна ровная строка: точка, название, привилегия, сколько пациентов. Руководитель нажимает на строку — название, цвет,
 * привилегия и «Удалить метку» внутри: в списке действий нет (владелец 2026-12-30: «каша»).
 */
function TagRow({ tag, admin }: { tag: Tag; admin: boolean }) {
  const save = useSaveTags()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(tag.name ?? '')
  const [color, setColor] = useState(tag.color ?? 'gray')
  const [kind, setKind] = useState<Privilege>(privilegeOf(tag))
  const [percent, setPercent] = useState(percentText(tag))
  const update = useMutation<Tag[], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patient-tags/{id}', {
      params: { path: { id: tag.id } },
      body: { name, color, discountPercent: kind === 'discount' ? percentOf(percent) : undefined, bonusPercent: kind === 'bonus' ? percentOf(percent) : undefined },
    })),
    onSuccess: (list) => {
      save(list)
      setEditing(false)
    },
  })
  const remove = useMutation<Tag[], ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patient-tags/{id}', { params: { path: { id: tag.id } } })),
    onSuccess: save,
  })
  const vip = tag.code === VIP
  if (editing) {
    return (
      <li className="tag-row editing">
        <form className="tag-edit-form" aria-label={`Изменить метку ${tag.name}`} onSubmit={(e) => { e.preventDefault(); update.mutate() }}>
          <input aria-label="Название" value={name} maxLength={MAX_NAME} onChange={(e) => { update.reset(); setName(e.target.value) }} />
          <ColorPick name={`tag-color-${tag.id}`} value={color} onChange={setColor} />
          <PrivilegeInput id={tag.id} kind={kind} value={percent} onKind={(k) => { update.reset(); setKind(k) }}
            onChange={(v) => { update.reset(); setPercent(v) }} />
          <span className="tag-edit-actions">
            <button type="submit" className="btn primary small" disabled={update.isPending || !name.trim()}>Сохранить</button>
            <button type="button" className="btn small" onClick={() => {
              setEditing(false); setName(tag.name ?? ''); setColor(tag.color ?? 'gray'); setKind(privilegeOf(tag)); setPercent(percentText(tag))
            }}>Отмена</button>
            {!vip && (
              <button type="button" className="link danger tag-remove" disabled={remove.isPending} aria-label={`Удалить метку ${tag.name}`}
                onClick={async () => {
                  // Ни у кого не стоит — без «снимется у всех пациентов (ни у кого)»
                  const question = tag.patients ? `Удалить метку «${tag.name}»? Она снимется у всех пациентов (${tag.patients} пац.).` : `Удалить метку «${tag.name}»?`
                  if (await ask(question, { ok: 'Удалить', danger: true })) remove.mutate()
                }}>Удалить</button>
            )}
          </span>
          {update.error && <p className="error" role="alert">{errorText(update.error)}</p>}
          {remove.error && <p className="error" role="alert">{errorText(remove.error)}</p>}
        </form>
      </li>
    )
  }
  const line = (
    <>
      <span className={`tag-dot tag-${tag.color ?? 'gray'}`} aria-hidden="true" />
      <span className="tag-name">{tag.name}{vip && ' ⭐'}</span>
      {tag.discountPercent != null && <span className="tag-discount num" title="Скидка по метке — подставится в оплату">скидка {tag.discountPercent} %</span>}
      {tag.bonusPercent != null && <span className="tag-discount num" title="Повышенный процент «Бонусов пациентам»">бонусы {tag.bonusPercent}{'\u00a0'}%</span>}
      <span className="hint num tag-count">{tag.patients ? `${tag.patients} пац.` : '—'}</span>
    </>
  )
  return (
    <li className="tag-row">
      {admin ? <button type="button" className="tag-line" aria-label={`Изменить метку ${tag.name}`} onClick={() => setEditing(true)}>{line}<span className="tag-go" aria-hidden="true">›</span></button>
        : <span className="tag-line">{line}</span>}
    </li>
  )
}
