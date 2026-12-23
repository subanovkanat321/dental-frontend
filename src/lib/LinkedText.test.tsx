import { render, screen } from '@testing-library/react'

import { LinkedText } from './LinkedText'
import { linkParts } from './linkParts'

test('адрес в тексте — отдельным куском; точка, запятая и скобка после него — не часть адреса', () => {
  expect(linkParts('Страница: https://tish.test/c/ab12cd\nЗапись: https://t.me/tish_test_bot?start=c_ab12cd.')).toEqual([
    { text: 'Страница: ' },
    { text: 'https://tish.test/c/ab12cd', url: 'https://tish.test/c/ab12cd' },
    { text: '\nЗапись: ' },
    { text: 'https://t.me/tish_test_bot?start=c_ab12cd', url: 'https://t.me/tish_test_bot?start=c_ab12cd' },
    { text: '.' },
  ])
  expect(linkParts('(см. https://tish.test/guide), далее')).toEqual([
    { text: '(см. ' }, { text: 'https://tish.test/guide', url: 'https://tish.test/guide' }, { text: '), далее' },
  ])
})

test('без адресов текст не меняется; javascript: и «tish.kg/c/<код>» ссылками не становятся', () => {
  expect(linkParts('«Клиника» → «О клинике»')).toEqual([{ text: '«Клиника» → «О клинике»' }])
  expect(linkParts('javascript:alert(1) и tish.kg/c/<код>')).toEqual([{ text: 'javascript:alert(1) и tish.kg/c/<код>' }])
  expect(linkParts('')).toEqual([])
})

test('ссылка открывается в новой вкладке и не выдаёт, откуда пришли', () => {
  render(<p><LinkedText text="Страница вашей клиники: https://tish.test/c/ab12cd — дайте её пациентам" /></p>)
  const link = screen.getByRole('link', { name: 'https://tish.test/c/ab12cd' })
  expect(link).toHaveAttribute('href', 'https://tish.test/c/ab12cd')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  expect(screen.getByText(/Страница вашей клиники:/)).toHaveTextContent('Страница вашей клиники: https://tish.test/c/ab12cd — дайте её пациентам')
})
