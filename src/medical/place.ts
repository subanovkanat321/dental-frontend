/** Вкладка медкарты. */
export type MedTab = 'teeth' | 'history' | 'plan' | 'anamnesis' | 'files' | 'notes'

/** Куда открыть медкарту: вкладка и сразу карточка нужного зуба (нажали зуб в обзоре карточки пациента). */
export type MedicalPlace = { tab?: MedTab; tooth?: number }
