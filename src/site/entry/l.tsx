import { listenInstallPrompt } from '../../pwa/pwa'
import { mount } from '../mount'
import { LabOrderPage } from '../lab/LabOrderPage'

listenInstallPrompt('tish.lab.installed')

// Фон — внутри: у страниц по ссылке общий фон сайта, у кабинета лаборатории свой
mount(<LabOrderPage />, { background: false })
