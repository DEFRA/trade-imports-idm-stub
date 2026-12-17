import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'
import { createRemoteJWKSet, jwtVerify } from 'jose'

import { cookieHeader, generateCodeChallenge, generateCodeVerifier, updateCookies } from './support/oidc-client.js'

const firstBaseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'
const secondBaseUrl = process.env.TEST_SECOND_BASE_URL
const clientId = process.env.CLIENT_ID || 'integration-test-client'
const clientSecret = process.env.CLIENT_SECRET || 'integration-test-secret'
const redirectUri = 'http://localhost:3001/cb'
const policy = 'b2c_1a_signupsignin'
const serviceId = 'b6f7b9be-4b3e-4b1a-9c3a-111111111111'

function roundRobinUrlRewriter () {
  const baseUrls = [firstBaseUrl, secondBaseUrl]
  let requestCount = 0
  return (url) => {
    const target = new URL(baseUrls[requestCount++ % baseUrls.length])
    const moved = new URL(url, firstBaseUrl)
    moved.protocol = target.protocol
    moved.host = target.host
    return moved
  }
}

async function postForm (url, fields) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString()
  })
}

async function signInAcrossInstances (metadata, toNextInstance) {
  const jar = new Map()
  const codeVerifier = generateCodeVerifier()
  const state = `state-${crypto.randomUUID()}`
  const authUrl = new URL(metadata.authorization_endpoint)
  authUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid offline_access',
    code_challenge: generateCodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
    serviceId,
    state,
    nonce: `nonce-${crypto.randomUUID()}`
  }).toString()

  let response = await fetch(toNextInstance(authUrl), { redirect: 'manual' })
  assert.equal(response.status, 303)
  updateCookies(jar, response)
  const interactionPath = new URL(response.headers.get('location'), firstBaseUrl).pathname

  response = await fetch(toNextInstance(interactionPath), { headers: { cookie: cookieHeader(jar) } })
  assert.equal(response.status, 200)
  assert.match(await response.text(), /name="username"/)

  response = await fetch(toNextInstance(`${interactionPath}/login`), {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie: cookieHeader(jar), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'alice.standard@example.com' }).toString()
  })
  assert.equal(response.status, 303)
  updateCookies(jar, response)

  const providerOrigins = new Set([firstBaseUrl, secondBaseUrl].map((baseUrl) => new URL(baseUrl).origin))
  let location = new URL(response.headers.get('location'), firstBaseUrl)
  while (providerOrigins.has(location.origin)) {
    response = await fetch(toNextInstance(location), { redirect: 'manual', headers: { cookie: cookieHeader(jar) } })
    assert.equal(response.status, 303)
    updateCookies(jar, response)
    location = new URL(response.headers.get('location'), firstBaseUrl)
  }

  assert.equal(location.origin + location.pathname, redirectUri)
  assert.equal(location.searchParams.get('state'), state)
  return { code: location.searchParams.get('code'), codeVerifier }
}

test('a sign-in moves between instances at every step and its tokens verify against either instance\'s keys', { skip: secondBaseUrl === undefined && 'TEST_SECOND_BASE_URL is not set' }, async () => {
  const toNextInstance = roundRobinUrlRewriter()
  const metadataResponse = await fetch(toNextInstance(`/${policy}/.well-known/openid-configuration`))
  assert.equal(metadataResponse.status, 200)
  const metadata = await metadataResponse.json()

  const { code, codeVerifier } = await signInAcrossInstances(metadata, toNextInstance)

  const tokenResponse = await postForm(toNextInstance(metadata.token_endpoint), {
    grant_type: 'authorization_code',
    client_id: clientId,
    client_secret: clientSecret,
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri
  })
  assert.equal(tokenResponse.status, 200)
  const tokens = await tokenResponse.json()

  for (const baseUrl of [firstBaseUrl, secondBaseUrl]) {
    const keys = createRemoteJWKSet(new URL(new URL(metadata.jwks_uri).pathname, baseUrl))
    const { payload } = await jwtVerify(tokens.id_token, keys, { issuer: metadata.issuer, audience: clientId })
    assert.equal(payload.sub, 'a1b2c3d4-0001-0001-0001-000000000001')
    assert.equal(payload.serviceId, serviceId)
  }

  const refreshResponse = await postForm(toNextInstance(metadata.token_endpoint), {
    grant_type: 'refresh_token',
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: tokens.refresh_token
  })
  assert.equal(refreshResponse.status, 200)
})
