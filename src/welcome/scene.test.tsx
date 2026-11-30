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
