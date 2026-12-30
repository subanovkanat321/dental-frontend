import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { HomeSignButton } from '../contract/HomeSign'
import { ANAMNESIS_BY_PATIENT, anamnesisStale, useAnamnesis, useAnamnesisNeed } from '../api/anamnesis'
import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { briefDate, shortDate } from '../lib/time'
import { Loading } from '../layout/Loading'
import { useInWorkSave, useWorkSave } from '../lib/workSave'
import { useUnsaved } from '../lib/unsaved'

type Anamnesis = Schemas['AnamnesisView']
type Item = Schemas['AnamnesisItem']

const SECTIONS: [string, string][] = [['QUESTION', 'Вопросы'], ['DISEASE', 'Болезни']]

/**
 * Плашка «перед лечением»: аллергия, лекарства, болезни — что отмечено «да» у вопросов «в плашке».
 * compact — в карточке приёма: без текстовых полей, только главное.
 */
export function MedAlerts({ an, compact = false }: { an?: Anamnesis; compact?: boolean }) {
  const shown = (an?.items ?? []).filter((i) => i.alert && (i.yes || i.text) && !(compact && i.kind === 'TEXT'))
  if (!shown.length) return null
  const allergy = shown.some((i) => i.code === 'ALLERGY')
  return (
    <div className={allergy ? 'med-alert danger' : 'med-alert'} role="note" aria-label="Важно перед лечением">
      {shown.map((i) => <div key={i.questionId}>{i.label || (i.title ?? '').replace(/\?$/, '')}{i.text ? `: ${i.text}` : ''}</div>)}
    </div>
  )
}

/**
 * Ответ пациента в боте перед визитом на «Что-то изменилось в здоровье?» (V435 бэкенда) — сервер присылает только ответ
 * новее последней правки анкеты. «Без изменений» — спокойной строкой; «есть изменения» — жёлтой плашкой: пока пациент не
 * заполнил анкету по ссылке, уточнить перед лечением.
 */
export function BotHealthAnswer({ an }: { an?: Anamnesis }) {
  if (!an?.botAnswer || !an.botAnsweredAt) return null
  const when = shortDate(an.botAnsweredAt)
  return an.botAnswer === 'SAME'
    ? <p className="hint tone-ok">✓ Пациент подтвердил в боте {when}: в здоровье без изменений</p>
    : <div className="med-alert" role="note">Пациент ответил в боте {when}: в здоровье есть изменения — анкету по ссылке ещё не заполнил, уточните перед лечением</div>
}

/**
 * Важное из анкеты пилюлей в шапке карточки приёма, у времени: «⚠ Аллергия: лидокаин · +1» (жёлтая, аллергия — красная).
 * Нажать — раскрыть весь список (как плашка) и «Анкета в медкарте ›». Только тому, кто видит медкарту: остальным в
 * карточке — нейтральный «❗ Важно для врача» без текста. Отметок нет — ничего.
 */
export function MedAlertPill({ an, onOpen }: { an?: Anamnesis; onOpen?: () => void }) {
  const [open, setOpen] = useState(false)
  const shown = (an?.items ?? []).filter((i) => i.alert && (i.yes || i.text) && i.kind !== 'TEXT')
  if (!shown.length) return null
  const text = (i: Item) => `${i.label || (i.title ?? '').replace(/\?$/, '')}${i.text ? `: ${i.text}` : ''}`
  const allergy = shown.find((i) => i.code === 'ALLERGY')
  const first = allergy ?? shown[0]!
  const more = shown.length - 1
  const all = shown.map(text).join(', ')
  // Значок ⚠ уже стоит в пилюле: «⚠️» из подписи вопроса («⚠️ Аллергия») не повторяем — было «⚠ ⚠️ Аллергия: …»
  const pillText = text(first).replace(/^\u26A0\uFE0F?\s*/u, '')
  return (
    <>
      <button type="button" className={allergy ? 'med-pill danger' : 'med-pill'} aria-expanded={open}
        aria-label={`Важно перед лечением: ${all}`} title={all} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">⚠</span><span className="med-pill-text">{pillText}</span>{more > 0 && <span className="med-pill-more">+{more}</span>}
      </button>
      {open && (
        <div className={allergy ? 'med-alert danger' : 'med-alert'} role="note" aria-label="Важно перед лечением">
          {shown.map((i) => <div key={i.questionId}>{text(i)}</div>)}
          {onOpen && <button type="button" className="link med-alert-open" onClick={onOpen}>Анкета в медкарте ›</button>}
        </div>
      )}
    </>
  )
}

