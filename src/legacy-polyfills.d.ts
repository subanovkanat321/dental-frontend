// Полифилы для старых браузеров (src/lib/legacy.ts): у пакетов нет своих типов
declare module 'css-has-pseudo/browser' {
  export default function cssHasPseudo(document: Document, options?: { hover?: boolean; debug?: boolean }): void
}
declare module 'container-query-polyfill'
