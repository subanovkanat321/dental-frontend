import { createContext, useContext, useState } from 'react'

import type { LinkLang } from '../linkPage'
import type { SiteProblem } from '../web'
import type { AppText } from './labAppTexts'
import type { LabData, Work } from './labData'
import type { OwnStatus } from './labOwnTexts'

/** Всплывающее сообщение: что сделано и, если есть, следующий шаг («Написать клинике») или отмена промаха. */
export type Toast = { text: string; bad?: boolean; action?: { label: string; href: string; told?: () => void }; undo?: { label: string; run: () => void } }

type Answer = { status: number; problem: SiteProblem | null }
/** Действие, потом свежие данные; не вышло — почему, всплывающим сообщением. */
export type Act = (run: () => Promise<Answer>) => Promise<boolean>

export type LabContextValue = {
  lang: LinkLang
  tr: AppText
  data: LabData
  works: Work[]
  /** false — вошёл техник, своей лаборатории у него нет */
  lab: boolean
  today: string
  busy: boolean
  reload: () => Promise<void>
  act: Act
  /** Перевести работу в состояние; told — клинике об этом уже пишут в WhatsApp */
  move: (w: Work, stage: OwnStatus, told?: boolean) => Promise<boolean>
  toast: (t: Toast) => void
  /** Перейти по адресу кабинета; replace — без шага «Назад» (фильтр, вид) */
  go: (hash: string, replace?: boolean) => void
  /** Недописанное в формах, пока открыт кабинет ({@link useKept}) */
  kept: Map<string, unknown>
}

export const LabContext = createContext<LabContextValue | null>(null)

export function useLab(): LabContextValue {
  const value = useContext(LabContext)
  if (!value) throw new Error('LabContext пуст: экран кабинета нужно открывать внутри LabApp')
  return value
}

/** Черновик формы, который не пропадает, когда заглянули в другой раздел; undefined — черновика нет, показываем сохранённое. */
export function useKept<T>(key: string): [T | undefined, (value: T | undefined) => void] {
  const { kept } = useLab()
  const [value, setValue] = useState(() => kept.get(key) as T | undefined)
  return [value, (next) => {
    if (next === undefined) kept.delete(key)
    else kept.set(key, next)
    setValue(next)
  }]
}