const important = (an: Anamnesis) => (an.items ?? []).some((i) => i.alert && (i.yes || i.text) && i.kind !== 'TEXT')

/**
 * «✓ Анкета заполнена 29 дек, пациентом · важного нет · Открыть» у пациента в карточке приёма: заполнена — видно всегда, а не
 * только когда есть аллергия. Регистратуре — без ответов: только «заполнена». Больше года — рядом «Анкете больше года».
 */
export function AnamnesisFilled({ patientId, an, clinical, onOpen }: { patientId: number; an?: Anamnesis; clinical: boolean; onOpen?: () => void }) {
  const need = useAnamnesisNeed(patientId, !clinical).data
  const at = clinical ? an?.updatedAt : need?.filledAt
  if (!at || anamnesisStale({ updatedAt: at })) return null
  const byPatient = clinical ? an?.updatedBy === ANAMNESIS_BY_PATIENT : need?.byPatient
  return (
    <p className="hint anamnesis-filled">
      <span className="tone-ok">✓ Анкета заполнена {briefDate(at)}{byPatient ? ', пациентом' : ''}</span>
      {clinical && an && !important(an) && ' · важного нет'}
      {clinical && onOpen && <> · <button type="button" className="link" onClick={onOpen}>Открыть</button></>}
    </p>
  )
}

type Answer = { yes: boolean; text: string }

/**
 * Анкета в медкарте: вопросы клиники галочками, «да» открывает «что именно». Одна на пациента —
 * врачи клиники видят одно и то же. Вопросы настраивают в «Настройки → Документы для пациента → Анкета».
 * compact — шаг «Анамнез» карточки приёма по шагам (2026-12-12): заполнена — коротко «что важно» и «Изменить»,
 * пустая — одна строка «Анкеты нет» с «Заполнить здесь» и «📲 Заполнить дома»; весь список галочек — по нажатию.
 * В медкарте заполненная — тоже сводкой: кто и когда, ответы «да», «остальные — нет»; пустые галочки читались как «не заполнено».
 */
export function AnamnesisBlock({ patientId, readOnly = false, compact = false }: { patientId: number; readOnly?: boolean; compact?: boolean }) {
  const an = useAnamnesis(patientId)
  const [editing, setEditing] = useState(false)
  const title = an.data?.child ? 'Анкета ребёнка: развитие, привычки, аллергии' : 'Анкета: аллергии, болезни, лекарства'
  if (compact && an.data && (an.data.items?.length ?? 0) > 0 && !editing) {
    return (
      <section className="card-block anamnesis-short" aria-label="Анкета пациента">
        <h2>{an.data.child ? 'Анкета ребёнка' : 'Анкета'}</h2>
        <AnamnesisSummary an={an.data} />
        {!readOnly && (
          <div className="actions">
            <button type="button" className="btn" onClick={() => setEditing(true)}>{an.data.updatedAt ? 'Изменить' : 'Заполнить здесь'}</button>
            {!an.data.updatedAt && <HomeSignButton patientId={patientId} kind="ANAMNESIS" />}
          </div>
        )}
      </section>
    )
  }
  return (
    <section className="card-block">
      <h2>{title}</h2>
      {an.isPending && <Loading />}
      {an.error && <p className="error">{an.error.message}</p>}
      {/* «Подписать дома» (V384): пациент заполнит анкету по одноразовой ссылке — ответы придут сюда с пометкой «пациент, дома» */}
      {an.data?.updatedAt && !editing ? (
        <>
          <AnamnesisAnswers an={an.data} />
          {!readOnly && (
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditing(true)}>Изменить</button>
              <HomeSignButton patientId={patientId} kind="ANAMNESIS" title="Попросить обновить" quiet />
            </div>
          )}
        </>
      ) : an.data && (
        <>
          {!readOnly && !an.data.updatedAt && <div className="actions"><HomeSignButton patientId={patientId} kind="ANAMNESIS" /></div>}
          <AnamnesisForm patientId={patientId} an={an.data} readOnly={readOnly} onSaved={() => setEditing(false)}
            onTouched={() => setEditing(true)} />
        </>
      )}
    </section>
  )
}

