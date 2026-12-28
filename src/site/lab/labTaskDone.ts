import { sendSite } from '../web'
import { useLab } from './labContext'
import { stageText } from './labStageTexts'
import type { LabTask } from './LabTaskText'

/** Задание сдано: сообщение с «Вернуть» — промах в списке исправляют одним нажатием, пока оно на экране. */
export function useTaskDone() {
  const { lang, act, toast } = useLab()
  const st = stageText(lang)
  return (t: LabTask) => toast({
    text: st('doneToast', { name: t.operation ?? t.work }),
    undo: { label: st('giveBackOk'), run: () => void act(() => sendSite('POST', `/web/l/tasks/${t.id}/status`, { status: 'IN_WORK' })) },
  })
}
