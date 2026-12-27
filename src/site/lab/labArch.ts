import type { ArchTexts } from '../../medical/ToothArch'
import type { LinkLang } from '../linkPage'

/** Подписи дуги зубов (medical/ToothArch) в кабинете лаборатории — ru/ky. */
export const ARCH: Record<LinkLang, ArchTexts & { jaws: readonly [string, string] }> = {
  ru: {
    jaw: 'Челюсть', upper: 'Верхняя', lower: 'Нижняя', both: 'Обе', hint: '', right: 'ПРАВАЯ', left: 'ЛЕВАЯ', jaws: ['Верхняя челюсть', 'Нижняя челюсть'],
    pick: { tap: 'Нажимайте зубы — отметятся ✓', sweep: 'или проведите по нескольким', quick: 'Быстро:', quickName: 'Быстрый выбор', all: 'Вся челюсть', rightSide: 'Правая сторона',
      leftSide: 'Левая сторона', front: 'Передние', back: 'Жевательные', picked: 'Отмечено' },
  },
  ky: {
    jaw: 'Жаак', upper: 'Үстүңкү', lower: 'Астыңкы', both: 'Экөө', hint: '', right: 'ОҢ', left: 'СОЛ', jaws: ['Үстүңкү жаак', 'Астыңкы жаак'],
    pick: { tap: 'Тиштерди басыңыз — ✓ белгиленет', sweep: 'же бир нечесинин үстүнөн жүргүзүңүз', quick: 'Тез:', quickName: 'Тез тандоо', all: 'Бүт жаак', rightSide: 'Оң жагы',
      leftSide: 'Сол жагы', front: 'Алдыңкылар', back: 'Азуулар', picked: 'Белгиленди' },
  },
}