/** Заполненная анкета в медкарте: кто и когда, ответы «да» словами; про остальные вопросы — одной строкой. */
function AnamnesisAnswers({ an }: { an: Anamnesis }) {
  const items = an.items ?? []
  const said = items.filter((i) => i.yes || i.text)
  const rest = items.filter((i) => !i.yes && !i.text && i.kind !== 'TEXT').length
  return (
    <>
      <p className="tone-ok">✓ Заполнена {briefDate(an.updatedAt!)}{an.updatedBy ? ` · ${an.updatedBy}` : ''}</p>
      {anamnesisStale(an) && <p className="hint">Больше года назад — уточните у пациента.</p>}
      <BotHealthAnswer an={an} />
      {said.length > 0 && (
        <ul className="anamnesis-answers" aria-label="Ответы пациента">
          {said.map((i) => (
            <li key={i.questionId} className={i.alert && i.kind !== 'TEXT' ? 'alert' : undefined}>
              <span>{(i.title ?? '').replace(/\?$/, '')}</span> <b>{i.text || 'да'}</b>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && <p className="hint">{said.length ? 'На остальные вопросы — «нет».' : 'На все вопросы — «нет».'}</p>}
    </>
  )
}

/** Коротко о заполненной анкете: что важно перед лечением (или «ничего важного»), когда и кем обновлена */
function AnamnesisSummary({ an }: { an: Anamnesis }) {
  if (!an.updatedAt) return <p className="hint">Анкеты нет — заполните здесь или отправьте пациенту.</p>
  return (
    <>
      <MedAlerts an={an} compact />
      {!important(an) && <p className="tone-ok">✓ Аллергий и важного не отмечено</p>}
      <BotHealthAnswer an={an} />
      <p className="hint small">Обновлена {shortDate(an.updatedAt)}{an.updatedBy ? ` · ${an.updatedBy}` : ''}
        {anamnesisStale(an) ? ' — больше года назад, уточните' : ''}</p>
    </>
  )
}

/**
 * Галочки анкеты. Храним только то, что врач поменял сам: остальное — всегда свежие ответы сервера. Заполнил пациент, пока
 * медкарта открыта, — его ответы появятся здесь, а не потеряются под старыми. Не успели появиться — сервер ответит 409.
 */
function AnamnesisForm({ patientId, an, readOnly, onSaved, onTouched }: { patientId: number; an: Anamnesis; readOnly: boolean; onSaved?: () => void; onTouched?: () => void }) {
  const client = useQueryClient()
  const items = an.items ?? []
  const [edits, setEdits] = useState<Record<number, Answer>>({})
  const answers: Record<number, Answer> = {
    ...Object.fromEntries(items.map((i) => [i.questionId, { yes: Boolean(i.yes), text: i.text ?? '' }])), ...edits,
  }
  // Что-то поменяли и не сохранили — «Дальше ›» карточки приёма по шагам сохранит тем же PUT
  const touched = Object.keys(edits).length > 0
  const save = useMutation<Anamnesis, ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/patients/{patientId}/anamnesis', {
      params: { path: { patientId } },
      body: {
        answers: items.map((i) => {
          const a = answers[i.questionId]!
          return { questionId: i.questionId, yes: i.kind === 'TEXT' ? false : a.yes, text: i.kind === 'CHECK' ? undefined : a.text }
        }),
        seen: { at: an.updatedAt },
      },
    })),
    onError: (e) => { if (e.code === 'anamnesis-changed') void client.invalidateQueries({ queryKey: ['anamnesis', patientId] }) },
    onSuccess: (saved) => {
      setEdits({})
      client.setQueryData(['anamnesis', patientId], saved)
      // ❗ на записях в расписании — заново по свежей анкете
      void client.invalidateQueries({ queryKey: ['med-alert', patientId] })
      void client.invalidateQueries({ queryKey: ['anamnesis-need', patientId] })
      onSaved?.()
    },
  })
  // Другая вкладка медкарты, «назад» и Esc спросят, а не сотрут отмеченное молча
  useUnsaved(touched && !readOnly)
  useWorkSave('anamnesis', touched && !readOnly ? save.mutateAsync : null)
  // В карточке приёма по шагам своей кнопки нет — сохраняет общая «Дальше ›» внизу
  const shared = useInWorkSave()
  const set = (id: number, patch: Partial<Answer>) => {
    save.reset()
    // Начал отмечать — форма открыта до «Сохранить»: придёт анкета от пациента — не свернётся в сводку вместе с отметками
    onTouched?.()
    setEdits({ ...edits, [id]: { ...answers[id]!, ...patch } })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  if (!items.length) return <p className="hint">В анкете клиники нет вопросов — добавьте их в «Настройки → Документы для пациента → Анкета».</p>

  const field = (i: Item) => {
    const a = answers[i.questionId]!
    if (i.kind === 'TEXT') {
      return (
        <label key={i.questionId} className="field"><span>{i.title}</span>
          <textarea rows={2} maxLength={500} placeholder={i.hint ?? ''} value={a.text} onChange={(e) => set(i.questionId, { text: e.target.value })} /></label>
      )
    }
    return (
      <div key={i.questionId} className="question">
        <label className="check"><input type="checkbox" checked={a.yes} onChange={(e) => set(i.questionId, { yes: e.target.checked })} /> {i.title}</label>
        {i.kind === 'CHECK_TEXT' && a.yes && (
          <input aria-label={`${i.title} — что именно`} placeholder={i.hint || 'Что именно'} maxLength={500} value={a.text}
            onChange={(e) => set(i.questionId, { text: e.target.value })} />
        )}
      </div>
    )
  }

  return (
    <form className="anamnesis" aria-label="Анкета пациента" onSubmit={submit}>
      <MedAlerts an={an} />
      <BotHealthAnswer an={an} />
      {/* Ассистент — только смотрит: поля выключены, без «Сохранить» */}
      <fieldset className="anamnesis-grid" disabled={readOnly}>
        {SECTIONS.map(([code, name]) => {
          // Детские вопросы (V311 бэкенда) — своей группой «Ребёнок»
          const list = items.filter((i) => i.section === code && i.who !== 'CHILD')
          return list.length ? (
            <fieldset key={code} className="anamnesis-col">
              <legend>{name}</legend>
              {list.map(field)}
            </fieldset>
          ) : null
        })}
        {items.some((i) => i.who === 'CHILD') && (
          <fieldset className="anamnesis-col anamnesis-kids">
            <legend>Ребёнок</legend>
            {items.filter((i) => i.who === 'CHILD').map(field)}
          </fieldset>
        )}
      </fieldset>
      {an.updatedAt && <p className="hint">Обновлено {shortDate(an.updatedAt)}{an.updatedBy ? ` · ${an.updatedBy}` : ''}</p>}
      {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
      {save.isSuccess && <p className="tone-ok" role="status">Анкета сохранена</p>}
      {!readOnly && !shared && <button type="submit" className="btn primary" disabled={save.isPending}>Сохранить анкету</button>}
    </form>
  )
}
