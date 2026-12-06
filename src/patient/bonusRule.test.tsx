import { render, screen, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { createQueryClient } from '../api/queryClient'
import { bonusRuleText } from '../lib/bonusRule'
import { server } from '../test/server'
import { BonusCard } from './BonusCard'

/**
 * Правило бонусов словами (V334 бэкенда): разделы без бонусов и со своим процентом — пациенту честно, на карте бонусов
 * теми же словами, что в боте. Клиника вымышленная.
 */
const RULES: Schemas['CashbackGroupRule'][] = [
  { group: 'PROSTHETICS', earnPercent: 0 }, { group: 'IMPLANTS', earnPercent: 0 }, { group: 'ORTHODONTICS', earnPercent: 2 },
]

test('«5 % от оплаты, кроме: …» — ru и ky; правило не меньше общего не в счёт', () => {
  expect(bonusRuleText(5, RULES)).toBe('5\u00a0% от оплаты, кроме: Ортопедия, Имплантация; Ортодонтия — 2\u00a0%')
  expect(bonusRuleText(5, RULES, 'ky')).toBe('төлөмдүн 5\u00a0%ы, бонус берилбейт: Ортопедия, Имплантация; Ортодонтия — 2\u00a0%')
  expect(bonusRuleText(2, [{ group: 'ORTHODONTICS', earnPercent: 2 }])).toBe('2\u00a0% от оплаты')
  expect(bonusRuleText(5, undefined)).toBe('5\u00a0% от оплаты')
})

test('Карта бонусов показывает исключения разделов', async () => {
  server.use(http.get('*/api/patient/bonuses/77', () => HttpResponse.json({
    cardId: 77, clinicId: 1, clinicName: 'Стоматология «Тест»', balanceSom: 90, earnPercent: 5, spendPercent: 30, expireMonths: 0,
    groupRules: RULES, entries: [],
  } satisfies Schemas['CashbackCard'])))
  render(<QueryClientProvider client={createQueryClient({ queries: { retry: false } })}><BonusCard cardId={77} lang="ru" /></QueryClientProvider>)
  const card = await screen.findByRole('region', { name: '🎁 Карта бонусов' })
  expect(within(card).getByText(/За оплату приёма — бонусами 5\s% от оплаты, кроме: Ортопедия, Имплантация; Ортодонтия — 2\s%/)).toBeInTheDocument()
  expect(within(card).queryByText(/За каждую оплату приёма/)).not.toBeInTheDocument()
})
