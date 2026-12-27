/// <reference types="node" />
import { readFileSync } from 'node:fs'

import { render, screen } from '@testing-library/react'

import { Capsule, CapsuleDrop, GoalPlate } from './Capsule'

/** «Капсула» (DESIGN.md → «Капсула») — одна полоса прогресса на весь Tish: 2026-12-27, по снимку владельца. */

const fillOf = (bar: HTMLElement) => bar.querySelector<HTMLElement>('.capsule-fill')

test('капсула: процент — заливкой и для читалки; пустая, полная и больше 100%', () => {
  const { rerender } = render(<Capsule percent={42.4} label="Приёмы: 10 из 24">Осталось 14</Capsule>)
  const bar = screen.getByRole('progressbar', { name: 'Приёмы: 10 из 24' })
  expect(bar).toHaveAttribute('aria-valuenow', '42')
  expect(bar).toHaveAttribute('aria-valuemax', '100')
  expect(fillOf(bar)!.style.getPropertyValue('--p')).toBe('42.4%')
  // Вывод словами — рядом с дорожкой, а не внутри progressbar: читалка его прочитает (содержимое progressbar она пропускает)
  expect(bar).not.toHaveTextContent('Осталось 14')
  expect(screen.getByText('Осталось 14')).toBeVisible()

  rerender(<Capsule percent={0} label="Приёмы">Осталось 24</Capsule>)
  expect(fillOf(screen.getByRole('progressbar'))).toBeNull()
  rerender(<Capsule percent={137} label="Приёмы" tone="done">Цель выполнена</Capsule>)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  expect(fillOf(screen.getByRole('progressbar'))).toHaveAttribute('data-full', 'true')
  rerender(<Capsule percent={Number.NaN} label="Приёмы" />)
  expect(fillOf(screen.getByRole('progressbar'))).toBeNull()
})

test('шкала не в процентах — «посчитано 12 из 40»; засечки «где надо быть» — с подсказкой', () => {
  const { container } = render(<Capsule size="sm" percent={30} now={12} max={40} label="Посчитано 12 из 40" mark={{ at: 48, title: 'Где надо быть сегодня: 19 из 40' }} />)
  const bar = screen.getByRole('progressbar', { name: 'Посчитано 12 из 40' })
  expect(bar).toHaveAttribute('aria-valuenow', '12')
  expect(bar).toHaveAttribute('aria-valuemax', '40')
  expect(container.querySelector('.capsule')).toHaveAttribute('title', 'Где надо быть сегодня: 19 из 40')
  expect(container.querySelector<HTMLElement>('.capsule-mark')!.style.getPropertyValue('--at')).toBe('48%')
  // Тонкая — без пустого текста внутри
  expect(container.querySelector('.capsule-text')).toBeNull()
})

test('«капля» — процент кружком; итог — число, единица, подпись и строки «что — сколько»', () => {
  render(<CapsuleDrop percent={72} label="Цель месяца" />)
  expect(screen.getByRole('img', { name: 'Цель месяца: 72%' })).toHaveTextContent('72%')
  render(
    <GoalPlate over="Цель месяца" value="1 860 000" unit=" сом" caption="из 2 500 000 сом" rowsLabel="До цели"
      rows={[{ label: 'Прогноз', value: '82%', mark: true }, { label: 'В день нужно', value: '≈ 4 267 сом' }]} foot={<button type="button">Изменить цель</button>}>
      <Capsule size="lg" percent={74} label="Путь к цели">До цели 640 000 сом</Capsule>
    </GoalPlate>)
  // Длинная сумма — шрифтом поменьше: на телефоне 360 px семь цифр крупным шрифтом не влезли бы
  expect(screen.getByText('1 860 000')).toHaveAttribute('data-long', 'true')
  expect(screen.getByLabelText('До цели')).toHaveTextContent('Прогноз82%В день нужно≈ 4 267 сом')
  expect(document.querySelectorAll('.capsule-mark-sample')).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Изменить цель' })).toBeInTheDocument()
})

// CSS читаем файлом: в тестах Vite отдаёт .css пустыми
const css = readFileSync('src/layout/capsule.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const tokens = (selector: string): Record<string, string> => {
  const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel!.trim() === selector).map(([, , b]) => b).join(' ')
  expect(body, `нет правила ${selector}`).not.toBe('')
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const light = tokens(':root')
const dark = tokens(':root[data-theme=dark]')
const blue = tokens(':root[data-accent=blue]')
const blueDark = tokens(':root[data-accent=blue][data-theme=dark]')

test.each([
  ['светлая', light], ['тёмная', { ...light, ...dark }], ['светлая, синий цвет программы', { ...light, ...blue }], ['тёмная, синий', { ...light, ...dark, ...blueDark }],
])('фраза в капсуле читается и на дорожке, и на заливке: %s тема — не ниже 4,5:1', (_, t) => {
  for (const tone of ['accent', 'behind', 'done']) {
    for (const part of ['', '-deep', '-low', '-track', '-track2']) {
      expect(contrast(t[`--cap-${tone}-ink`]!, t[`--cap-${tone}${part}`]!), `${tone}${part}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

test('подписи на плашке итога читаются: --hint и --text на обоих концах градиента', () => {
  const root = readFileSync('src/tokens.css', 'utf8')
  const ink = (theme: number, name: string) => [...root.matchAll(new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`, 'g'))][theme]![1]!
  for (const [theme, t] of [[0, light], [1, { ...light, ...dark }], [0, { ...light, ...blue }], [1, { ...light, ...dark, ...blueDark }]] as const) {
    for (const tone of ['accent', 'behind', 'done']) {
      for (const stop of t[`--plate-${tone}`]!.match(/#[0-9A-Fa-f]{6}/g)!) {
        expect(contrast(ink(theme, 'hint'), stop), `--hint на ${tone} ${stop}`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(ink(theme, 'text'), stop), `--text на ${tone} ${stop}`).toBeGreaterThanOrEqual(7)
      }
    }
  }
})

test('тёмные цвета записаны дважды (по выбору и по настройке телефона) — и одинаковы', () => {
  expect(tokens(':root:not([data-theme])')).toEqual(dark)
  expect(tokens(':root[data-accent=blue]:not([data-theme])')).toEqual(blueDark)
})
