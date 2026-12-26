const log =
  (level: 'info' | 'warn' | 'error') =>
  (...args: unknown[]) =>
    console[level](new Date().toISOString(), level.toUpperCase(), ...args)

export const logger = {
  info: log('info'),
  warn: log('warn'),
  error: log('error')
}
