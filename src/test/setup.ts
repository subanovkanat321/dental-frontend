import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'

import { resetSubs } from '../lib/sub'
import { resetPlatformModes } from '../platform/modes'
import { resetTeethViewForTest } from '../medical/teethView'
import { closeHelpChat } from '../lib/helpChat'
import { DEFAULT_NOW, fixNow } from './now'
import { server } from './server'

// findBy/waitFor ждут до 5 с, а не 1 с по умолчанию: под нагрузкой (CI, параллельные прогоны)
// отрисовка после ответа MSW занимает дольше секунды, и тесты падали без причины. Успешный тест
// не ждёт дольше нужного — ожидание кончается, как только элемент появился
configure({ asyncUtilTimeout: 5000 })

// «Сейчас» в тестах — всегда полдень одного и того же буднего дня (test/now.ts): тесты с датами и временем
// («12–20 ноября», линия «сейчас», «прошедшие приёмы», todayIn() на уровне модуля) не зависят от реального
// времени суток и даты. Тест, которому нужно своё время, зовёт fixNow сам
// До импорта файла теста: todayIn() на уровне модуля берёт тот же день
fixNow(DEFAULT_NOW)
beforeEach(() => { fixNow(DEFAULT_NOW); resetTeethViewForTest('rows') })

// Запрос без обработчика MSW — ошибка теста: в сеть тесты не ходят
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  cleanup()
  // Подраздел (#/cash/salary) запоминается в модуле — следующий тест начинает с подраздела по умолчанию
  resetSubs()
  resetPlatformModes()
  // Чат помощника открыт в модуле (lib/helpChat.ts) — следующий тест начинает с закрытым
  closeHelpChat()
  // Вид зубов «Ряды / Дуга» запоминается в модуле и localStorage. Настоящее умолчание — «Дуга» (2026-12-03); тесты формулы
  // написаны под «Ряды» — начинают с них, тесты дуги включают её сами (toothArch.test.tsx)
  resetTeethViewForTest('rows')
  // Открытые главы «О клинике» (clinic/aboutChapters) — в sessionStorage: следующий тест начинает с одного «Основного»
  // …там же метка «откуда пришли» на сайте клиники (site/web.channelSlug)
  try {
    sessionStorage.removeItem('crm.aboutChapters')
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('tish.from.')) sessionStorage.removeItem(key)
  } catch { /* нет хранилища */ }
  // Приложение пациента держит экран в адресе (#/visits, patient/app/useScreens) — следующий тест начинает с первого экрана
  if ((window.history.state as { pa?: number } | null)?.pa != null) window.history.replaceState(null, '', window.location.pathname + window.location.search)
})
afterAll(() => server.close())

// Подтверждения (lib/confirm → layout/ConfirmHost): тест подменил window.confirm — отвечаем через
// подмену, как раньше системным окном (проверки текста вопроса работают). Не подменил — окно ждёт
// нажатия в тесте (confirm.test.tsx).
import { pending as pendingConfirm, subscribe as onConfirm } from '../lib/confirm'
import { act } from '@testing-library/react'
onConfirm(() => {
  const p = pendingConfirm()
  if (p && vi.isMockFunction(window.confirm)) {
    const answer = window.confirm(p.text)
    queueMicrotask(() => act(() => p.resolve(answer)))
  }
})

// Флаг «Tish обновляется» (api/updating.ts) — в модуле: следующий тест начинает с «сервер на месте»
import { setUpdating } from '../api/updating'
import { resetUpdatingRecovery } from '../layout/useUpdatingRecovery'
// Раскрыт ли список заявок под плашкой (schedule/requestsOpen.ts) — в модуле: следующий тест — со свёрнутым
import { resetRequestsOpenForTest } from '../schedule/requestsOpen'
afterEach(() => { setUpdating(false); resetUpdatingRecovery(); resetRequestsOpenForTest(); document.title = '' })

// Оформление по умолчанию — v2 + v3 (lib/uiVersion.ts, v3 с 2026-12-16): в приложении классы ставит applyUi() в
// main.tsx, в тестах — здесь, чтобы разметка (isUiV2(): пункты «Настроек», нижнее меню, пустой список) была как у людей.
// Тест старого вида снимает класс сам
beforeEach(() => { document.documentElement.classList.add('ui-v2', 'ui-v3') })

// Вид расписания на компьютере по умолчанию — «Список» (с 2026-11-25, schedule/viewMode.ts). Тесты сетки написаны под
// «День» — им умолчание «День» (многие тесты чистят localStorage, поэтому не ключом, а в модуле). Настоящее умолчание
// проверяют тесты, которые зовут resetDefaultMode() (schedule/listview.test.tsx)
import { setDefaultMode } from '../schedule/viewMode'
beforeEach(() => { setDefaultMode('day') })
// Вошедшему на «/» сначала показывается сайт (App.siteGateSkipped); почти все тесты проверяют само приложение — «Открыть Tish» уже нажато
beforeEach(() => { try { sessionStorage.setItem('tish.appOpened', '1') } catch { /* нет хранилища */ } })
