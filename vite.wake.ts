import type { Plugin } from 'vite'

/**
 * Распознаватель имени «Альтрон» (vosk-browser) → отдельный файл dist/wake-worker.js. Библиотека держит код воркера внутри
 * себя и собирает его через eval, а CSP сайта eval запрещает. Воркер из своего файла получает CSP своего ответа: nginx
 * разрешает eval только этому файлу (dental: deploy/nginx/default.conf.template), всему сайту — по-прежнему нет.
 */
export function wakeWorker(): Plugin {
  return {
    name: 'tish-wake-worker',
    apply: 'build',
    transform(code, id) {
      if (!/vosk-browser[\\/]dist[\\/]vosk\.js/.test(id)) return
      const packed = /createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'/.exec(code)?.[1]
      const spawn = 'return new Worker(url, options);'
      if (!packed || !code.includes(spawn)) this.error('vosk-browser изменился: не нашли код воркера (vite.config.ts, wakeWorker)')
      const source = Buffer.from(packed, 'base64').toString('utf8')
      this.emitFile({ type: 'asset', fileName: 'wake-worker.js', source: source.slice(source.indexOf('\n', 10) + 1) })
      return { code: code.replace(packed, '').replace(spawn, "return new Worker('/wake-worker.js', options);"), map: null }
    },
  }
}
