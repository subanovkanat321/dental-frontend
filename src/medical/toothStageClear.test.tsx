import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ToothStage } from './ToothStage'

/**
 * «Целый зуб / Насквозь» при рассказе «Как лечили» (2026-12-30, владелец: «в прозрачном зубе, а не половину показывать»): лечили нерв и
 * каналы — зуб прозрачный весь рассказ, иначе целый; переключатель показывает то, что на экране, и пока идёт рассказ — не
 * нажимается. 3D подменён: нужны только подсказки шагов.
 */
let emit: { step: (i: number) => void; end: () => void } | null = null
vi.mock('../atlas/webgl', () => ({ hasWebGL: () => true }))
vi.mock('../tooth3d/ToothViewer', () => ({
  default: ({ onStoryStep, onStoryEnd }: { onStoryStep: (i: number) => void; onStoryEnd: () => void }) => {
    emit = { step: onStoryStep, end: onStoryEnd }
    return <div data-testid="viewer" />
  },
}))

const steps = [
  { step: 'caries' as const, text: 'Был кариес' },
  { step: 'pulpitis' as const, text: 'Воспалился нерв' },
  { step: 'fill' as const, text: 'Поставили пломбу' },
]

test('лечили каналы — весь рассказ в прозрачном зубе; переключатель это показывает', async () => {
  render(<ToothStage number={27} look={{ state: 'FILLING', surfaces: ['O'] }} invite="Посмотрите" story={steps} />)
  const whole = await screen.findByRole('button', { name: 'Целый зуб' })
  const inside = screen.getByRole('button', { name: 'Насквозь' })
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: '▶ Как лечили' }))
  for (const i of [0, 1, 2]) {
    act(() => emit!.step(i))
    expect(inside).toHaveAttribute('aria-pressed', 'true')
    expect(inside).toBeDisabled()
  }
  // Рассказ кончился — зуб снова целый, переключатель в руках у человека
  act(() => emit!.end())
  expect(whole).toHaveAttribute('aria-pressed', 'true')
  expect(inside).toBeEnabled()
  await userEvent.click(inside)
  expect(inside).toHaveAttribute('aria-pressed', 'true')
})

test('только пломба — зуб остаётся целым', async () => {
  render(<ToothStage number={27} look={{ state: 'FILLING', surfaces: ['O'] }} invite="Посмотрите" story={[steps[0]!, steps[2]!]} />)
  await userEvent.click(await screen.findByRole('button', { name: '▶ Как лечили' }))
  act(() => emit!.step(0))
  expect(screen.getByRole('button', { name: 'Целый зуб' })).toHaveAttribute('aria-pressed', 'true')
})
