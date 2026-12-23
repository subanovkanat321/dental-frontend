import { appWasOpened, openApp, rememberAppOpened } from './appOpened'

beforeEach(() => sessionStorage.clear())

test('отметка — на вкладку: до открытия нет, после — есть', () => {
  expect(appWasOpened()).toBe(false)
  rememberAppOpened()
  expect(appWasOpened()).toBe(true)
})

test('openApp (демо, регистрация клиники): сначала отметка, потом переход на «/» — иначе покажется сайт', () => {
  const opened: [string, boolean][] = []
  openApp((url) => opened.push([url, appWasOpened()]))
  expect(opened).toEqual([['/', true]])
})
