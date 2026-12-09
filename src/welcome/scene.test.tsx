import { render, screen } from '@testing-library/react'

import { WelcomeScene } from './Scene'

test('сценка заставки: картинка с подписью для экранного диктора, «ззз» скрыты от него', () => {
  const { container } = render(<WelcomeScene />)
  expect(screen.getByRole('img', { name: 'Врач лечит зуб пациенту в кресле под лампой' })).toBeInTheDocument()
  expect(container.querySelector('.ws-zzz')).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelectorAll('.ws-zzz text')).toHaveLength(3)
  // Пациент со спины: затылок над подголовником, «класс» из-за кресла
  expect(container.querySelector('.ws-head .ws-hair')).not.toBeNull()
  expect(container.querySelector('.ws-thumb')).not.toBeNull()
})

test('новогодний сезон (newYear): врач — Дед Мороз: шапка с мехом, борода, шуба; глаза и инструменты те же', () => {
  const { container } = render(<WelcomeScene newYear />)
  expect(screen.getByRole('img', { name: 'Дед Мороз лечит зуб пациенту в кресле под лампой' })).toBeInTheDocument()
  expect(container.querySelector('.welcome-scene.ny')).not.toBeNull()
  expect(container.querySelector('.ws-dentist .ws-hat')).not.toBeNull()
  expect(container.querySelectorAll('.ws-dentist .ws-beard').length).toBeGreaterThan(0)
  expect(container.querySelectorAll('.ws-dentist .ws-fur').length).toBeGreaterThan(0)
  // Шапочки и маски врача нет; подмигивание, лупы и наконечник на месте — анимация та же
  expect(container.querySelector('.ws-cap')).toBeNull()
  expect(container.querySelector('.ws-mask')).toBeNull()
  expect(container.querySelector('.e-wink-r')).not.toBeNull()
  expect(container.querySelectorAll('.ws-loupe')).toHaveLength(2)
  expect(container.querySelector('.ws-tool .ws-handpiece')).not.toBeNull()
})

test('вне сезона — обычный врач в шапочке и маске, без Деда Мороза', () => {
  const { container } = render(<WelcomeScene />)
  expect(container.querySelector('.welcome-scene.ny')).toBeNull()
  expect(container.querySelector('.ws-cap')).not.toBeNull()
  expect(container.querySelector('.ws-mask')).not.toBeNull()
  expect(container.querySelector('.ws-hat')).toBeNull()
  expect(container.querySelector('.ws-beard')).toBeNull()
})
