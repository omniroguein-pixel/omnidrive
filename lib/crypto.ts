import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function tokenKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY
  if (!raw || !/^[0-9a-f]{64}$/i.test(raw)) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be 64 hex characters (32 bytes)')
  }
  return Buffer.from(raw, 'hex')
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url')
}

export function decryptToken(payload: string): string {
  const buffer = Buffer.from(payload, 'base64url')
  const iv = buffer.subarray(0, 12)
  const tag = buffer.subarray(12, 28)
  const ciphertext = buffer.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

export const SESSION_COOKIE = 'vd_session'
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

function sessionSecret(): string {
  const secret = process.env.APP_SECRET
  if (!secret) throw new Error('Missing environment variable: APP_SECRET')
  return secret
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('base64url')
}

export function createSessionValue(): string {
  const expires = Date.now() + SESSION_MAX_AGE_SECONDS * 1000
  return `${expires}.${sign(String(expires))}`
}

export function isValidSession(value: string | undefined): boolean {
  if (!value) return false
  const [expiresRaw, signature] = value.split('.')
  const expires = Number(expiresRaw)
  if (!Number.isFinite(expires) || expires < Date.now() || !signature) return false
  const expected = Buffer.from(sign(expiresRaw))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export function passcodeMatches(candidate: string): boolean {
  const expected = Buffer.from(process.env.APP_PASSCODE ?? '')
  const actual = Buffer.from(candidate)
  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual)
}
