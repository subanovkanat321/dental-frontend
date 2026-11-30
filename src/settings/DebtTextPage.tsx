import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { useSettings } from '../api/settings'
import { Loading } from '../layout/Loading'
import { SaveBar } from '../layout/SaveBar'
import { applyTemplate, DEBT_VARIABLES, templateProblems, type DebtVariable } from '../lib/reminderTemplate'
import { howToPay, STANDARD_DEBT } from '../lib/debt'
import { useDirty } from '../lib/unsaved'
import { SubHeader } from './SubHeader'
import { TemplateEditor } from './TemplateEditor'
import './reminder.css'

type Settings = Schemas['SettingsControllerSettings']

const NAMES = DEBT_VARIABLES.map(([name]) => name)

/** Вымышленные пациент и врач предпросмотра. */
const SAMPLE = { name: 'Айгуль', sum: '5 000 сом', doctor: 'Айгерим Садыкова' }

/**
 * «Настройки» → «Сообщения пациентам» → «Напоминание о долге» (только руководитель): вежливый текст, который уходит пациенту по кнопке
 * «Напомнить» в «Касса → Должники» и в карточке пациента — от бота клиники или в WhatsApp. Сумму и врачей подставляет
 * сервер, реквизиты — из «О клинике → Предоплата → Как перевести» (или врача, который берёт оплату сам).
 */
export function DebtTextPage({ onBack }: { onBack: () => void }) {
  const settings = useSettings()
  return (
    <section className="schedule-main">
      <SubHeader title="Напоминание о долге" onBack={onBack} />
      {settings.isPending ? <Loading />
        : settings.error ? <p className="error">{settings.error.message}</p>
          : <Editor settings={settings.data} />}
    </section>
  )
}

function Editor({ settings }: { settings: Settings }) {
  const client = useQueryClient()
  const [text, setText] = useState(settings.debtTemplate ?? STANDARD_DEBT)
  const own = !text.trim() || text.trim() === STANDARD_DEBT ? null : text.trim()
  const { dirty, commit } = useDirty({ own })
  const save = useMutation<Schemas['ClinicControllerDebtTemplate'], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/clinic/debt-template', { body: { debtTemplate: own ?? undefined } })),
    onSuccess: (saved) => {
      commit()
      client.setQueryData<Settings>(['settings'], (old) => old && ({ ...old, debtTemplate: saved.debtTemplate }))
    },
  })
  const change = (value: string) => {
    save.reset()
    setText(value)
  }
  const values = {
    имя: SAMPLE.name, сумма: SAMPLE.sum, врач: SAMPLE.doctor, клиника: settings.clinicName, оплата: howToPay(settings.paymentDetails), телефон: settings.clinicPhone,
  }
  const preview = applyTemplate<DebtVariable>(own ?? STANDARD_DEBT, values, NAMES)
  const serverError = save.error && (save.error.fieldErrors.debtTemplate ?? save.error.message)

  return (
    <form className="form reminder-text" aria-label="Текст напоминания о долге" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <section className="card-block">
        <p className="hint">
          Уходит пациенту, когда вы нажимаете «Напомнить» в «Касса → Должники» или в карточке пациента: от бота клиники, а без
          бота — в WhatsApp. Одному пациенту — не чаще раза в 3 дня. Сумму Tish подставит сам.
        </p>
        <TemplateEditor label="Текст напоминания" value={text} onChange={change} standard={STANDARD_DEBT} rows={7}
          variables={DEBT_VARIABLES} sample={values}
          required={[{ name: 'сумма', warning: 'Нет «＋ сумма» — пациент не узнает, сколько оплатить.' }]}
          preview={(
            <figure className="reminder-preview" aria-label="Сообщение пациенту">
              <figcaption>Telegram и WhatsApp</figcaption>
              <p className="reminder-bubble">{`💳 Напоминание об оплате\n\n${preview}`}</p>
            </figure>
          )} />
        <details className="hint small">
          <summary>Откуда берутся {'{оплата}'} и {'{телефон}'}</summary>
          <p>
            {'{оплата}'} — реквизиты из «Клиника → О клинике → Предоплата за запись → Как перевести»; у врача на аренде кресла — его «Как
            оплатить мне» в «Моём профиле». QR в Telegram уходит картинкой, в WhatsApp — ссылкой. {'{телефон}'} — номер клиники; если в
            «Напоминании о приёме» выбран «Номер врача приёма» и весь долг — за приёмы одного врача, его номер. Пациенту, который выбрал
            в боте кыргызский, без своего текста уходит стандартный на кыргызском.
          </p>
        </details>
      </section>
      <SaveBar dirty={dirty} saving={save.isPending} saved={save.isSuccess} savedText="Текст напоминания о долге сохранён"
        disabled={templateProblems(text, NAMES).invalid} error={serverError} />
    </form>
  )
}
