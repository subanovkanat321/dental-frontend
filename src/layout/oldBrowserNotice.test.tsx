import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { chromeMajor } from '../lib/browser'
import { OldBrowserNotice } from './OldBrowserNotice'

const CHROME = (v: number) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.4430.212 Safari/537.36`
afterEach(() => sessionStorage.clear())

test('версия Chromium из строки браузера; Firefox и Safari — null', () => {
  expect(chromeMajor(CHROME(90))).toBe(90)
  expect(chromeMajor('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/120.0 Mobile Safari/604.1')).toBe(120)
  expect(chromeMajor('Mozilla/5.0 (Windows NT 10.0; rv:121.0) Gecko/20100101 Firefox/121.0')).toBeNull()
})

test('Chrome 90 — плашка «Браузер устарел» с тем, где обновить; ✕ скрывает до закрытия вкладки', async () => {
  const { unmount } = render(<OldBrowserNotice ua={CHROME(90)} />)
  expect(screen.getByRole('region', { name: 'Браузер устарел' })).toHaveTextContent('Chrome 90')
  expect(screen.getByText(/О браузере Google Chrome/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Скрыть подсказку' }))
  expect(screen.queryByRole('region', { name: 'Браузер устарел' })).not.toBeInTheDocument()
  unmount()
  render(<OldBrowserNotice ua={CHROME(90)} />)
  expect(screen.queryByRole('region', { name: 'Браузер устарел' })).not.toBeInTheDocument()
})

test('Edge 95 — путь обновления Edge; Chrome 109 и новее — без плашки', () => {
  const { unmount } = render(<OldBrowserNotice ua={`${CHROME(95)} Edg/95.0.1020.40`} />)
  expect(screen.getByText(/Edge 95/)).toBeInTheDocument()
  expect(screen.getByText(/О программе Microsoft Edge/)).toBeInTheDocument()
  unmount()
  render(<OldBrowserNotice ua={CHROME(109)} />)
  expect(screen.queryByRole('region', { name: 'Браузер устарел' })).not.toBeInTheDocument()
})
