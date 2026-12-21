import { installNativeShare, safeName } from './share'

const plugins = vi.hoisted(() => ({
  available: true,
  share: vi.fn<(options: unknown) => Promise<unknown>>(() => Promise.resolve({})),
  writeFile: vi.fn((o: { path: string }) => Promise.resolve({ uri: `file:///cache/${o.path}` })),
  rmdir: vi.fn(() => Promise.resolve()),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isPluginAvailable: () => plugins.available } }))
vi.mock('@capacitor/share', () => ({ Share: { share: plugins.share } }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: plugins.writeFile, rmdir: plugins.rmdir },
}))

const original = { share: Object.getOwnPropertyDescriptor(navigator, 'share'), canShare: Object.getOwnPropertyDescriptor(navigator, 'canShare') }
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const pdf = () => new File(['%PDF-1.4 test'], 'Тест план.pdf', { type: 'application/pdf' })

afterEach(() => {
  for (const key of ['share', 'canShare'] as const) {
    if (original[key]) Object.defineProperty(navigator, key, original[key])
    else Reflect.deleteProperty(navigator, key)
  }
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  plugins.available = true
})

test('плагинов нет в сборке — страница остаётся как была', () => {
  plugins.available = false
  installNativeShare()
  expect(navigator.share).toBeUndefined()
  expect(plugins.rmdir).not.toHaveBeenCalled()
})

test('файл: пишем в кэш под безопасным именем и отдаём системному окну «Поделиться»', async () => {
  installNativeShare()
  expect(navigator.canShare({ files: [pdf()] })).toBe(true)
  await navigator.share({ files: [pdf()], title: 'План лечения' })
  const written = plugins.writeFile.mock.calls[0]![0] as { path: string; data: string; directory: string }
  expect(written.path).toMatch(/^shared\/\d+-0-file\.pdf$/)
  expect(written.path).not.toMatch(/[А-Яа-я ]/)
  expect(written.directory).toBe('CACHE')
  expect(atob(written.data)).toBe('%PDF-1.4 test')
  const shared = plugins.share.mock.calls[0]![0] as { files: string[]; title: string }
  expect(shared.files).toEqual([`file:///cache/${written.path}`])
  expect(shared.title).toBe('План лечения')
})

test('ссылка и текст без файлов тоже уходят; пустое — нельзя', async () => {
  installNativeShare()
  expect(navigator.canShare({})).toBe(false)
  expect(navigator.canShare({ files: Array.from({ length: 11 }, pdf) })).toBe(false)
  await navigator.share({ title: 'Tish', text: 'Запишитесь', url: 'https://tish.kg/dr' })
  expect(plugins.writeFile).not.toHaveBeenCalled()
  expect(plugins.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://tish.kg/dr', files: undefined }))
})

test('закрыли окно — AbortError, как в браузере', async () => {
  installNativeShare()
  plugins.share.mockRejectedValueOnce(new Error('Share canceled'))
  await expect(navigator.share({ files: [pdf()] })).rejects.toMatchObject({ name: 'AbortError' })
})

test('«Скачать» по blob: уходит в окно «Поделиться» с именем файла', async () => {
  installNativeShare()
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ blob: () => Promise.resolve(new Blob(['%PDF'], { type: 'application/pdf' })) })))
  const a = document.createElement('a')
  a.href = 'blob:https://tish.kg/abc'
  a.download = 'tish-talon-7.pdf'
  document.body.append(a)
  a.click()
  await flush()
  await flush()
  a.remove()
  const shared = plugins.share.mock.calls[0]![0] as { files: string[]; title: string }
  expect(shared.title).toBe('tish-talon-7.pdf')
  expect(shared.files[0]).toMatch(/tish-talon-7\.pdf$/)
})

test('обычная ссылка с download (не blob:) и чужие клики не трогаем', async () => {
  installNativeShare()
  const a = document.createElement('a')
  a.href = 'https://tish.kg/file.pdf'
  a.download = 'file.pdf'
  a.addEventListener('click', (e) => e.preventDefault())
  document.body.append(a)
  a.click()
  await flush()
  a.remove()
  expect(plugins.share).not.toHaveBeenCalled()
})

test('имя файла: кириллица и пробелы заменяются, расширение остаётся', () => {
  expect(safeName('Талон Иванов.pdf', 2)).toMatch(/^\d+-2-file\.pdf$/)
  expect(safeName('plan lecheniya.pdf', 1)).toMatch(/^\d+-1-plan_lecheniya\.pdf$/)
  expect(safeName('../../etc/passwd', 0)).not.toMatch(/\.\.|\//)
  expect(safeName('', 0)).toMatch(/-file$/)
})
