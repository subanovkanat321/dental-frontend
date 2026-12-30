import type { Schemas } from '../../api/client'
import { translator, type LinkLang } from '../linkPage'

export type Rework = Schemas['LabReworkViewsRework']
export type ReworkReason = NonNullable<Rework['reason']>
export type ReworkFault = NonNullable<Rework['fault']>

/** Чаще всего — первыми: оттиск, цвет и посадка — главные причины переделок (docs/research/lab-tools-shops-branches.md бэкенда). */
export const REASONS: ReworkReason[] = ['IMPRESSION', 'SHADE', 'FIT', 'BITE', 'CONTACT', 'SHAPE', 'BROKEN', 'CHANGED', 'OTHER']
export const FAULTS: ReworkFault[] = ['LAB', 'CLINIC']

/** Переделки лаборатории (V600): возврат, карточка заказа и отчёт — ru/ky. */
const TEXTS = {
  ru: {
    IMPRESSION: 'Оттиск или скан', SHADE: 'Цвет', FIT: 'Посадка', BITE: 'Прикус', CONTACT: 'Контакты', SHAPE: 'Форма', BROKEN: 'Скол, поломка', CHANGED: 'Клиника передумала', OTHER: 'Другое',
    LAB: 'Наша', CLINIC: 'Клиники', none: 'Причину не назвали',
    when: 'Когда отдадите снова?', why: 'Почему вернули', fault: 'Чья ошибка', material: 'Материалы заново, сом', charge: 'Взять с клиники, сом',
    chargeHint: 'Добавим в заказ работу «Переделка» — клиника увидит, за что платит.',
    title: 'Переделка', titleN: 'Переделки: {n}', name: 'Назвать причину', change: 'Изменить', save: 'Сохранить', cancel: 'Отмена', private: 'Клиника этого не видит.',
    byLab: 'ошибка наша', byClinic: 'ошибка клиники', materials: 'материалы {som}', techs: 'техникам {som}', charged: 'клиника платит {som}',
    report: 'Почему переделывают', returned: 'Вернули', was: 'было {n}', faults: 'Наша ошибка / клиники', cost: 'Обошлось', paid: 'Платят клиники',
    unnamed: 'Причину не назвали — откройте заказ и выберите её',
  },
  ky: {
    IMPRESSION: 'Калып же скан', SHADE: 'Түсү', FIT: 'Отурушу', BITE: 'Тиштем', CONTACT: 'Контакттар', SHAPE: 'Формасы', BROKEN: 'Сынды', CHANGED: 'Клиника оюн өзгөрттү', OTHER: 'Башка',
    LAB: 'Биздики', CLINIC: 'Клиниканыкы', none: 'Себеби айтылган жок',
    when: 'Кайра качан бересиз?', why: 'Эмнеге кайтарышты', fault: 'Кимдин катасы', material: 'Кайра кеткен материал, сом', charge: 'Клиникадан алуу, сом',
    chargeHint: 'Заказга «Переделка» деген жумуш кошулат — клиника эмне үчүн төлөп жатканын көрөт.',
    title: 'Кайра жасоо', titleN: 'Кайра жасоо: {n}', name: 'Себебин көрсөтүү', change: 'Өзгөртүү', save: 'Сактоо', cancel: 'Жокко чыгаруу', private: 'Клиника муну көрбөйт.',
    byLab: 'ката биздики', byClinic: 'ката клиниканыкы', materials: 'материал {som}', techs: 'техниктерге {som}', charged: 'клиника {som} төлөйт',
    report: 'Эмнеге кайра жасалат', returned: 'Кайтарылды', was: 'мурун {n}', faults: 'Биздин ката / клиниканыкы', cost: 'Чыгым болду', paid: 'Клиникалар төлөйт',
    unnamed: 'Себеби айтылган жок — заказды ачып, тандаңыз',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const reworkText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)
