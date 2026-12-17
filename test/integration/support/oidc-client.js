import crypto from 'node:crypto'

export const integrationClient = {
  clientId: process.env.CLIENT_ID || 'integration-test-client',
  clientSecret: process.env.CLIENT_SECRET || 'integration-test-secret',
  redirectUri: 'http://localhost:3001/cb',
  postLogoutRedirectUri: 'http://localhost:3001/logout'
}
export const adminApiKey = process.env.ADMIN_API_KEY || 'integration-test-admin-key'
export const policy = 'b2c_1a_signupsignin'
export const serviceId = 'b6f7b9be-4b3e-4b1a-9c3a-111111111111'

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
