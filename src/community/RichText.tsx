import { useState } from 'react'

import { splitMessage } from './text'

/** Адрес покороче для глаз: без «https://» и хвостового «/». Сама ссылка — целиком. */
function shown(link: string): string {
  return link.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

/**
 * Текст сообщения «Сообщества»: ссылки нажимаются (в новой вкладке, без передачи адреса страницы), ролики Tish
 * играют прямо под текстом. Разметки нет — всё остальное показывается как написано.
 */
export function MessageBody({ text, className = 'community-text' }: { text: string; className?: string }) {
  const { pieces, videos } = splitMessage(text)
  return (
    <>
      {pieces.length > 0 && (
        <p className={className}>
          {pieces.map((p, i) => ('text' in p
            ? p.text
            : <a key={i} href={p.link} target="_blank" rel="noopener noreferrer nofollow">{shown(p.link)}</a>))}
        </p>
      )}
      {videos.map((src) => <VideoPlayer key={src} src={src} />)}
    </>
  )
}

/**
 * Плеер ролика: до нажатия грузит только начало файла (первый кадр вместо чёрного прямоугольника — «#t=0.1»), на
 * телефоне играет в странице, а не на весь экран. Файла на сервере нет — строка вместо сломанного плеера.
 */
export function VideoPlayer({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <p className="hint community-video-off">Видео пока недоступно — попробуйте позже.</p>
  return (
    <video className="community-video" controls playsInline preload="metadata" src={`${src}#t=0.1`}
      onError={() => setFailed(true)} aria-label="Видео" />
  )
}
