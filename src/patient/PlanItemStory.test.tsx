import { render, screen } from '@testing-library/react'

import { PlanItemStory } from './PlanItemStory'

test('процедура плана с рассказом в 3D — кнопка; без рассказа — ничего', () => {
  const { container, rerender } = render(<PlanItemStory title="Виниры на передние зубы" lang="ru" />)
  expect(screen.getByRole('button', { name: /Как это делают — в 3D/ })).toBeInTheDocument()
  rerender(<PlanItemStory title="Лечение каналов" lang="ru" />)
  expect(screen.getByRole('button', { name: /Как это делают — в 3D/ })).toBeInTheDocument()
  rerender(<PlanItemStory title="Ночная капа" lang="ru" />)
  expect(container).toBeEmptyDOMElement()
  rerender(<PlanItemStory title="Виниры" lang="ky" />)
  expect(screen.getByRole('button', { name: /Бул кантип жасалат — 3D-де/ })).toBeInTheDocument()
})
