import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const minLength = 12
const maxLength = 1000
// As recommended by OWASP. To change them, also change the name of the format
const options = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 2 ** 20 }

export const isPasswordHash = (text: string) =>
  /^scrypt:[\w-]{22}:[\w-]{43}$/.test(text)

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    // The same characters can be typed in different ways
    scrypt(password.normalize('NFKC'), salt, 32, options, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )

/** "scrypt:<salt>:<hash>", to be written in the lists of users */
export async function hashPassword(password: string) {
  if (password.length < minLength || password.length > maxLength)
    throw new Error(
      `The password must have at least ${minLength} characters, and at most ${maxLength}`
    )
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`
}

export async function checkPassword(password: string, hash: string) {
  if (password.length > maxLength || !isPasswordHash(hash)) return false
  const [, salt, key] = hash.split(':')
  return timingSafeEqual(
    await derive(password, Buffer.from(salt!, 'base64url')),
    Buffer.from(key!, 'base64url')
  )
}

/** To take the same time when there is nothing to compare with */
export const unknownHash = `scrypt:${'A'.repeat(22)}:${'A'.repeat(43)}`
