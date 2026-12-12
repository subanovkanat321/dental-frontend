import { createContext, useContext, useEffect } from 'react'

/**
 * «Дальше ›» карточки приёма по шагам: блоки с несохранённым черновиком (заметка, назначения, анкета) отдают сюда
 * свою обычную функцию сохранения — те же запросы, что их собственные кнопки «Сохранить». Кнопка «Дальше ›» внизу зовёт всё сразу перед переходом.
 * Вне режима «по шагам» реестра нет — хук ничего не делает, блоки работают как раньше.
 */
export type WorkFlush = () => Promise<unknown>

export type WorkRegistry = Map<string, WorkFlush>

export const WorkSaveContext = createContext<WorkRegistry | null>(null)

/** flush — когда есть что сохранить; null — черновика нет. */
export function useWorkSave(key: string, flush: WorkFlush | null): void {
  const registry = useContext(WorkSaveContext)
  useEffect(() => {
    if (!registry) return
    if (flush) registry.set(key, flush)
    else registry.delete(key)
    return () => { registry.delete(key) }
  }, [registry, key, flush])
}

/** Режим «по шагам»: блок прячет свою кнопку «Сохранить» — сохраняет общая внизу. */
export function useInWorkSave(): boolean {
  return useContext(WorkSaveContext) != null
}
