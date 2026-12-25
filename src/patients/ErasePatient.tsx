import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { Loading } from '../layout/Loading'
import { Sheet } from '../layout/Sheet'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { shortDate, somText } from '../lib/time'

type Patient = Schemas['PatientView']

/** Слово подтверждения — то же проверяет сервер (ErasureController.CONFIRM). */
const WORD = 'УДАЛИТЬ'

/**
 * «Удалить насовсем» — только руководителю, из «⋯» карточки. Всё о человеке стирается; оплаченные приёмы остаются в кассе и
 * отчётах без имени, иначе задним числом изменились бы выручка и зарплаты. Остался аванс — сначала вернуть деньги.
 */
export function ErasePatient({ patient, onClose, onErased }: { patient: Patient; onClose: () => void; onErased: () => void }) {
  const client = useQueryClient()
  const [word, setWord] = useState('')
  const preview = useQuery({
    queryKey: ['patient-erasure', patient.id], staleTime: 0,
    queryFn: () => unwrap(api.GET('/api/patients/{id}/erasure', { params: { path: { id: patient.id } } })),
  })
  const erase = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patients/{id}/erasure', { params: { path: { id: patient.id } }, body: { confirm: word } })),
    onSuccess: () => {
      onErased()
      // Всё, кроме запросов самого удалённого: карточка ещё закрывается и получила бы на них «не найден»
      void client.invalidateQueries({ predicate: (q) => !q.queryKey.includes(patient.id) })
    },
  })
  const p = preview.data
  const advance = (p?.advanceSom ?? 0) > 0
  return (
    <Sheet label="Удалить пациента насовсем" title="Удалить пациента насовсем?" onClose={onClose} dirty={word !== ''}>
      {preview.isPending && <Loading />}
      {preview.error && <p className="error" role="alert">{preview.error.message}</p>}
      {p && (
        <form className="form delete-account" aria-label="Удалить пациента" onSubmit={(e) => { e.preventDefault(); erase.mutate() }}>
          <p><strong>{patient.fullName}</strong></p>
          <ul className="delete-account-list">
            <li>Сотрутся имя, телефон, медкарта, карта зубов, план лечения, договоры и переписка
              {p.files > 0 && <>, а также {p.files} {plural(p.files, 'файл', 'файла', 'файлов')} и снимки</>}.</li>
            {p.upcoming > 0 && <li>{p.upcoming} {plural(p.upcoming, 'будущая запись', 'будущие записи', 'будущих записей')} — удалятся, время освободится. Пациенту об этом не напишем.</li>}
            {p.visits > 0 && <li>{p.visits} {plural(p.visits, 'приём останется', 'приёма останутся', 'приёмов останутся')} в кассе и отчётах без имени — «Пациент удалён».</li>}
            {p.debtSom > 0 && <li><strong>Долг {somText(p.debtSom)} спишется.</strong></li>}
            <li>Клиника обязана хранить медицинские записи — если они нужны, сначала распечатайте медкарту.</li>
            <li>Вернуть нельзя. В резервных копиях данные хранятся до 60 дней.</li>
          </ul>
          {advance ? (
            <p className="error" role="alert">У пациента остался аванс {somText(p.advanceSom)}. Сначала верните его: «Деньги» → «Вернуть аванс».</p>
          ) : (
            <label className="field"><span>Чтобы подтвердить, введите {WORD}</span>
              <input value={word} autoComplete="off" autoCapitalize="characters" onChange={(e) => { erase.reset(); setWord(e.target.value) }} />
            </label>
          )}
          {erase.error && <p className="error" role="alert">{erase.error.fieldErrors.confirm ?? erase.error.message}</p>}
          <div className="row-actions">
            {!advance && (
              <button type="submit" className="btn danger-fill" disabled={erase.isPending || word.trim().toUpperCase() !== WORD}>
                {erase.isPending ? 'Удаляем…' : 'Удалить насовсем'}</button>
            )}
            <button type="button" className="btn" onClick={onClose}>Отмена</button>
          </div>
        </form>
      )}
    </Sheet>
  )
}

/** Плашка в карточке: пациент удалился из приложения и просит удалить данные. Решает руководитель, остальные только видят. */
export function EraseAsked({ patient, admin, onErase }: { patient: Patient; admin: boolean; onErase: () => void }) {
  const client = useQueryClient()
  const keep = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.DELETE('/api/patients/{id}/erasure', { params: { path: { id: patient.id } } })),
    onSuccess: () => client.invalidateQueries(),
  })
  if (!patient.eraseAskedAt) return null
  return (
    <div className="no-booking" role="note">
      <p>Пациент просит удалить его данные ({shortDate(patient.eraseAskedAt)}){admin ? '' : ' — решает руководитель'}.</p>
      {admin && (
        <div className="actions">
          <button type="button" className="btn small danger" onClick={onErase}>Удалить насовсем…</button>
          <button type="button" className="btn small" disabled={keep.isPending}
            onClick={() => void ask('Оставить карточку? Просьба пациента закроется.', { ok: 'Оставить' }).then((ok) => { if (ok) keep.mutate() })}>Оставить карточку</button>
        </div>
      )}
      {keep.error && <p className="error" role="alert">{keep.error.message}</p>}
    </div>
  )
}
