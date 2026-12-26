import { readFileSync } from 'node:fs'

/**
 * Reads an environment variable X or, if X_FILE is set instead, the content of
 * the file it points to: in this way secrets can stay out of the environment.
 */
export function readEnv(name: string, env = process.env) {
  const value = env[name]
  const file = env[`${name}_FILE`]
  if (!file) return value || undefined
  if (value) throw new Error(`Set either ${name} or ${name}_FILE, not both`)
  let content: string
  try {
    content = readFileSync(file, 'utf8').trim()
  } catch (error) {
    throw new Error(`Cannot read ${name}_FILE: ${(error as Error).message}`)
  }
  if (!content) throw new Error(`${name}_FILE is empty: ${file}`)
  return content
}

export function requireEnv(name: string, env = process.env) {
  const value = readEnv(name, env)
  if (!value)
    throw new Error(`Missing environment variable ${name} (or ${name}_FILE)`)
  return value
}
