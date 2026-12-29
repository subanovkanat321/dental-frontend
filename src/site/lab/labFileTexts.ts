import { translator, type LinkLang } from '../linkPage'

/** Столько же принимает сервер (LabFiles.MAX_BYTES бэкенда): большой файл не гоняем зря. */
export const MAX_BYTES = 10 * 1024 * 1024

/** То же с видом файла: в отказе сервера только русский текст, а здесь он на языке кабинета. */
export const suits = ({ name, type }: File) => /\.(jpe?g|png|webp|pdf|stl|ply|obj|zip|rar|7z)$/i.test(name) || ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(type)

/** «Фото и файлы» заказа (V568 бэкенда) — ru/ky. */
const TEXTS = {
  ru: {
    files: 'Фото и файлы', rule: 'Клиника видит фото готовой работы и то, что вы ей показали. Без лица и фамилии пациента.', ruleTech: 'Видят руководитель и техники этого заказа. Без лица и фамилии пациента.',
    show: 'Показать клинике', hide: 'Скрыть от клиники', showN: 'Показать клинике: {name}', hideN: 'Скрыть от клиники: {name}', seen: 'видит клиника', fromClinic: 'от клиники',
    kinds: 'Файл — до 10 МБ: PDF, STL, PLY, OBJ или архив.', photo: 'Фото', file: 'Файл', uploading: 'Загружаем {n} из {all}…',
    photoN: 'Фото {n}', tooBig: '«{name}» больше 10 МБ — такой файл не загрузить.', badPhoto: 'Не удалось прочитать фото — выберите другое.',
    badKind: '«{name}» не подойдёт: нужны фото, PDF, STL, PLY, OBJ или архив.', tooMany: 'У заказа уже {max} файлов — удалите лишнее.',
    remove: 'Удалить', removeN: 'Удалить: {name}', removeAsk: 'Удалить файл «{name}»?', removePhoto: 'Удалить это фото?', cancel: 'Отмена',
    owner: 'Руководитель', kb: '{n} КБ', mb: '{n} МБ',
  },
  ky: {
    files: 'Сүрөттөр жана файлдар', rule: 'Клиника даяр жумуштун сүрөтүн жана сиз көрсөткөндү гана көрөт. Бейтаптын жүзү жана фамилиясы болбосун.', ruleTech: 'Жетекчи жана ушул заказдын техниктери көрөт. Бейтаптын жүзү жана фамилиясы болбосун.',
    show: 'Клиникага көрсөтүү', hide: 'Клиникадан жашыруу', showN: 'Клиникага көрсөтүү: {name}', hideN: 'Клиникадан жашыруу: {name}', seen: 'клиника көрөт', fromClinic: 'клиникадан',
    kinds: 'Файл — 10 МБга чейин: PDF, STL, PLY, OBJ же архив.', photo: 'Сүрөт', file: 'Файл', uploading: 'Жүктөлүүдө: {all} ичинен {n}…',
    photoN: '{n}-сүрөт', tooBig: '«{name}» 10 МБдан чоң — мындай файл жүктөлбөйт.', badPhoto: 'Сүрөт окулган жок — башкасын тандаңыз.',
    badKind: '«{name}» туура келбейт: сүрөт, PDF, STL, PLY, OBJ же архив керек.', tooMany: 'Бул заказда {max} файл бар — ашыкчасын өчүрүңүз.',
    remove: 'Өчүрүү', removeN: 'Өчүрүү: {name}', removeAsk: '«{name}» файлы өчүрүлсүнбү?', removePhoto: 'Бул сүрөт өчүрүлсүнбү?', cancel: 'Жокко чыгаруу',
    owner: 'Жетекчи', kb: '{n} КБ', mb: '{n} МБ',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const fileText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

/** «340 КБ», «2,4 МБ». */
export const sizeText = (lang: LinkLang, bytes: number) => bytes < 1024 * 1024
  ? fileText(lang)('kb', { n: Math.max(1, Math.round(bytes / 1024)) })
  : fileText(lang)('mb', { n: (bytes / 1024 / 1024).toFixed(1).replace('.', ',').replace(',0', '') })
