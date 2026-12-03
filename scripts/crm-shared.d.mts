// Типы для crmShared.test.ts (сам генератор — обычный JS, его запускает node)
export const OUTPUT: string
export const SOURCES: string[]
export function patientFiles(): string[]
export function classNames(files: string[]): (name: string) => boolean
export function buildShared(): string
