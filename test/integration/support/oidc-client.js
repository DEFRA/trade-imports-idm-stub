import assert from 'node:assert/strict'
import crypto from 'node:crypto'

import { alice } from '../../test-helpers/accounts.js'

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

export function providerAt (baseUrl) {
  const { origin } = new URL(baseUrl)
  return {
    urlFor: (url) => new URL(url, baseUrl),
    isProviderUrl: (url) => url.origin === origin
  }
}

export function providerAlternatingBetween (baseUrls) {
  const origins = new Set(baseUrls.map((baseUrl) => new URL(baseUrl).origin))
  let requestCount = 0
  return {
    urlFor: (url) => {
      const target = new URL(baseUrls[requestCount++ % baseUrls.length])
      const moved = new URL(url, target)
      moved.protocol = target.protocol
      moved.host = target.host
      return moved
    },
    isProviderUrl: (url) => origins.has(url.origin)
  }
}

export async function fetchMetadata (provider) {
  const response = await fetch(provider.urlFor(`/${policy}/.well-known/openid-configuration`))
  assert.equal(response.status, 200)
  return response.json()
}

export function buildAuthUrl (authorizationEndpoint, {
  state = `state-${crypto.randomUUID()}`,
  nonce = `nonce-${crypto.randomUUID()}`,
  codeChallenge = generateCodeChallenge(generateCodeVerifier()),
  clientId = integrationClient.clientId,
  redirectUri = integrationClient.redirectUri,
  serviceId: requestedServiceId = serviceId,
  relationshipId
} = {}) {
  const authUrl = new URL(authorizationEndpoint)
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', 'openid offline_access')
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  if (requestedServiceId !== null) {
    authUrl.searchParams.set('serviceId', requestedServiceId)
  }
  if (relationshipId) {
    authUrl.searchParams.set('relationshipId', relationshipId)
  }
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('nonce', nonce)
  return authUrl
}

export async function openSignInPage (provider, authUrl, jar) {
  let response = await fetch(provider.urlFor(authUrl), { redirect: 'manual', headers: { cookie: cookieHeader(jar) } })
  assert.equal(response.status, 303)
  updateCookies(jar, response)
  const interactionPath = redirectLocation(response).pathname

  response = await fetch(provider.urlFor(interactionPath), { redirect: 'manual', headers: { cookie: cookieHeader(jar) } })
  assert.equal(response.status, 200)
  updateCookies(jar, response)
  assert.match(await response.text(), /name="username"/)

  return interactionPath
}

export function redirectLocation (response) {
  return new URL(response.headers.get('location'), response.url)
}

export async function followProviderRedirects (provider, response, jar) {
  let location = redirectLocation(response)
  while (provider.isProviderUrl(location)) {
    const redirect = await fetch(provider.urlFor(location), { redirect: 'manual', headers: { cookie: cookieHeader(jar) } })
    assert.equal(redirect.status, 303)
    updateCookies(jar, redirect)
    location = redirectLocation(redirect)
  }
  return location
}

export async function performLogin (provider, metadata, { jar = new Map(), username = alice.email, serviceId: requestedServiceId, relationshipId } = {}) {
  const codeVerifier = generateCodeVerifier()
  const state = `state-${crypto.randomUUID()}`
  const authUrl = buildAuthUrl(metadata.authorization_endpoint, {
    state,
    codeChallenge: generateCodeChallenge(codeVerifier),
    serviceId: requestedServiceId,
    relationshipId
  })

  const interactionPath = await openSignInPage(provider, authUrl, jar)

  const response = await fetch(provider.urlFor(`${interactionPath}/login`), {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie: cookieHeader(jar), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username }).toString()
  })
  assert.equal(response.status, 303)
  updateCookies(jar, response)

  const callbackUrl = await followProviderRedirects(provider, response, jar)
  assert.equal(callbackUrl.origin + callbackUrl.pathname, integrationClient.redirectUri)
  assert.equal(callbackUrl.searchParams.get('state'), state)
  const code = callbackUrl.searchParams.get('code')
  assert.ok(code)

  return { jar, code, codeVerifier }
}

async function postToTokenEndpoint (provider, tokenEndpoint, fields) {
  const response = await fetch(provider.urlFor(tokenEndpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: integrationClient.clientId,
      client_secret: integrationClient.clientSecret,
      ...fields
    }).toString()
  })
  assert.equal(response.status, 200)
  return response.json()
}

export function exchangeCodeForTokens (provider, tokenEndpoint, code, codeVerifier) {
  return postToTokenEndpoint(provider, tokenEndpoint, {
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: integrationClient.redirectUri
  })
}

export function refreshTokens (provider, tokenEndpoint, refreshToken) {
  return postToTokenEndpoint(provider, tokenEndpoint, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken
  })
}
