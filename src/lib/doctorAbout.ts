/**
 * «О враче» по умолчанию (задача владельца 2026-12-08): пока врач не написал «Кратко о себе», пациенты на его странице и в
 * Mini App видят спокойный стандартный текст — как «О клинике» у клиники. Только правда, общая для любого врача, и данные
 * его же профиля: с какого возраста принимает детей (или «детский» в специализации). Никакого опыта, образования и «лучший
 * в городе». В базе текста нет: поменяли профиль — поменялся текст; написал врач своё — показываем своё.
 */
export type AboutLang = 'ru' | 'ky' | 'en'

export type AboutFacts = { specialty?: string | null; childrenFrom?: number | null }

/** Детский врач по специализации («Детский стоматолог»), когда возраст детей не указан. */
const KIDS_SPECIALTY = /детск|педиатр|балдар/i

/**
 * Стандартный текст «О враче» на языке lang. Специализацию и языки на странице и в Mini App уже видно строкой выше — текст
 * их не повторяет: кого принимает (если указано) и как проходит первый приём.
 */
export function defaultDoctorAbout(f: AboutFacts, lang: AboutLang = 'ru'): string {
  const c = f.childrenFrom ?? (f.specialty && KIDS_SPECIALTY.test(f.specialty) ? -1 : null)
  if (lang === 'ky') {
    const kids = c == null ? '' : c === -1 ? 'Балдарды кабыл алат. ' : c >= 18 ? 'Чоңдорду кабыл алат. '
      : `Чоңдорду жана ${c === 0 ? 'алгачкы айлардан' : `${c} жаштан`} баштап балдарды кабыл алат. `
    return `${kids}Тиштерди кылдат карап чыгып, абалын түшүндүрөт. Дарылоонун жолдорун айтып, баасын алдын ала билдирет — чечимди өзүңүз кабыл аласыз.`
  }
  if (lang === 'en') {
    const kids = c == null ? '' : c === -1 ? 'Treats children. ' : c >= 18 ? 'Sees adults. '
      : `Sees adults and children ${c === 0 ? 'from the first months' : `from age ${c}`}. `
    return `${kids}Examines carefully and explains what is going on with your teeth. Talks you through the treatment options and tells you the price in advance — the decision is yours.`
  }
  const kids = c == null ? '' : c === -1 ? 'Лечит детей. ' : c >= 18 ? 'Принимает взрослых. '
    : `Принимает взрослых и детей ${c === 0 ? 'с первых месяцев' : `с ${c} ${c === 1 ? 'года' : 'лет'}`}. `
  return `${kids}Внимательно осмотрит и объяснит, что происходит с зубами. Расскажет о вариантах лечения и заранее назовёт стоимость — решение остаётся за вами.`
}

/** Что показать пациенту: своё «Кратко о себе» или стандартный текст. */
export function doctorAbout(about: string | null | undefined, f: AboutFacts, lang: AboutLang = 'ru'): string {
  return about?.trim() || defaultDoctorAbout(f, lang)
}
