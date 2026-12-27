import { listenInstallPrompt } from '../../pwa/pwa'
import { mount } from '../mount'
import { LabOrderPage } from '../lab/LabOrderPage'

listenInstallPrompt('tish.lab.installed')

// Фон — внутри: у кабинета лаборатории и страниц по ссылке он свой. Новогодний узор — тоже: под карточками кабинета он обрезался
mount(<LabOrderPage />, { background: false, festive: false })
