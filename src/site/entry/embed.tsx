import { EmbedBooking } from '../EmbedBooking'
import { mount } from '../mount'

// /c/<код>/embed — запись для фрейма на сайте клиники (виджет tish.kg/widget.js); nginx отдаёт site/embed.html
mount(<EmbedBooking />, { background: false, festive: false })
