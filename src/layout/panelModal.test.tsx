/// <reference types="node" />
import { readFileSync } from 'node:fs'

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

// CSS читаем файлом при загрузке модуля: в тестах Vite отдаёт .css пустыми
// путь — переменной: `new URL('…css', import.meta.url)` строкой Vite превращает в адрес ресурса, а не файл
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('../crm.css').replace(/\s+/g, ' ')

/** Карточки справа — модалкой на компьютере (владелец 2026-12-02): общий PanelModal на все карточки. */
const glove: Schemas['SupplyView'] = { id: 1, name: 'Перчатки', unit: 'уп', quantity: 12, minQuantity: 3, low: false }

beforeEach(() => {
  window.location.hash = '/stock'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/supplies', () => HttpResponse.json([glove])),
    http.get('*/api/supplies/:id/history', () => HttpResponse.json([])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

const backdrop = () => document.querySelector<HTMLElement>('.panel-modal-backdrop')

async function openSupply() {
  renderApp()
  const row = await screen.findByRole('button', { name: 'Перчатки' })
  row.focus()
  await userEvent.click(row)
  const panel = screen.getByRole('complementary', { name: 'Материал' })
  await waitFor(() => expect(backdrop()).not.toBeNull())
  return { row, panel }
}

test('карточка материала — окном: фон, фокус внутрь, прокрутка страницы закрыта; клик по фону закрывает, фокус — на строку', async () => {
  const { row, panel } = await openSupply()
  expect(panel.contains(document.activeElement)).toBe(true)
  expect(document.documentElement).toHaveClass('panel-modal-open')

  await userEvent.click(backdrop()!)
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Материал' })).not.toBeInTheDocument())
  expect(backdrop()).toBeNull()
  expect(document.documentElement).not.toHaveClass('panel-modal-open')
  expect(document.activeElement).toBe(row)
})

test('Esc закрывает окно; Tab не уходит из окна', async () => {
  const { panel } = await openSupply()
  // Tab по кругу: с последней кнопки — снова внутрь окна
  for (let i = 0; i < 40; i++) {
    await userEvent.tab()
    expect(panel.contains(document.activeElement)).toBe(true)
  }
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Материал' })).not.toBeInTheDocument())
  expect(backdrop()).toBeNull()
})

test('CSS: на компьютере карточка — посередине окна 560px, телефон — как было; «пристыкованная» карточка приёма — колонкой', () => {
  expect(css).toContain('.workspace .panel:not(.panel-side, .panel-full) { position: fixed; z-index: 60; top: max(24px, 6vh); left: 0; right: 0; margin: 0 auto; width: min(560px, calc(100vw - 48px));')
  expect(css).toContain('.schedule.with-panel:has(> .panel-side) { grid-template-columns: 1fr 360px; }')
})
