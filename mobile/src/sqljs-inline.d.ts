/**
 * sql.js 的 inline 版（wasm 以 base64 内联）没有官方类型，这里补一个最小声明。
 */
declare module 'sql.js/dist/sql-wasm-inline.js' {
  const initSqlJs: (config?: Record<string, unknown>) => Promise<{
    Database: new (data?: Uint8Array) => import('sql.js').Database;
  }>;
  export default initSqlJs;
}
