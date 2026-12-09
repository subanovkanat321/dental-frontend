import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

type Clinic = Schemas['ClinicView']

/**
 * «О клинике → Новогоднее оформление» (V343): с 20 декабря по 10 января у всей клиники гирлянда и снежинки в CRM, в
 * самозаписи и на сайте клиники, а в боте — строка поздравления. Руководитель может выключить для всех; остальные видят,
 * как сейчас, и могут скрыть только у себя («Я → Оформление»).
 */
export function FestiveSetting({ canEdit, clinic }: { canEdit: boolean; clinic: Clinic }) {
  const client = useQueryClient()
  const on = !clinic.festiveOff
  const save = useMutation<Schemas['FestiveSettingsControllerFestiveView'], ApiError, boolean>({
    mutationFn: (off) => unwrap(api.PUT('/api/clinic/festive', { body: { off } })),
    onSuccess: (saved) => {
      client.setQueryData<Clinic>(['clinic'], (c) => (c ? { ...c, festiveOff: saved.off } : c))
      // То же значение в me.clinic — по нему рисует оформление оболочка CRM
      void client.invalidateQueries({ queryKey: ['me'] })
    },
  })
  return (
    <section className="card-block" aria-label="Новогоднее оформление">
      <h2>Новогоднее оформление</h2>
      <label className="check">
        <input type="checkbox" checked={on} disabled={!canEdit || save.isPending} onChange={(e) => save.mutate(!e.target.checked)} />
        Гирлянда и снежинки с 20 декабря по 10 января
      </label>
      <p className="hint small">
        Для всей клиники: в программе, в записи пациентов и на сайте клиники; в напоминаниях бота — строка «С наступающим!».
        Включается и выключается само по датам.{canEdit ? '' : ' Меняет руководитель.'} Скрыть только у себя — «Я → Оформление».
      </p>
      {save.error && <p className="error">{save.error.message}</p>}
    </section>
  )
}
