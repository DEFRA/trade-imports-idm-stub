import crypto from 'node:crypto'

export function generateCodeVerifier () {
  return crypto.randomBytes(32).toString('base64url')
}

export function generateCodeChallenge (verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url')
}

export function decodeJwt (token) {
  const [, payload] = token.split('.')
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'))
}

export function updateCookies (jar, response) {
  for (const cookie of response.headers.getSetCookie()) {
    const [name, value] = cookie.split(';')[0].split('=')
    jar.set(name, value)
  }
}

export function cookieHeader (jar) {
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
}
