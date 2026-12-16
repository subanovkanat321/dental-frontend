import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test } from 'vitest'

import { UI_KEY } from '../lib/uiVersion'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

afterEach(() => {
  window.location.hash = ''
  localStorage.clear()
  document.documentElement.classList.remove('ui-v3')
})

test('«Я → Оформление → Новый дизайн»: включает пробу сразу и запоминает на устройстве, выключает обратно', async () => {
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(me)))
  window.location.hash = '/me/appearance'
  renderApp()
  const section = await screen.findByRole('region', { name: 'Новый дизайн' })
  const box = within(section).getByRole('checkbox', { name: 'Попробовать новый дизайн Tish' })
  expect(box).not.toBeChecked()
  await userEvent.click(box)
  expect(document.documentElement.classList.contains('ui-v3')).toBe(true)
  expect(localStorage.getItem(UI_KEY)).toBe('v3')
  await userEvent.click(box)
  expect(document.documentElement.classList.contains('ui-v3')).toBe(false)
  expect(localStorage.getItem(UI_KEY)).toBeNull()
})
