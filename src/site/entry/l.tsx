import { startEdgeSwipe } from '../../lib/edgeSwipe'
import { startVisualViewport } from '../../lib/visualViewport'
import { listenInstallPrompt } from '../../pwa/pwa'
import { mount } from '../mount'
import { LabOrderPage } from '../lab/LabOrderPage'
import { openInTelegram } from '../lab/labTelegram'

listenInstallPrompt('tish.lab.installed')
// Кабинет ставят на экран «Домой», как и CRM: «назад» свайпом от левого края, а окошки снизу — над клавиатурой
startEdgeSwipe()
startVisualViewport()

// Фон — внутри: у кабинета лаборатории и страниц по ссылке он свой. Новогодний узор — тоже: под карточками кабинета он обрезался
void openInTelegram().finally(() => mount(<LabOrderPage />, { background: false, festive: false }))
